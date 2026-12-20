using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class VisitRewardsTests : IDisposable
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Value = new(2026, 12, 1, 10, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Value;
    }
    private readonly ApplicationDbContext db = new(new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private readonly Clock clock = new();
    private readonly Guid tenant = Guid.NewGuid(), actor = Guid.NewGuid();
    private readonly CustomerProfile customer;
    private readonly RestaurantTable table;
    private readonly MenuItem tea;
    private readonly Ingredient sugar;
    private VisitRewardsService Service => new(db, clock);
    public VisitRewardsTests()
    {
        var restaurant = new Restaurant { Id = tenant, Name = "Rewards test", ContactEmail = "rewards@example.test" };
        var role = new Role { Id = Guid.NewGuid(), Name = "Admin" };
        table = new RestaurantTable { Id = Guid.NewGuid(), RestaurantId = tenant, QRToken = "reward-test", TableNumber = 1, IsActive = true };
        var category = new Category { Id = Guid.NewGuid(), RestaurantId = tenant, Name = "Tea" };
        tea = new MenuItem { Id = Guid.NewGuid(), RestaurantId = tenant, CategoryId = category.Id, Category = category, Name = "Tea", Price = 20, IsAvailable = true };
        sugar = new Ingredient { Id = Guid.NewGuid(), RestaurantId = tenant, Name = "Sugar", BaseUnit = "g", CurrentAverageCost = .5m };
        customer = new CustomerProfile { RestaurantId = tenant, Name = "Test guest", Phone = "9876543210", ConsentGiven = true };
        db.AddRange(restaurant, role, table, category, tea, sugar, customer,
            new Employee { Id = actor, RestaurantId = tenant, Role = role, IsActive = true, Email = "admin@example.test" },
            new RecipeItem { RestaurantId = tenant, MenuItemId = tea.Id, IngredientId = sugar.Id, Ingredient = sugar, UsableQuantity = 10 },
            new VisitRewardProgram { RestaurantId = tenant, Enabled = true, MenuItemId = tea.Id, UpdatedByEmployeeId = actor });
        db.SaveChanges();
    }
    private TableBill PaidBill()
    {
        var bill = new TableBill { RestaurantId = tenant, TableId = table.Id, TotalAmount = 100, PaymentMethod = "Cash", SettledAtUtc = clock.Value.UtcDateTime.AddMinutes(-5) };
        db.Add(bill); db.SaveChanges(); return bill;
    }
    private (VisitReward Reward, TableBill Bill, OrderItem Line) RedemptionScenario(bool paidItem = true)
    {
        var reward = new VisitReward { RestaurantId = tenant, CustomerId = customer.Id, MenuItemId = tea.Id, ItemName = tea.Name, Cycle = 1, CreatedAtUtc = clock.Value.UtcDateTime.AddDays(-1) };
        var bill = new TableBill { RestaurantId = tenant, TableId = table.Id, CreatedAtUtc = clock.Value.UtcDateTime, BillingProfileSnapshot = JsonSerializer.Serialize(new BillingProfile { Mode = "Exclusive", Rate = 5 }) };
        var line = new OrderItem { Id = Guid.NewGuid(), MenuItemId = tea.Id, MenuItem = tea, Quantity = 1, UnitPrice = 20, ItemNameSnapshot = "Tea" };
        var order = new Order { Id = Guid.NewGuid(), RestaurantId = tenant, TableId = table.Id, Status = "Served", TableBillId = bill.Id, TableBill = bill, CreatedAt = clock.Value.UtcDateTime, UpdatedAt = clock.Value.UtcDateTime, OrderItems = [line] };
        if (paidItem) order.OrderItems.Add(new OrderItem { Id = Guid.NewGuid(), MenuItemId = tea.Id, MenuItem = tea, Quantity = 1, UnitPrice = 20, ItemNameSnapshot = "Tea" });
        order.Subtotal = paidItem ? 40 : 20; order.Tax = paidItem ? 2 : 1; order.TotalAmount = order.Subtotal + order.Tax;
        bill.Orders.Add(order); db.AddRange(reward, bill); db.SaveChanges(); return (reward, bill, line);
    }
    private async Task<RedeemVisitRewardRequest> Request(TableBill bill, OrderItem line) => new(bill.Id, line.Id, Guid.NewGuid(), (await new BillingService(db).GetBillAsync(tenant, bill.Id)).Revision);

    [Fact]
    public async Task FiveDistinctPaidDaysIssueOneRewardAndDuplicateDoesNotEarn()
    {
        for (var day = 0; day < 5; day++)
        {
            clock.Value = clock.Value.AddDays(1);
            var bill = PaidBill();
            var request = new VerifyRewardVisitRequest(customer.Id, bill.Id, true);
            await Service.Verify(tenant, actor, request);
            await Service.Verify(tenant, actor, request);
        }
        Assert.Equal(5, await db.VerifiedRewardVisits.CountAsync());
        var reward = Assert.Single(await db.VisitRewards.ToListAsync());
        Assert.Equal(1, reward.Cycle); Assert.Equal(tea.Id, reward.MenuItemId);
        Assert.Empty(await db.StockMovements.ToListAsync());
        Assert.Empty(await db.SettledBillItemCosts.ToListAsync());
    }

    [Fact]
    public async Task SecondBillOnSameDayDoesNotEarnAnotherStamp()
    {
        await Service.Verify(tenant, actor, new(customer.Id, PaidBill().Id, true));
        await Service.Verify(tenant, actor, new(customer.Id, PaidBill().Id, true));
        Assert.Single(await db.VerifiedRewardVisits.ToListAsync());
    }

    [Fact]
    public async Task UnpaidOldFreeSplitAndUnconfirmedVisitsFailClosed()
    {
        var bill = PaidBill(); var request = new VerifyRewardVisitRequest(customer.Id, bill.Id, true);
        await Assert.ThrowsAsync<ArgumentException>(() => Service.Verify(tenant, actor, request with { ConfirmedPresent = false }));
        bill.SettledAtUtc = null; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Verify(tenant, actor, request));
        bill.SettledAtUtc = clock.Value.UtcDateTime.AddDays(-2); await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Verify(tenant, actor, request));
        bill.SettledAtUtc = clock.Value.UtcDateTime; bill.TotalAmount = 0; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Verify(tenant, actor, request));
        bill.TotalAmount = 100; bill.ParentBillId = Guid.NewGuid(); await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Verify(tenant, actor, request));
        Assert.Empty(await db.VerifiedRewardVisits.ToListAsync());
    }

    [Fact]
    public async Task ConsentAndTenantIsolationAreRequired()
    {
        var bill = PaidBill(); customer.ConsentGiven = false; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Verify(tenant, actor, new(customer.Id, bill.Id, true)));
        customer.ConsentGiven = true; customer.RestaurantId = Guid.NewGuid(); await db.SaveChangesAsync();
        await Assert.ThrowsAsync<KeyNotFoundException>(() => Service.Verify(tenant, actor, new(customer.Id, bill.Id, true)));
        Assert.Empty(await db.VerifiedRewardVisits.ToListAsync());
    }

    [Fact]
    public async Task ProgramRequiresRecipeAndDisablingPreservesEarnedRewards()
    {
        var (reward, _, _) = RedemptionScenario();
        sugar.CurrentAverageCost = 0; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Configure(tenant, actor, true, tea.Id));
        await Service.Configure(tenant, actor, false, null);
        Assert.False((await db.VisitRewardPrograms.SingleAsync()).Enabled);
        Assert.Equal(reward.Id, (await db.VisitRewards.SingleAsync()).Id);
    }

    [Fact]
    public async Task RedemptionChangesPayableThenSettlementConsumesRecipeAndRecordsCostOnceWithoutWaste()
    {
        var (reward, bill, line) = RedemptionScenario();
        var request = await Request(bill, line);
        await Service.Redeem(tenant, actor, reward.Id, request);
        await Service.Redeem(tenant, actor, reward.Id, request);
        Assert.Equal(0, line.UnitPrice);
        Assert.Equal(20, reward.OriginalUnitPrice);
        Assert.Contains("Visit reward", line.ItemNameSnapshot);
        var review = await new BillingService(db).GetBillAsync(tenant, bill.Id);
        Assert.Equal(20, review.Subtotal); Assert.Equal(1, review.Tax); Assert.Equal(21, review.TotalAmount);
        Assert.Empty(await db.StockMovements.ToListAsync());
        var settle = new SettleBillRequestDto { OperationId = Guid.NewGuid(), ExpectedRevision = review.Revision, ExpectedTotal = 21, PaymentMethod = "Cash" };
        await new BillingService(db).SettleAsync(tenant, bill.Id, actor, settle);
        await new BillingService(db).SettleAsync(tenant, bill.Id, actor, settle);
        var movement = Assert.Single(await db.StockMovements.ToListAsync());
        Assert.Equal(-20, movement.QuantityChange); Assert.Equal("OrderDeduction", movement.Reason);
        Assert.Equal(10, movement.TotalCost);
        var cost = Assert.Single(await db.SettledBillItemCosts.Where(c => c.VisitRewardId == reward.Id).ToListAsync());
        Assert.Equal(5, cost.TotalIngredientCost); Assert.Equal(0, cost.NetRevenue); Assert.Equal(0, cost.AllocatedTax); Assert.True(cost.IsCostComplete);
        Assert.Equal(2, await db.SettledBillItemCosts.CountAsync());
        Assert.DoesNotContain(await db.StockMovements.ToListAsync(), m => m.Reason.Contains("Waste"));
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Redeem(tenant, actor, reward.Id, request with { OperationId = Guid.NewGuid() }));
    }

    [Theory]
    [InlineData("None", 0, 20)]
    [InlineData("Exclusive", 18, 23.6)]
    [InlineData("Inclusive", 5, 20)]
    public async Task RewardRepricingUsesBillTaxSnapshot(string mode, decimal rate, decimal expectedTotal)
    {
        var (reward, bill, line) = RedemptionScenario();
        var profile = new BillingProfile { Mode = mode, Rate = rate };
        bill.BillingProfileSnapshot = JsonSerializer.Serialize(profile);
        var order = bill.Orders.Single(); var before = profile.CalculateLines(order.OrderItems, FoodChannel.DineIn);
        order.Subtotal = before.Net; order.Tax = before.Tax; order.TotalAmount = before.Net + before.Tax; await db.SaveChangesAsync();
        await Service.Redeem(tenant, actor, reward.Id, await Request(bill, line));
        Assert.Equal(expectedTotal, (await new BillingService(db).GetBillAsync(tenant, bill.Id)).TotalAmount);
    }

    [Fact]
    public async Task PaymentStartedStaleReviewSameVisitAndQuantityChangesCannotRedeem()
    {
        var (reward, bill, line) = RedemptionScenario(); var request = await Request(bill, line);
        bill.PaymentRevision = "started"; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Redeem(tenant, actor, reward.Id, request));
        bill.PaymentRevision = null; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Redeem(tenant, actor, reward.Id, request with { ExpectedRevision = "stale" }));
        line.Quantity = 2; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(async () => await Service.Redeem(tenant, actor, reward.Id, await Request(bill, line)));
        line.Quantity = 1; reward.CreatedAtUtc = bill.CreatedAtUtc; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(async () => await Service.Redeem(tenant, actor, reward.Id, await Request(bill, line)));
        Assert.Null(reward.RedemptionBillId); Assert.Equal(20, line.UnitPrice);
    }

    [Fact]
    public async Task BillWithRewardCannotBeSplit()
    {
        var (reward, bill, line) = RedemptionScenario();
        await Service.Redeem(tenant, actor, reward.Id, await Request(bill, line));
        var review = await new BillingService(db).GetBillAsync(tenant, bill.Id);
        await Assert.ThrowsAsync<ServiceConflictException>(() => new FloorOperationsService(db).SplitAsync(tenant, actor, bill.Id, new(Guid.NewGuid(), review.Revision, [10,11], null)));
    }

    [Fact]
    public async Task PartialPaymentsOnlyConsumeRewardIngredientsOnFinalSettlement()
    {
        var (reward, bill, line) = RedemptionScenario();
        await Service.Redeem(tenant, actor, reward.Id, await Request(bill, line));
        var review = await new BillingService(db).GetBillAsync(tenant, bill.Id);
        var payments = new BillPaymentService(db);
        var first = new RecordBillPayment(Guid.NewGuid(), "Cash", 10, review.Revision, 21);
        await payments.RecordAsync(tenant, actor, bill.Id, first);
        Assert.Empty(await db.StockMovements.ToListAsync());
        Assert.Empty(await db.SettledBillItemCosts.ToListAsync());
        var last = new RecordBillPayment(Guid.NewGuid(), "UPI", 11, review.Revision, 11);
        await payments.RecordAsync(tenant, actor, bill.Id, last);
        await payments.RecordAsync(tenant, actor, bill.Id, last);
        Assert.Equal(2, await db.BillPayments.CountAsync());
        Assert.Single(await db.StockMovements.ToListAsync());
        Assert.Equal(5, (await db.SettledBillItemCosts.SingleAsync(c => c.VisitRewardId == reward.Id)).TotalIngredientCost);
    }

    [Fact]
    public async Task FreeOnlyRewardBillSettlesAtZeroAndDoesNotEarnAnotherVisit()
    {
        var (reward, bill, line) = RedemptionScenario(false);
        await Service.Redeem(tenant, actor, reward.Id, await Request(bill, line));
        var review = await new BillingService(db).GetBillAsync(tenant, bill.Id);
        Assert.Equal(0, review.TotalAmount);
        await new BillingService(db).SettleAsync(tenant, bill.Id, actor, new() { OperationId = Guid.NewGuid(), ExpectedRevision = review.Revision, ExpectedTotal = 0, PaymentMethod = "Cash" });
        Assert.Equal(-10, (await db.StockMovements.SingleAsync()).QuantityChange);
        Assert.Equal(5, (await db.SettledBillItemCosts.SingleAsync()).TotalIngredientCost);
        clock.Value = DateTimeOffset.UtcNow;
        await Assert.ThrowsAsync<ServiceConflictException>(() => Service.Verify(tenant, actor, new(customer.Id, bill.Id, true)));
    }

    [Fact]
    public void RewardEndpointsKeepTenantAndMenuBoundaries()
    {
        Assert.Equal(new[] { "crm-loyalty" }, Tablo.Api.Attributes.NavigationAccessFilter.RequiredMenus("VisitRewards", "Redeem", "POST"));
        var attribute = typeof(Tablo.Api.Controllers.VisitRewardsController).GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), true)
            .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>().Single();
        Assert.Equal("Admin,Owner", attribute.Roles);
    }
    public void Dispose() => db.Dispose();
}
