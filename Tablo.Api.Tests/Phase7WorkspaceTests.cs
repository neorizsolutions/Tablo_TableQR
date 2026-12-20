using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Moq;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Interfaces;
using Tablo.Api.Services;
namespace Tablo.Api.Tests;

public class Phase7WorkspaceTests
{
    private static ApplicationDbContext Database() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static Employee Employee(Guid tenant, string role = "Waiter") => new() {
        Id = Guid.NewGuid(), RestaurantId = tenant, FirstName = "QA", LastName = role,
        Email = $"{Guid.NewGuid()}@example.test", Role = new Role { Id = Guid.NewGuid(), Name = role } };
    private static ControllerContext Context(Employee employee) => new() { HttpContext = new DefaultHttpContext {
        User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("RestaurantId", employee.RestaurantId.ToString()),
            new Claim(ClaimTypes.NameIdentifier, employee.Id.ToString()), new Claim(ClaimTypes.Role, employee.Role.Name) }, "test")) } };
    private static NotificationsController Inbox(ApplicationDbContext db, Employee employee, bool entitled = true)
    {
        var plans = new Mock<ISubscriptionService>();
        plans.Setup(s => s.HasCapabilityAsync(It.IsAny<Guid>(), It.IsAny<string>())).ReturnsAsync(entitled);
        return new(db, plans.Object) { ControllerContext = Context(employee) };
    }
    private static JsonElement Json(IActionResult result) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(result).Value);

    [Fact]
    public async Task InboxIsolatesTenantRecipientRoleAndReadState()
    {
        await using var db = Database();
        var tenant = Guid.NewGuid(); var first = Employee(tenant); var second = Employee(tenant); var other = Employee(Guid.NewGuid());
        db.AddRange(first, second, other);
        WorkspaceNotification Notice(Guid restaurant, Guid? audience = null, bool manager = false) => new() {
            RestaurantId = restaurant, EventKey = Guid.NewGuid().ToString(), Kind = "order", RequiredMenuId = "orders-servicedesk",
            AudienceEmployeeId = audience, ManagerOnly = manager, Title = "QA notification" };
        var shared = Notice(tenant); var own = Notice(tenant, first.Id);
        db.AddRange(shared, own, Notice(tenant, second.Id), Notice(tenant, manager: true), Notice(other.RestaurantId));
        await db.SaveChangesAsync();
        var inbox = Inbox(db, first);
        Assert.Equal(2, Json(await inbox.List(tenant)).GetProperty("unread").GetInt32());
        Assert.IsType<ForbidResult>(await inbox.List(other.RestaurantId));
        Assert.IsType<NotFoundResult>(await inbox.Read(tenant, (await db.WorkspaceNotifications.FirstAsync(n => n.RestaurantId == other.RestaurantId)).Id));
        await inbox.Read(tenant, shared.Id); await inbox.Read(tenant, shared.Id);
        Assert.Equal(1, await db.WorkspaceNotificationReads.CountAsync());
        Assert.Equal(1, Json(await Inbox(db, first).List(tenant)).GetProperty("unread").GetInt32());
        Assert.Equal(2, Json(await Inbox(db, second).List(tenant)).GetProperty("unread").GetInt32());
        await inbox.ReadAll(tenant);
        Assert.Equal(0, Json(await inbox.List(tenant)).GetProperty("unread").GetInt32());
    }
    [Fact]
    public async Task InboxFailsClosedAfterMenuRevocationOrPlanLoss()
    {
        await using var db = Database(); var employee = Employee(Guid.NewGuid()); db.Add(employee);
        db.Add(new WorkspaceNotification { RestaurantId = employee.RestaurantId, EventKey = "event", RequiredMenuId = "orders-servicedesk" });
        await db.SaveChangesAsync();
        Assert.Equal(0, Json(await Inbox(db, employee, false).List(employee.RestaurantId)).GetProperty("total").GetInt32());
        employee.AllowedMenuIds = []; await db.SaveChangesAsync();
        Assert.Equal(0, Json(await Inbox(db, employee).List(employee.RestaurantId)).GetProperty("total").GetInt32());
        employee.IsActive = false; await db.SaveChangesAsync();
        Assert.IsType<ForbidResult>(await Inbox(db, employee).List(employee.RestaurantId));
    }
    [Fact]
    public async Task PreferencesBelongToAuthenticatedEmployee()
    {
        await using var db = Database(); var employee = Employee(Guid.NewGuid()); db.Add(employee); await db.SaveChangesAsync();
        var inbox = Inbox(db, employee);
        await inbox.SavePreferences(employee.RestaurantId, new() { RestaurantId = Guid.NewGuid(), EmployeeId = Guid.NewGuid(), SoundEnabled = true, Sound = "bell", Volume = 27, MutedKinds = ["order"] });
        var saved = await db.WorkspaceNotificationPreferences.SingleAsync();
        Assert.Equal(employee.Id, saved.EmployeeId); Assert.Equal(employee.RestaurantId, saved.RestaurantId); Assert.Equal(27, saved.Volume);
        db.WorkspaceNotifications.Add(new() { RestaurantId = employee.RestaurantId, EventKey = "muted-order", Kind = "order", RequiredMenuId = "orders-servicedesk" });
        await db.SaveChangesAsync();
        Assert.Equal(0, Json(await inbox.List(employee.RestaurantId)).GetProperty("total").GetInt32());
        Assert.IsType<BadRequestObjectResult>(await inbox.SavePreferences(employee.RestaurantId, new() { MutedKinds = ["unknown"] }));
    }
    [Fact]
    public async Task DomainEventsPersistOnceAndRecordAssignmentReadyAndCancellationOutcome()
    {
        await using var db = Database();
        var order = new Order { Id = Guid.NewGuid(), RestaurantId = Guid.NewGuid(), OrderNumber = 71, OrderSource = "WebQr" };
        db.Add(order); await db.SaveChangesAsync(); await db.SaveChangesAsync();
        Assert.Single(await db.WorkspaceNotifications.ToListAsync());
        order.AssignedWaiterId = Guid.NewGuid(); order.AssignedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();
        var assigned = await db.WorkspaceNotifications.SingleAsync(n => n.Kind == "assignment");
        Assert.Equal(order.AssignedWaiterId, assigned.AudienceEmployeeId);
        order.Status = "Ready"; order.UpdatedAt = DateTime.UtcNow; await db.SaveChangesAsync();
        order.CancellationRequestId = Guid.NewGuid(); await db.SaveChangesAsync();
        order.CancellationRequestId = null; order.Status = "Cancelled"; await db.SaveChangesAsync();
        Assert.Equal(2, await db.WorkspaceNotifications.CountAsync(n => n.Kind == "cancellation"));
        Assert.Contains(await db.WorkspaceNotifications.Select(n => n.Title).ToListAsync(), t => t.Contains("approved"));
    }
    [Fact]
    public async Task LowStockAlertOnlyOccursOnThresholdCrossing()
    {
        await using var db = Database(); var tenant = Guid.NewGuid();
        var ingredient = new Ingredient { Id = Guid.NewGuid(), RestaurantId = tenant, Name = "QA stock", LowStockThreshold = 5 };
        db.Add(ingredient);
        StockMovement Move(decimal quantity) => new() { RestaurantId = tenant, IngredientId = ingredient.Id, QuantityChange = quantity };
        db.Add(Move(10)); await db.SaveChangesAsync();
        db.Add(Move(-6)); await db.SaveChangesAsync();
        db.Add(Move(-1)); await db.SaveChangesAsync();
        Assert.Equal(1, await db.WorkspaceNotifications.CountAsync(n => n.Kind == "stock"));
    }
    private static (MenuItem Item, ModifierGroup Group, ModifierOption Option) Menu()
    {
        var tenant = Guid.NewGuid(); var group = new ModifierGroup { Id = Guid.NewGuid(), RestaurantId = tenant, Name = "Sauce", MinSelections = 1, MaxSelections = 1 };
        var option = new ModifierOption { Id = Guid.NewGuid(), RestaurantId = tenant, ModifierGroupId = group.Id, Name = "QA sauce", PriceDelta = 7 };
        group.Options.Add(option);
        var item = new MenuItem { Id = Guid.NewGuid(), RestaurantId = tenant };
        item.ModifierGroups.Add(new MenuItemModifierGroup { MenuItemId = item.Id, ModifierGroupId = group.Id, ModifierGroup = group });
        return (item, group, option);
    }
    [Fact]
    public void ModifiersRequireMinimumAndRejectUnknownDuplicatesUnavailableAndCrossTenant()
    {
        var (item, group, option) = Menu();
        Assert.NotNull(StorefrontModifiers.Validate(item, item.RestaurantId, []).Error);
        Assert.NotNull(StorefrontModifiers.Validate(item, item.RestaurantId, [Guid.NewGuid().ToString()]).Error);
        Assert.NotNull(StorefrontModifiers.Validate(item, item.RestaurantId, [option.Id.ToString(), option.Id.ToString()]).Error);
        var valid = StorefrontModifiers.Validate(item, item.RestaurantId, [option.Id.ToString()]);
        Assert.Null(valid.Error); Assert.Equal(7, valid.Options.Single().PriceDelta);
        option.IsAvailable = false; Assert.NotNull(StorefrontModifiers.Validate(item, item.RestaurantId, [option.Id.ToString()]).Error);
        option.IsAvailable = true; option.RestaurantId = Guid.NewGuid();
        Assert.NotNull(StorefrontModifiers.Validate(item, item.RestaurantId, [option.Id.ToString()]).Error);
    }
    [Fact]
    public void ModifiersEnforceMaximumAndIgnoreInactiveGroups()
    {
        var (item, group, option) = Menu();
        var second = new ModifierOption { Id = Guid.NewGuid(), RestaurantId = item.RestaurantId, ModifierGroupId = group.Id };
        group.Options.Add(second);
        Assert.NotNull(StorefrontModifiers.Validate(item, item.RestaurantId, [option.Id.ToString(), second.Id.ToString()]).Error);
        group.IsActive = false;
        Assert.Null(StorefrontModifiers.Validate(item, item.RestaurantId, []).Error);
        Assert.NotNull(StorefrontModifiers.Validate(item, item.RestaurantId, [option.Id.ToString()]).Error);
    }
    [Fact]
    public async Task AnalyticsCountUnratedActiveWaitersAndServedOrdersInsideIstMonth()
    {
        await using var db = Database(); var tenant = Guid.NewGuid();
        var active = Employee(tenant); var unrated = Employee(tenant); var inactive = Employee(tenant); inactive.IsActive = false;
        db.AddRange(active, unrated, inactive);
        var start = new DateTime(2026,11,30,18,30,0,DateTimeKind.Utc);
        void Order(Guid waiter, DateTime delivered, string status = "Served", string channel = "DineIn") => db.Orders.Add(new Order {
            Id = Guid.NewGuid(), RestaurantId = tenant, AssignedWaiterId = waiter, TrackWaiter = true,
            OrderChannel = channel, Status = status, DeliveredAtUtc = delivered });
        Order(active.Id,start); Order(unrated.Id,start.AddDays(1)); Order(active.Id,start.AddSeconds(-1));
        Order(active.Id,new DateTime(2026,12,31,18,30,0,DateTimeKind.Utc)); Order(active.Id,start,"Ready"); Order(active.Id,start,"Served","ParcelTakeaway");
        foreach (var score in new[] {3,4,5}) db.WaiterRatings.Add(new WaiterRating { OrderId = Guid.NewGuid(), RestaurantId = tenant,
            WaiterId = active.Id, WaiterName = active.FullName, Stars = score, RatedAtUtc = start });
        await db.SaveChangesAsync();
        var controller = new WaiterPerformanceController(db) { ControllerContext = Context(Employee(tenant,"Admin")) };
        var report = Json(await controller.Monthly(tenant,"2026-12"));
        Assert.Equal(2,report.GetProperty("activeWaiters").GetInt32()); Assert.Equal(2,report.GetProperty("ordersHandled").GetInt32());
        Assert.Equal(4,report.GetProperty("average").GetDecimal()); Assert.Equal(12,report.GetProperty("trends").GetArrayLength());
        var row=report.GetProperty("rows")[0]; Assert.Equal(1,row.GetProperty("rank").GetInt32());
        Assert.Equal(new[] {0,0,1,1,1},row.GetProperty("distribution").EnumerateArray().Select(v=>v.GetInt32()));
        var individual=Json(await controller.Monthly(tenant,"2026-12",unrated.Id));
        Assert.Equal(1,individual.GetProperty("ordersHandled").GetInt32()); Assert.Empty(individual.GetProperty("rows").EnumerateArray());
    }
    [Fact]
    public async Task LogoRejectsCrossTenantAndInvalidImageBeforeStorage()
    {
        await using var db = Database(); var tenant = Guid.NewGuid();
        var images = new Mock<IImageStorageService>(MockBehavior.Strict);
        var controller = new RestaurantLogoController(db, images.Object) { ControllerContext = Context(Employee(tenant,"Admin")) };
        var bytes = System.Text.Encoding.UTF8.GetBytes("<svg onload='bad'>content</svg>");
        var file = new FormFile(new MemoryStream(bytes),0,bytes.Length,"file","image.png") { Headers = new HeaderDictionary(), ContentType = "image/png" };
        Assert.IsType<ForbidResult>(await controller.Upload(Guid.NewGuid(),file,default));
        Assert.IsType<BadRequestObjectResult>(await controller.Upload(tenant,file,default));
        images.VerifyNoOtherCalls();
    }

}
