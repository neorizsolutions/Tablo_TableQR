using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class CustomerVisitAuthorizationTests(ServiceDeskTestHost host) : IClassFixture<ServiceDeskTestHost>
{
    [Fact]
    public async Task AnonymousCustomerMustUseScopedSessionAndSignedScan()
    {
        await host.SeedAsync();
        var qr = Guid.NewGuid().ToString("N");
        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.RestaurantTables.Add(new RestaurantTable { Id = Guid.NewGuid(), RestaurantId = host.Restaurant,
                QRToken = qr, TableNumber = 77, IsActive = true });
            await db.SaveChangesAsync();
        }
        using var client = host.CreateClient();
        var root = $"/api/customer-visits/{qr}";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(root)).StatusCode);
        var scan = await client.GetFromJsonAsync<ScanResponse>($"{root}/scan");
        var started = await client.PostAsJsonAsync($"{root}/start",
            new StartCustomerVisit(Guid.NewGuid(), true, 6, null, scan!.ScanToken));
        Assert.Equal(HttpStatusCode.OK, started.StatusCode);
        var session = await started.Content.ReadFromJsonAsync<CustomerSessionResult>();
        client.DefaultRequestHeaders.Add("X-Customer-Session", session!.SessionToken);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(root)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await client.GetAsync($"/api/restaurants/{host.Restaurant}/orders/{Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync($"/api/qr/{qr}/active-order")).StatusCode);
        var wrongScan = await client.PostAsJsonAsync($"{root}/join", new { code = session.PartyCode, scanToken = "tampered" });
        Assert.Equal(HttpStatusCode.BadRequest, wrongScan.StatusCode);
        client.DefaultRequestHeaders.Remove("X-Customer-Session");
        client.DefaultRequestHeaders.Add("X-Customer-Session", "invalid");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(root)).StatusCode);
    }

    private record ScanResponse(string ScanToken, DateTime ExpiresAtUtc);
}
