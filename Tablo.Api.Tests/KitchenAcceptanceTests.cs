using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;

namespace Tablo.Api.Tests;

public class KitchenAcceptanceTests(ServiceDeskTestHost host) : IClassFixture<ServiceDeskTestHost>
{
    [Fact]
    public async Task KitchenCannotSeeOrAcceptPendingOrder_ButWaiterCanReleaseIt()
    {
        await host.SeedAsync();
        var kitchenId = Guid.NewGuid();
        var pendingId = Guid.NewGuid();
        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var table = await db.RestaurantTables.FirstAsync(t => t.RestaurantId == host.Restaurant);
            db.Employees.Add(new Employee { Id = kitchenId, RestaurantId = host.Restaurant,
                RoleId = (await db.Roles.SingleAsync(r => r.Name == "Kitchen")).Id,
                Email = "kitchen-approval@example.test", IsActive = true });
            db.Orders.Add(new Order { Id = pendingId, RestaurantId = host.Restaurant, TableId = table.Id,
                Status = "Placed", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }
        using var kitchen = host.CreateClient();
        kitchen.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            host.Token("Kitchen", host.Restaurant, kitchenId));
        var root = $"/api/restaurants/{host.Restaurant}/orders";
        Assert.DoesNotContain((await kitchen.GetFromJsonAsync<List<OrderDto>>(root))!, o => o.Id == pendingId);
        Assert.Equal(HttpStatusCode.NotFound, (await kitchen.GetAsync($"{root}/{pendingId}")).StatusCode);
        var request = new { restaurantId = host.Restaurant, status = "Accepted" };
        Assert.Equal(HttpStatusCode.Forbidden, (await kitchen.PatchAsJsonAsync($"/api/orders/{pendingId}/status", request)).StatusCode);
        using var waiter = host.CreateClient();
        waiter.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            host.Token("Waiter", host.Restaurant));
        Assert.Equal(HttpStatusCode.OK, (await waiter.PatchAsJsonAsync($"/api/orders/{pendingId}/status", request)).StatusCode);
        Assert.Contains((await kitchen.GetFromJsonAsync<List<OrderDto>>(root))!, o => o.Id == pendingId && o.Status == "Accepted");
    }
}
