using System.Net.Mail;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Interfaces;

namespace Tablo.Api.Services;

public class WebsiteEnquiryEmailDispatcher(
    ApplicationDbContext db, IEmailService email, IConfiguration configuration,
    TimeProvider clock, ILogger<WebsiteEnquiryEmailDispatcher> logger)
{
    public const int MaxAttempts = 5;
    public static string ConfiguredRecipient(IConfiguration? configuration)
    {
        var value = configuration?["WebsiteEnquiries:NotificationEmail"]?.Trim();
        return !string.IsNullOrWhiteSpace(value) && MailAddress.TryCreate(value, out var address)
            && string.Equals(address.Address, value, StringComparison.OrdinalIgnoreCase) ? value : "";
    }
    public static bool IsConfigured(IConfiguration? configuration)
    {
        if (ConfiguredRecipient(configuration).Length == 0) return false;
        if (!string.IsNullOrWhiteSpace(configuration?["Email:LocalSinkDirectory"])) return true;
        if (!string.IsNullOrWhiteSpace(configuration?["Email:BrevoApiKey"])) return !string.IsNullOrWhiteSpace(configuration?["Email:FromEmail"]);
        var ssl = !bool.TryParse(configuration?["Email:SmtpEnableSsl"], out var parsed) || parsed;
        return !string.IsNullOrWhiteSpace(configuration?["Email:SmtpHost"]) && (!ssl ||
            (!string.IsNullOrWhiteSpace(configuration?["Email:SmtpUsername"]) && !string.IsNullOrWhiteSpace(configuration?["Email:SmtpPassword"])));
    }

    public async Task<bool> ProcessNextAsync(CancellationToken cancellationToken = default)
    {
        var recipient = ConfiguredRecipient(configuration);
        if (!IsConfigured(configuration)) return false;
        var now = clock.GetUtcNow().UtcDateTime;
        var item = await db.WebsiteEnquiries
            .Where(e => (e.EmailStatus == "Pending" || e.EmailStatus == "Sending")
                && (e.EmailLeaseUntilUtc == null || e.EmailLeaseUntilUtc <= now)
                && (e.EmailNextAttemptAtUtc == null || e.EmailNextAttemptAtUtc <= now))
            .OrderBy(e => e.CreatedAtUtc).ThenBy(e => e.Id).FirstOrDefaultAsync(cancellationToken);
        if (item == null) return false;
        if (item.EmailAttempts >= MaxAttempts)
        {
            item.EmailStatus = "Failed";
            item.EmailLastError = "Email delivery could not be confirmed. Review before retrying.";
            await db.SaveChangesAsync(cancellationToken);
            return true;
        }
        // A concurrency-checked lease prevents simultaneous claims across API instances.
        item.EmailLeaseId = Guid.NewGuid();
        item.EmailLeaseUntilUtc = now.AddMinutes(2);
        item.EmailStatus = "Sending";
        item.EmailAttempts++;
        if (item.NotificationEmail.Length == 0) item.NotificationEmail = recipient;
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { db.ChangeTracker.Clear(); return true; }
        try
        {
            var subject = $"Tablo: new {(item.Kind == "demo" ? "demo request" : "contact enquiry")} [{item.Id}]";
            var body = new StringBuilder()
                .AppendLine("A website enquiry has been received and saved in Tablo.")
                .AppendLine().AppendLine($"Reference: {item.Id}")
                .AppendLine($"Type: {item.Kind}").AppendLine($"Received (UTC): {item.CreatedAtUtc:O}")
                .AppendLine($"Name: {item.Name}").AppendLine($"Restaurant: {item.Restaurant}")
                .AppendLine($"Email: {item.Email}").AppendLine($"Phone: {item.Phone}")
                .AppendLine($"City: {item.City}").AppendLine($"Plan: {(item.Plan.Length == 0 ? "Not specified" : item.Plan)}")
                .AppendLine().AppendLine("Message:").AppendLine(item.Message.Length == 0 ? "Not provided" : item.Message)
                .AppendLine().AppendLine("Review this enquiry in SuperAdmin > Website enquiries. No demo time is confirmed by this notification.")
                .ToString();
            var result = await email.SendEmailWithResultAsync(item.NotificationEmail, subject, body,
                $"website-enquiry-{item.Id:N}", cancellationToken);
            item.EmailStatus = "Sent";
            item.EmailSentAtUtc = clock.GetUtcNow().UtcDateTime;
            item.EmailNextAttemptAtUtc = null;
            item.EmailLastError = "";
            item.EmailProviderMessageId = (result.ProviderMessageId ?? "")[..Math.Min(500, (result.ProviderMessageId ?? "").Length)];
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested) { throw; }
        catch (Exception exception)
        {
            item.EmailStatus = item.EmailAttempts >= MaxAttempts ? "Failed" : "Pending";
            item.EmailLastError = "The mail service did not confirm delivery. The enquiry remains saved.";
            item.EmailNextAttemptAtUtc = item.EmailStatus == "Failed" ? null : clock.GetUtcNow().UtcDateTime.AddSeconds(30 * Math.Pow(2, item.EmailAttempts - 1));
            logger.LogWarning("Website enquiry {EnquiryId} mail attempt failed ({ErrorType}).", item.Id, exception.GetType().Name);
        }
        item.EmailLeaseUntilUtc = null;
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }
}

public class WebsiteEnquiryEmailWorker(IServiceScopeFactory scopes, ILogger<WebsiteEnquiryEmailWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(15));
        while (!stoppingToken.IsCancellationRequested && await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                for (var i = 0; i < 10; i++)
                {
                    using var scope = scopes.CreateScope();
                    if (!await scope.ServiceProvider.GetRequiredService<WebsiteEnquiryEmailDispatcher>().ProcessNextAsync(stoppingToken)) break;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception) { logger.LogWarning("Website enquiry mail worker paused after {ErrorType}.", exception.GetType().Name); }
        }
    }
}
