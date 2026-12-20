using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using Tablo.Api.Attributes;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Interfaces;
using Tablo.Api.Services;
using Xunit;

namespace Tablo.Api.Tests;

public class PremiumTrialTests
{
    private static ApplicationDbContext Database() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)).Options);

    [Theory]
    [InlineData(2026, 1, 31, 2026, 2, 28)]
    [InlineData(2028, 1, 31, 2028, 2, 29)]
    [InlineData(2026, 12, 18, 2027, 1, 18)]
    public void OneCalendarMonthDoesNotBecomeThirtyDays(int y, int m, int d, int ey, int em, int ed)
    {
        var start = new DateTime(y, m, d, 10, 0, 0, DateTimeKind.Utc);
        var trial = SubscriptionTrialPolicy.CreatePremiumTrial(Guid.NewGuid(), Guid.NewGuid(), start);
        Assert.Equal(new DateTime(ey, em, ed, 10, 0, 0, DateTimeKind.Utc), trial.EndDateUtc);
        Assert.Equal(SubscriptionStatus.Trial, trial.Status);
        Assert.False(trial.AutoRenew);
        Assert.False(SubscriptionTrialPolicy.IsExpired(trial, trial.EndDateUtc.AddTicks(-1)));
        Assert.True(SubscriptionTrialPolicy.IsExpired(trial, trial.EndDateUtc));
    }

    [Fact]
    public async Task OnboardingCreatesOnlyNewPremiumTrialAndPreservesExistingPaidSubscription()
    {
        await using var db = Database();
        var premium = new Plan { Id = Guid.NewGuid(), Code = "premium", Name = "Premium", IsActive = true, FeaturesJson = "[\"qr_ordering\"]" };
        var role = new Role { Id = Guid.NewGuid(), Name = "Admin" };
        var old = new Subscription { Id = Guid.NewGuid(), RestaurantId = Guid.NewGuid(), PlanId = premium.Id, Status = SubscriptionStatus.Active,
            StartDateUtc = DateTime.UtcNow.AddMonths(-2), EndDateUtc = DateTime.UtcNow.AddMonths(10), AutoRenew = true, Notes = "Existing paid contract" };
        var oldEnd = old.EndDateUtc;
        db.Plans.Add(premium); db.Roles.Add(role); db.Subscriptions.Add(old); await db.SaveChangesAsync();
        var controller = new SystemAdminController(Mock.Of<IAuthService>(), new ConfigurationBuilder().Build(), db, Mock.Of<ISubscriptionService>())
        { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        var before = DateTime.UtcNow;
        Assert.IsType<OkObjectResult>(await controller.Onboard(new SysAdminOnboardDto { RestaurantName = "QA Trial", AdminFirstName = "QA", AdminLastName = "Tester", AdminEmail = "qa@example.invalid", AdminPassword = "Local-test-only-123!", PlanCode = "basic" }));
        var trial = await db.Subscriptions.SingleAsync(s => s.Id != old.Id);
        Assert.Equal(premium.Id, trial.PlanId);
        Assert.Equal(SubscriptionStatus.Trial, trial.Status);
        Assert.InRange(trial.StartDateUtc, before, DateTime.UtcNow);
        Assert.Equal(trial.StartDateUtc.AddMonths(1), trial.EndDateUtc);
        Assert.False(trial.AutoRenew);
        Assert.Equal(SubscriptionStatus.Trial, (await db.SubscriptionAuditLogs.SingleAsync()).ToStatus);
        Assert.Equal(SubscriptionStatus.Active, old.Status); Assert.Equal(oldEnd, old.EndDateUtc); Assert.True(old.AutoRenew); Assert.Equal("Existing paid contract", old.Notes);
    }

    [Fact]
    public async Task MissingPremiumPlanFailsBeforeCreatingAnyTenant()
    {
        await using var db = Database(); db.Roles.Add(new Role { Id = Guid.NewGuid(), Name = "Admin" }); await db.SaveChangesAsync();
        var controller = new SystemAdminController(Mock.Of<IAuthService>(), new ConfigurationBuilder().Build(), db, Mock.Of<ISubscriptionService>());
        Assert.IsType<ConflictObjectResult>(await controller.Onboard(new SysAdminOnboardDto { AdminEmail = "qa@example.invalid" }));
        Assert.Empty(db.Restaurants); Assert.Empty(db.Employees); Assert.Empty(db.Subscriptions);
    }

    [Theory]
    [InlineData("GET", true, true)]
    [InlineData("POST", true, false)]
    [InlineData("GET", false, false)]
    public async Task ExpiredTrialRetainsMenuScopedReadsAndBlocksWrites(string method, bool menuAllowed, bool expected)
    {
        await using var db = Database();
        var restaurant = new Restaurant { Id = Guid.NewGuid(), Name = "QA", ContactEmail = "qa@example.invalid" };
        var role = new Role { Id = Guid.NewGuid(), Name = "Admin" };
        var employee = new Employee { Id = Guid.NewGuid(), Restaurant = restaurant, RestaurantId = restaurant.Id, Role = role, RoleId = role.Id,
            Email = "qa@example.invalid", IsActive = true, AllowedMenuIds = menuAllowed ? null : ["staff-management"] };
        var plan = new Plan { Id = Guid.NewGuid(), Code = "premium", Name = "Premium", FeaturesJson = "[\"inventory_core\"]" };
        var trial = SubscriptionTrialPolicy.CreatePremiumTrial(restaurant.Id, plan.Id, DateTime.UtcNow.AddMonths(-2)); trial.Plan = plan;
        db.Restaurants.Add(restaurant); db.Roles.Add(role); db.Employees.Add(employee); db.Plans.Add(plan); db.Subscriptions.Add(trial); await db.SaveChangesAsync();
        var service = new SubscriptionService(db, NullLogger<SubscriptionService>.Instance);
        Assert.False(await service.HasCapabilityAsync(restaurant.Id, "inventory_core"));
        var effective = await service.GetEffectiveAccessAsync(restaurant.Id, employee.Id);
        Assert.True(effective!.ReadOnly); Assert.Equal("Expired", effective.Plan.Status);
        var http = new DefaultHttpContext(); http.Request.Method = method;
        http.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, employee.Id.ToString()), new Claim("RestaurantId", restaurant.Id.ToString()), new Claim(ClaimTypes.Role, "Admin")], "test"));
        var descriptor = new ControllerActionDescriptor { ControllerName = "Inventory", ActionName = "GetIngredients" };
        var action = new ActionContext(http, new RouteData(), descriptor);
        var context = new ActionExecutingContext(action, [], new Dictionary<string, object?>(), new object());
        var called = false;
        http.RequestServices = new ServiceCollection().AddSingleton<ISubscriptionService>(service).BuildServiceProvider();
        await new NavigationAccessFilter(db, service).OnActionExecutionAsync(context, async () =>
        {
            await new RequireCapabilityAttribute("inventory_core").OnActionExecutionAsync(context, () =>
            {
                called = true;
                return Task.FromResult(new ActionExecutedContext(action, [], new object()));
            });
            return new ActionExecutedContext(action, [], new object());
        });
        Assert.Equal(expected, called);
        Assert.False(SubscriptionTrialPolicy.AllowsRead(http, Guid.NewGuid(), "inventory_core"));
        db.ChangeTracker.Clear(); Assert.Equal(SubscriptionStatus.Trial, (await db.Subscriptions.SingleAsync()).Status);
    }

    [Fact]
    public void ExistingActiveSubscriptionIsNotReclassifiedOrMutated()
    {
        var old = new Subscription { Status = SubscriptionStatus.Active, EndDateUtc = DateTime.UtcNow.AddYears(-1), AutoRenew = true };
        Assert.False(SubscriptionTrialPolicy.IsExpired(old, DateTime.UtcNow));
        Assert.Equal(SubscriptionStatus.Active, SubscriptionTrialPolicy.EffectiveStatus(old, DateTime.UtcNow));
        Assert.True(old.AutoRenew);
    }
}
