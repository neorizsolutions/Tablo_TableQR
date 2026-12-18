using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Npgsql;
using Tablo.Api.Attributes;
using Tablo.Api.Constants;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Interfaces;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class PremiumTrialPostgresTests
{
    private static ApplicationDbContext Context(string connection) => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);

    [Fact]
    public async Task ProvisionCompleteExpireAndActivatePreservesAllExistingSubscriptions()
    {
        var setting = Environment.GetEnvironmentVariable("TABLO_TRIAL_TEST_CONNECTION") ?? throw new InvalidOperationException("Configure the isolated trial test PostgreSQL container.");
        var connection = new NpgsqlConnectionStringBuilder(setting);
        if (connection.Host != "tablo-trial-db" || connection.Port != 5432 || connection.Username != "tablo_test" || connection.Database != "postgres")
            throw new InvalidOperationException("Only the dedicated isolated trial container is allowed.");
        connection.Pooling = false;
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync();
        var name = "tablo_trial_" + Guid.NewGuid().ToString("N");
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {name}", admin)) await create.ExecuteNonQueryAsync();
        connection.Database = name;
        try { await Exercise(connection.ConnectionString); }
        finally { await using var drop = new NpgsqlCommand($"DROP DATABASE {name} WITH (FORCE)", admin); await drop.ExecuteNonQueryAsync(); }
    }

    private static async Task<Dictionary<Guid, string>> Snapshots(ApplicationDbContext db, Guid excluded)
    {
        var subscriptions = await db.Subscriptions.AsNoTracking().Where(s => s.RestaurantId != excluded).OrderBy(s => s.Id).ToListAsync();
        return subscriptions.ToDictionary(s => s.Id, s => JsonSerializer.Serialize(s));
    }

    private static ClaimsPrincipal User(Guid restaurant, Guid employee) => new(new ClaimsIdentity([
        new Claim("RestaurantId", restaurant.ToString()), new Claim(ClaimTypes.NameIdentifier, employee.ToString()), new Claim(ClaimTypes.Role, "Admin")], "test"));

    private static async Task<bool> Invoke(ApplicationDbContext db, SubscriptionService service, ClaimsPrincipal user, string controller, string actionName, string method, string? capability = null)
    {
        var http = new DefaultHttpContext { User = user };
        http.Request.Method = method;
        using var services = new ServiceCollection().AddSingleton<ISubscriptionService>(service).BuildServiceProvider();
        http.RequestServices = services;
        var action = new ActionContext(http, new RouteData(), new ControllerActionDescriptor { ControllerName = controller, ActionName = actionName });
        var context = new ActionExecutingContext(action, [], new Dictionary<string, object?>(), new object());
        var called = false;
        ActionExecutionDelegate endpoint = () => { called = true; return Task.FromResult(new ActionExecutedContext(action, [], new object())); };
        await new NavigationAccessFilter(db, service).OnActionExecutionAsync(context, async () =>
        {
            if (capability == null) return await endpoint();
            await new RequireCapabilityAttribute(capability).OnActionExecutionAsync(context, endpoint);
            return new ActionExecutedContext(action, [], new object());
        });
        return called;
    }

    private static async Task Exercise(string connection)
    {
        await using var db = Context(connection);
        await db.Database.EnsureCreatedAsync();
        var plan = new Plan { Id = Guid.NewGuid(), Code = "premium", Name = "Premium", IsActive = true, FeaturesJson = JsonSerializer.Serialize(Capabilities.PremiumDefaults), MonthlyPriceInr = 4999 };
        var basic = new Plan { Id = Guid.NewGuid(), Code = "basic", Name = "Basic", IsActive = true, FeaturesJson = JsonSerializer.Serialize(Capabilities.BasicDefaults), MonthlyPriceInr = 999 };
        var role = new Role { Id = Guid.NewGuid(), Name = "Admin" };
        db.AddRange(plan, basic, role);
        foreach (var status in Enum.GetValues<SubscriptionStatus>())
        {
            var old = new Restaurant { Id = Guid.NewGuid(), Name = "Existing " + status, ContactEmail = status + "@example.invalid" };
            db.Restaurants.Add(old);
            db.Subscriptions.Add(new Subscription { Id = Guid.NewGuid(), RestaurantId = old.Id, PlanId = basic.Id, Status = status,
                StartDateUtc = DateTime.UtcNow.AddMonths(-2), EndDateUtc = DateTime.UtcNow.AddMonths(10), AutoRenew = true, Notes = "Preserve existing " + status });
        }
        await db.SaveChangesAsync();
        var before = await Snapshots(db, Guid.Empty);
        var service = new SubscriptionService(db, NullLogger<SubscriptionService>.Instance);
        var controller = new SystemAdminController(Mock.Of<IAuthService>(), new ConfigurationBuilder().Build(), db, service)
        { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Email, "operator@example.invalid")], "test")) } } };
        var request = new SysAdminOnboardDto { RestaurantName = "Isolated Premium Trial", AdminFirstName = "QA", AdminLastName = "Tester", AdminEmail = "trial@example.invalid", AdminPassword = "Isolated-test-only-123!", PlanCode = "basic" };
        Assert.IsType<OkObjectResult>(await controller.Onboard(request));
        var tenant = await db.Restaurants.SingleAsync(r => r.Name == request.RestaurantName);
        var actor = await db.Employees.SingleAsync(e => e.RestaurantId == tenant.Id);
        var trial = await db.Subscriptions.SingleAsync(s => s.RestaurantId == tenant.Id);
        Assert.Equal(plan.Id, trial.PlanId); Assert.Equal(SubscriptionStatus.Trial, trial.Status); Assert.False(trial.AutoRenew);
        Assert.Equal(trial.StartDateUtc.AddMonths(1), trial.EndDateUtc);
        Assert.True(BCrypt.Net.BCrypt.Verify(request.AdminPassword, actor.PasswordHash));
        Assert.Equal(SubscriptionStatus.Trial, (await db.SubscriptionAuditLogs.SingleAsync()).ToStatus);
        Assert.IsType<BadRequestObjectResult>(await controller.Onboard(request));
        Assert.Equal(1, await db.Employees.CountAsync(e => e.RestaurantId == tenant.Id));
        var user = User(tenant.Id, actor.Id);
        var onboarding = new RestaurantOnboardingController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } } };
        Assert.IsType<OkObjectResult>(await onboarding.Complete(new RestaurantSetup { Name = tenant.Name, Address = "QA only", Phone = "0000000000", Email = actor.Email,
            AcceptOrders = false, Billing = new BillingProfile { Mode = "None", Rate = 0, BillPrefix = "QATRIAL" } }));
        Assert.False(tenant.OnboardingPending);
        Assert.False((await db.RestaurantSettings.SingleAsync(s => s.RestaurantId == tenant.Id)).IsAcceptingOrders);
        Assert.True(await service.HasCapabilityAsync(tenant.Id, Capabilities.InventoryCore));
        Assert.True(await Invoke(db, service, user, "Inventory", "GetIngredients", "GET", Capabilities.InventoryCore));
        Assert.True(await Invoke(db, service, user, "Inventory", "CreateIngredient", "POST", Capabilities.InventoryCore));
        // Only the disposable test tenant is advanced to an expired interval.
        trial.StartDateUtc = DateTime.UtcNow.AddMonths(-2); trial.EndDateUtc = trial.StartDateUtc.AddMonths(1); await db.SaveChangesAsync();
        var access = await service.GetEffectiveAccessAsync(tenant.Id, actor.Id);
        Assert.True(access!.ReadOnly); Assert.Equal("Expired", access.Plan.Status);
        Assert.False(await service.HasCapabilityAsync(tenant.Id, Capabilities.InventoryCore));
        Assert.True(await Invoke(db, service, user, "Inventory", "GetIngredients", "GET", Capabilities.InventoryCore));
        Assert.True(await Invoke(db, service, user, "PaymentReports", "Export", "GET", Capabilities.AdvancedPaymentReports));
        Assert.False(await Invoke(db, service, user, "Inventory", "CreateIngredient", "POST", Capabilities.InventoryCore));
        Assert.False(await Invoke(db, service, user, "ServiceDesk", "Pay", "POST", Capabilities.StandardBilling));
        actor.AllowedMenuIds = ["staff-management"]; await db.SaveChangesAsync();
        Assert.False(await Invoke(db, service, user, "Inventory", "GetIngredients", "GET", Capabilities.InventoryCore));
        actor.AllowedMenuIds = null; await db.SaveChangesAsync();
        await service.ChangeSubscriptionAsync(tenant.Id, new ChangeSubscriptionRequestDto { TargetPlanCode = "premium", NewStatus = "Active", EndDateUtc = DateTime.UtcNow.AddYears(1), AutoRenew = false, Reason = "Isolated paid activation test; no money collected" }, "operator@example.invalid");
        Assert.False((await service.GetEffectiveAccessAsync(tenant.Id, actor.Id))!.ReadOnly);
        Assert.True(await service.HasCapabilityAsync(tenant.Id, Capabilities.InventoryCore));
        Assert.True(await Invoke(db, service, user, "Inventory", "CreateIngredient", "POST", Capabilities.InventoryCore));
        var after = await Snapshots(db, tenant.Id);
        Assert.Equal(before.Count, after.Count);
        foreach (var row in before) Assert.Equal(row.Value, after[row.Key]);
        Assert.Equal(0, await db.Orders.CountAsync()); Assert.Equal(0, await db.TableBills.CountAsync()); Assert.Equal(0, await db.BillPayments.CountAsync());
    }
}
