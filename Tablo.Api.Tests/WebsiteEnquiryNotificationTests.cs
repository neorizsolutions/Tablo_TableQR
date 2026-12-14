using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Interfaces;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class WebsiteEnquiryNotificationTests
{
    private static ApplicationDbContext Database() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static IConfiguration Config(bool ready = true) => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
        ["WebsiteEnquiries:NotificationEmail"] = "info@neorizsolutions.com",
        ["Email:BrevoApiKey"] = ready ? "mock-key" : "",
        ["Email:FromEmail"] = "verified@example.com"
    }).Build();
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now = new(2026, 12, 14, 0, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }
    private sealed class Mail : IEmailService
    {
        public bool Fail;
        public readonly List<(string To, string Body, string? Key)> Calls = [];
        public Task SendEmailAsync(string to, string subject, string body) => throw new NotSupportedException();
        public Task<EmailDispatchResult> SendEmailWithResultAsync(string to, string subject, string body, string? idempotencyKey = null, CancellationToken cancellationToken = default)
        {
            Calls.Add((to, body, idempotencyKey));
            if (Fail) throw new InvalidOperationException("Mock provider failure");
            return Task.FromResult(new EmailDispatchResult("mock-message"));
        }
    }
    private sealed class CaptureHandler : HttpMessageHandler
    {
        public string Body = "";
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            Assert.Equal("https://api.brevo.com/v3/smtp/email", request.RequestUri!.ToString());
            Body = await request.Content!.ReadAsStringAsync(token);
            return new(System.Net.HttpStatusCode.Created) { Content = new StringContent("{\"messageId\":\"mock-brevo-id\"}") };
        }
    }
    [Fact]
    public async Task BrevoUsesStableUuidIdempotencyAndPlainTextWithoutRealNetwork()
    {
        using var handler = new CaptureHandler(); using var client = new HttpClient(handler);
        var service = new EmailService(Config(), client);
        var result = await service.SendEmailWithResultAsync("info@neorizsolutions.com", "Enquiry", "Plain text", "website-enquiry-test");
        Assert.Equal("mock-brevo-id", result.ProviderMessageId);
        var first = System.Text.Json.JsonSerializer.Deserialize<System.Text.Json.JsonElement>(handler.Body);
        var key = first.GetProperty("headers").GetProperty("idempotencyKey").GetString();
        Assert.True(Guid.TryParse(key, out _));
        Assert.Equal("Plain text", first.GetProperty("textContent").GetString());
        await service.SendEmailWithResultAsync("info@neorizsolutions.com", "Enquiry", "Plain text", "website-enquiry-test");
        Assert.Equal(key, System.Text.Json.JsonSerializer.Deserialize<System.Text.Json.JsonElement>(handler.Body).GetProperty("headers").GetProperty("idempotencyKey").GetString());
    }
    private static WebsiteController Controller(ApplicationDbContext db, string role = "PlatformOwner", string? restaurant = null)
    {
        var claims = new List<Claim> { new(ClaimTypes.Role, "SuperAdmin"), new("OperatorRole", role) };
        if (restaurant != null) claims.Add(new("RestaurantId", restaurant));
        return new(db, Config()) { ControllerContext = new() { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(claims, "test")) } } };
    }
    [Fact]
    public async Task SendsSavedEnquiryOnceAndRecordsAcceptance()
    {
        using var db = Database(); var item = new WebsiteEnquiry { Name = "Owner", Restaurant = "Cafe", Message = "Need billing" };
        db.WebsiteEnquiries.Add(item); await db.SaveChangesAsync();
        var mail = new Mail(); var worker = new WebsiteEnquiryEmailDispatcher(db, mail, Config(), new Clock(), NullLogger<WebsiteEnquiryEmailDispatcher>.Instance);
        Assert.True(await worker.ProcessNextAsync()); Assert.False(await worker.ProcessNextAsync());
        Assert.Equal("Sent", item.EmailStatus); Assert.Equal("mock-message", item.EmailProviderMessageId);
        Assert.NotNull(item.EmailSentAtUtc); Assert.Null(item.EmailLeaseUntilUtc);
        var call = Assert.Single(mail.Calls); Assert.Equal("info@neorizsolutions.com", call.To);
        Assert.Contains(item.Id.ToString(), call.Body); Assert.Contains("Need billing", call.Body);
    }
    [Fact]
    public async Task MissingConfigurationDoesNotConsumeAttempts()
    {
        using var db = Database(); var item = new WebsiteEnquiry(); db.Add(item); await db.SaveChangesAsync(); var mail = new Mail();
        var worker = new WebsiteEnquiryEmailDispatcher(db, mail, Config(false), new Clock(), NullLogger<WebsiteEnquiryEmailDispatcher>.Instance);
        Assert.False(await worker.ProcessNextAsync()); Assert.Equal(0, item.EmailAttempts); Assert.Empty(mail.Calls);
    }
    [Fact]
    public async Task FailureRetriesWithStableKeyAndStopsAfterFiveAttempts()
    {
        using var db = Database(); var item = new WebsiteEnquiry(); db.Add(item); await db.SaveChangesAsync();
        var mail = new Mail { Fail = true }; var clock = new Clock();
        var worker = new WebsiteEnquiryEmailDispatcher(db, mail, Config(), clock, NullLogger<WebsiteEnquiryEmailDispatcher>.Instance);
        for (var i = 0; i < 5; i++) { Assert.True(await worker.ProcessNextAsync()); clock.Now = clock.Now.AddHours(1); }
        Assert.Equal("Failed", item.EmailStatus); Assert.Equal(5, item.EmailAttempts);
        Assert.False(await worker.ProcessNextAsync()); Assert.Single(mail.Calls.Select(c => c.Key).Distinct());
        Assert.Single(db.WebsiteEnquiries);
    }
    [Fact]
    public async Task RespectsActiveLeaseAndRecoversExpiredLease()
    {
        using var db = Database(); var clock = new Clock(); var item = new WebsiteEnquiry { EmailStatus = "Sending", EmailLeaseUntilUtc = clock.Now.UtcDateTime.AddMinutes(1) };
        db.Add(item); await db.SaveChangesAsync(); var mail = new Mail();
        var worker = new WebsiteEnquiryEmailDispatcher(db, mail, Config(), clock, NullLogger<WebsiteEnquiryEmailDispatcher>.Instance);
        Assert.False(await worker.ProcessNextAsync()); clock.Now = clock.Now.AddMinutes(3);
        Assert.True(await worker.ProcessNextAsync()); Assert.Single(mail.Calls);
    }
    [Theory]
    [InlineData("PlatformOwner", null, true)]
    [InlineData("SupportAgent", null, true)]
    [InlineData("BillingAgent", null, false)]
    [InlineData("PlatformOwner", "11111111-1111-1111-1111-111111111111", false)]
    public async Task InboxEnforcesOperatorAndTenantRestrictions(string role, string? restaurant, bool allowed)
    {
        using var db = Database(); var result = await Controller(db, role, restaurant).List();
        if (allowed) Assert.IsType<OkObjectResult>(result); else Assert.IsType<ForbidResult>(result);
    }
    [Fact]
    public async Task LegacyRecordsRequireExplicitNotificationAndSentRecordsCannotResend()
    {
        using var db = Database(); var item = new WebsiteEnquiry { EmailStatus = "NotQueued" }; db.Add(item); await db.SaveChangesAsync();
        var mail = new Mail(); var worker = new WebsiteEnquiryEmailDispatcher(db, mail, Config(), new Clock(), NullLogger<WebsiteEnquiryEmailDispatcher>.Instance);
        Assert.False(await worker.ProcessNextAsync());
        var controller = Controller(db); Assert.IsType<OkObjectResult>(await controller.RetryEmail(item.Id, default));
        Assert.True(await worker.ProcessNextAsync()); Assert.IsType<ConflictObjectResult>(await controller.RetryEmail(item.Id, default));
        Assert.IsType<OkObjectResult>(await controller.UpdateStatus(item.Id, new() { Status = "Contacted" }, default));
        Assert.Equal("Contacted", item.Status);
    }
}
