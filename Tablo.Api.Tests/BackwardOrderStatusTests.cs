using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;

namespace Tablo.Api.Tests;

public class BackwardOrderStatusTests(ServiceDeskTestHost host) : IClassFixture<ServiceDeskTestHost>
{
    private async Task<(Guid OrderId, Guid BillId, Guid KitchenId, Guid WaiterId)> SeedOrderAsync(
        string status,
        bool settledBill = false,
        DateTime? createdAtUtc = null)
    {
        await host.SeedAsync();
        var kitchenId = Guid.NewGuid();
        var waiterId = Guid.NewGuid();
        var orderId = Guid.NewGuid();
        var billId = Guid.NewGuid();
        var now = createdAtUtc ?? DateTime.UtcNow;

        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var table = await db.RestaurantTables.FirstAsync(t => t.RestaurantId == host.Restaurant);
        var menuItem = await db.MenuItems.FirstOrDefaultAsync(m => m.RestaurantId == host.Restaurant);
        if (menuItem == null)
        {
            var category = new Category
            {
                Id = Guid.NewGuid(),
                RestaurantId = host.Restaurant,
                Name = "Test Mains"
            };
            db.Categories.Add(category);
            menuItem = new MenuItem
            {
                Id = Guid.NewGuid(),
                RestaurantId = host.Restaurant,
                CategoryId = category.Id,
                Name = "Test Dish",
                Price = 100m,
                IsAvailable = true
            };
            db.MenuItems.Add(menuItem);
        }

        db.Employees.AddRange(
            new Employee
            {
                Id = kitchenId,
                RestaurantId = host.Restaurant,
                RoleId = (await db.Roles.SingleAsync(r => r.Name == "Kitchen")).Id,
                Email = $"kitchen-{kitchenId:N}@example.test",
                IsActive = true
            },
            new Employee
            {
                Id = waiterId,
                RestaurantId = host.Restaurant,
                RoleId = (await db.Roles.SingleAsync(r => r.Name == "Waiter")).Id,
                Email = $"waiter-{waiterId:N}@example.test",
                IsActive = true
            });

        db.TableBills.Add(new TableBill
        {
            Id = billId,
            RestaurantId = host.Restaurant,
            TableId = table.Id,
            BillNumber = $"BILL-{billId.ToString()[..6]}",
            Subtotal = 200m,
            Tax = 10m,
            Discount = 0m,
            TotalAmount = 210m,
            SettledAtUtc = settledBill ? DateTime.UtcNow : null,
            CreatedAtUtc = now
        });

        db.Orders.Add(new Order
        {
            Id = orderId,
            RestaurantId = host.Restaurant,
            TableId = table.Id,
            TableBillId = billId,
            Status = status,
            Subtotal = 200m,
            Tax = 10m,
            Discount = 0m,
            TotalAmount = 210m,
            DeliveredAtUtc = status == "Served" ? now : null,
            DeliveredByEmployeeId = status == "Served" ? waiterId : null,
            CreatedAt = now,
            UpdatedAt = now,
            OrderItems = new List<OrderItem>
            {
                new()
                {
                    Id = Guid.NewGuid(),
                    MenuItemId = menuItem.Id,
                    ItemNameSnapshot = menuItem.Name,
                    Quantity = 2,
                    UnitPrice = 100m,
                    ReleaseState = "Fired"
                }
            }
        });

        await db.SaveChangesAsync();
        return (orderId, billId, kitchenId, waiterId);
    }

    [Theory]
    [InlineData("Preparing", "Accepted")]
    [InlineData("Ready", "Preparing")]
    [InlineData("Ready", "Accepted")]
    [InlineData("Served", "Ready")]
    [InlineData("Served", "Preparing")]
    [InlineData("Served", "Accepted")]
    public async Task AllowedBackwardTransitions_Succeed_RecordAudit_AndDoNotPrintKot(string initialStatus, string targetStatus)
    {
        var (orderId, billId, kitchenId, _) = await SeedOrderAsync(initialStatus);

        using var kitchen = host.CreateClient();
        kitchen.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Kitchen", host.Restaurant, kitchenId));

        int ticketsBefore;
        int jobsBefore;
        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            ticketsBefore = await db.KotTickets.CountAsync(t => t.OrderId == orderId);
            jobsBefore = await db.PrintJobs.CountAsync(j => j.RestaurantId == host.Restaurant);
        }

        var response = await kitchen.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = targetStatus,
            expectedCurrentStatus = initialStatus
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var dto = await response.Content.ReadFromJsonAsync<OrderDto>();
        Assert.NotNull(dto);
        Assert.Equal(targetStatus, dto!.Status);
        Assert.Equal(210m, dto.TotalAmount);

        using var verifyScope = host.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var audit = await verifyDb.OrderStatusAuditLogs
            .OrderByDescending(a => a.ChangedAtUtc)
            .FirstOrDefaultAsync(a => a.OrderId == orderId);
        Assert.NotNull(audit);
        Assert.Equal(initialStatus, audit!.PreviousStatus);
        Assert.Equal(targetStatus, audit.NewStatus);
        Assert.Equal(kitchenId, audit.ChangedByEmployeeId);
        Assert.True(audit.ChangedAtUtc > DateTime.UtcNow.AddMinutes(-5));

        var bill = await verifyDb.TableBills.SingleAsync(b => b.Id == billId);
        Assert.Equal(210m, bill.TotalAmount);
        Assert.Equal(0, await verifyDb.BillPayments.CountAsync(p => p.TableBillId == billId));

        var order = await verifyDb.Orders.Include(o => o.OrderItems).SingleAsync(o => o.Id == orderId);
        Assert.Null(order.DeliveredAtUtc);
        Assert.All(order.OrderItems, item => Assert.Equal("Fired", item.ReleaseState));

        Assert.Equal(ticketsBefore, await verifyDb.KotTickets.CountAsync(t => t.OrderId == orderId));
        Assert.Equal(jobsBefore, await verifyDb.PrintJobs.CountAsync(j => j.RestaurantId == host.Restaurant));
    }

    [Theory]
    [InlineData("Accepted", "Placed")]
    [InlineData("Preparing", "Placed")]
    [InlineData("Cancelled", "Accepted")]
    [InlineData("Rejected", "Accepted")]
    public async Task DisallowedBackwardOrReopenTransitions_AreRejected(string initialStatus, string targetStatus)
    {
        var (orderId, _, _, _) = await SeedOrderAsync(initialStatus);

        using var admin = host.CreateClient();
        admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Admin", host.Restaurant, host.AdminActor));

        var response = await admin.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = targetStatus
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task PermissionsAndRestaurantIsolation_AreEnforced()
    {
        var (orderId, _, _, _) = await SeedOrderAsync("Ready");

        var cashierId = Guid.NewGuid();
        using (var scope = host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.Employees.Add(new Employee
            {
                Id = cashierId,
                RestaurantId = host.Restaurant,
                RoleId = (await db.Roles.SingleAsync(r => r.Name == "Cashier")).Id,
                Email = $"cashier-{cashierId:N}@example.test",
                IsActive = true
            });
            await db.SaveChangesAsync();
        }

        using var cashier = host.CreateClient();
        cashier.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Cashier", host.Restaurant, cashierId));
        var cashierRes = await cashier.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = "Preparing"
        });
        Assert.Equal(HttpStatusCode.Forbidden, cashierRes.StatusCode);

        using var otherRestaurantAdmin = host.CreateClient();
        otherRestaurantAdmin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Admin", Guid.NewGuid()));
        var crossTenantRes = await otherRestaurantAdmin.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = "Preparing"
        });
        Assert.Equal(HttpStatusCode.Forbidden, crossTenantRes.StatusCode);
    }

    [Fact]
    public async Task SettledBill_BlocksBackwardStatusChange()
    {
        var (orderId, _, _, _) = await SeedOrderAsync("Served", settledBill: true);

        using var admin = host.CreateClient();
        admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Admin", host.Restaurant, host.AdminActor));

        var response = await admin.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = "Ready",
            expectedCurrentStatus = "Served"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task StaleUpdate_ReturnsConflict_AndDoesNotOverwriteNewerStatus()
    {
        var (orderId, _, kitchenId, waiterId) = await SeedOrderAsync("Preparing");

        using var kitchen = host.CreateClient();
        kitchen.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Kitchen", host.Restaurant, kitchenId));

        var initialDto = await kitchen.GetFromJsonAsync<OrderDto>($"/api/restaurants/{host.Restaurant}/orders/{orderId}");
        Assert.NotNull(initialDto);

        // Staff A advances Preparing -> Ready
        var firstUpdate = await kitchen.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = "Ready",
            expectedCurrentStatus = "Preparing",
            expectedUpdatedAtUtc = initialDto!.UpdatedAt
        });
        Assert.Equal(HttpStatusCode.OK, firstUpdate.StatusCode);

        // Staff B still thinks order is Preparing and tries to revert Preparing -> Accepted
        using var waiter = host.CreateClient();
        waiter.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Waiter", host.Restaurant, waiterId));

        var staleUpdate = await waiter.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = "Accepted",
            expectedCurrentStatus = "Preparing",
            expectedUpdatedAtUtc = initialDto.UpdatedAt
        });
        Assert.Equal(HttpStatusCode.Conflict, staleUpdate.StatusCode);

        var latest = await kitchen.GetFromJsonAsync<OrderDto>($"/api/restaurants/{host.Restaurant}/orders/{orderId}");
        Assert.Equal("Ready", latest!.Status);
    }

    [Fact]
    public async Task RevertingServed_RestoresOrderVisibilityInKitchenFeed()
    {
        // Even an older Served order becomes active again when reverted to Preparing
        var (orderId, _, kitchenId, _) = await SeedOrderAsync("Served", createdAtUtc: DateTime.UtcNow.AddDays(-1));

        using var kitchen = host.CreateClient();
        kitchen.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Kitchen", host.Restaurant, kitchenId));

        var revertRes = await kitchen.PatchAsJsonAsync($"/api/orders/{orderId}/status", new
        {
            restaurantId = host.Restaurant,
            status = "Preparing",
            expectedCurrentStatus = "Served"
        });
        Assert.Equal(HttpStatusCode.OK, revertRes.StatusCode);

        var activeOrders = await kitchen.GetFromJsonAsync<List<OrderDto>>($"/api/restaurants/{host.Restaurant}/orders");
        Assert.NotNull(activeOrders);
        Assert.Contains(activeOrders!, o => o.Id == orderId && o.Status == "Preparing");
    }
}
