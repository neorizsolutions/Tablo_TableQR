using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Npgsql;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Migrations;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public sealed class RewardsPostgresFactAttribute : FactAttribute
{
    public RewardsPostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("TABLO_REWARDS_TEST_CONNECTION")))
            Skip = "Set the dedicated isolated local rewards PostgreSQL connection.";
    }
}

public class VisitRewardsPostgresTests
{
    private sealed class Clock(DateTime value) : TimeProvider
    {
        public DateTime Value = value;
        public override DateTimeOffset GetUtcNow() => new(Value, TimeSpan.Zero);
    }
    private static ApplicationDbContext Context(string connection) => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);

    [RewardsPostgresFact]
    public async Task ActualMigrationRegistrationConcurrentFifthStampAndFullSettlement()
        => await WithDatabase(connection => Exercise(connection, false));

    [RewardsPostgresFact]
    public async Task ActualMigrationRegistrationConcurrentFifthStampAndPartialPayments()
        => await WithDatabase(connection => Exercise(connection, true));

    private static async Task WithDatabase(Func<string, Task> test)
    {
        var setting = Environment.GetEnvironmentVariable("TABLO_REWARDS_TEST_CONNECTION") ?? throw new InvalidOperationException("Configure the isolated rewards test database.");
        var builder = new NpgsqlConnectionStringBuilder(setting);
        if (builder.Host != "tablo-rewards-db" || builder.Port != 5432 || builder.Username != "tablo_test" || builder.Database != "postgres")
            throw new InvalidOperationException("Only the dedicated isolated rewards container is allowed.");
        builder.Pooling = false;
        await using var admin = new NpgsqlConnection(builder.ConnectionString);
        await admin.OpenAsync();
        var name = "tablo_reward_test_" + Guid.NewGuid().ToString("N");
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {name}", admin)) await create.ExecuteNonQueryAsync();
        builder.Database = name;
        try { await test(builder.ConnectionString); }
        finally { await using var drop = new NpgsqlCommand($"DROP DATABASE {name} WITH (FORCE)", admin); await drop.ExecuteNonQueryAsync(); }
    }

    private static async Task Exercise(string connection, bool partial)
    {
        await using var db = Context(connection);
        await db.Database.EnsureCreatedAsync();
        // Build the pre-feature baseline, then exercise the exact additive migration,
        // rather than mistaking EnsureCreated's current model for migration evidence.
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE "SettledBillItemCosts" DROP COLUMN "VisitRewardId";
            DROP TABLE "VisitRewards";
            DROP TABLE "VerifiedRewardVisits";
            DROP TABLE "VisitRewardPrograms";
            """);
        foreach (var sql in new AddVisitRewards().UpOperations.Cast<SqlOperation>()) await db.Database.ExecuteSqlRawAsync(sql.Sql);

        var tenant = Guid.NewGuid(); var actor = Guid.NewGuid();
        var restaurant = new Restaurant { Id = tenant, Name = "Local rewards QA", ContactEmail = "rewards@example.invalid" };
        var table = new RestaurantTable { Id = Guid.NewGuid(), RestaurantId = tenant, TableNumber = 1, IsActive = true, QRToken = Guid.NewGuid().ToString("N") };
        var role = new Role { Id = Guid.NewGuid(), Name = "Admin" };
        var employee = new Employee { Id = actor, RestaurantId = tenant, Role = role, FirstName = "QA", LastName = "Tester", Email = "qa@example.invalid", PasswordHash = "test-only-not-a-login", IsActive = true };
        var category = new Category { Id = Guid.NewGuid(), RestaurantId = tenant, Name = "Tea" };
        var menu = new MenuItem { Id = Guid.NewGuid(), RestaurantId = tenant, Category = category, Name = "Tea", Price = 20, IsAvailable = true };
        var ingredient = new Ingredient { RestaurantId = tenant, Name = "Sugar", BaseUnit = "g", CurrentAverageCost = .5m };
        var plan = new Plan { Id = Guid.NewGuid(), Code = "premium", Name = "Existing monthly agreement", MonthlyPriceInr = 4999, IsActive = true };
        var subscription = new Subscription { Id = Guid.NewGuid(), RestaurantId = tenant, Plan = plan, Status = SubscriptionStatus.Active, StartDateUtc = DateTime.UtcNow.AddMonths(-1), EndDateUtc = DateTime.UtcNow.AddMonths(11), AutoRenew = true, Notes = "Must remain byte-for-byte unchanged" };
        db.AddRange(restaurant, table, role, employee, category, menu, ingredient, plan, subscription,
            new RecipeItem { RestaurantId = tenant, MenuItemId = menu.Id, Ingredient = ingredient, UsableQuantity = 10, YieldPercent = 100 },
            new StockMovement { RestaurantId = tenant, Ingredient = ingredient, QuantityChange = 1000, UnitSnapshot = "g", Reason = "OpeningBalance", UnitCostSnapshot = .5m, TotalCost = 500 });
        await db.SaveChangesAsync();
        var oldSubscription = JsonSerializer.Serialize(await db.Subscriptions.AsNoTracking().SingleAsync());
        var oldPlan = JsonSerializer.Serialize(await db.Plans.AsNoTracking().SingleAsync());
        var principal = new ClaimsPrincipal(new ClaimsIdentity([
            new Claim("RestaurantId", tenant.ToString()), new Claim(ClaimTypes.NameIdentifier, actor.ToString()), new Claim(ClaimTypes.Role, "Admin")], "test"));
        var customers = new CustomersController(db) { ControllerContext = new() { HttpContext = new DefaultHttpContext { User = principal } } };
        var registration = Assert.IsType<CreatedAtActionResult>(await customers.Create(tenant, new() { Name = "Rewards Guest", Phone = "+91 98765 43210", ConsentGiven = true }));
        var customerId = Assert.IsType<CustomerProfileDto>(registration.Value).Id;
        Assert.IsType<ConflictObjectResult>(await customers.Create(tenant, new() { Name = "Same phone", Phone = "9876543210", ConsentGiven = true }));
        var clock = new Clock(DateTime.UtcNow.Date.AddDays(-5).AddHours(10));
        var rewards = new VisitRewardsService(db, clock);
        await rewards.Configure(tenant, actor, true, menu.Id);
        Guid fifthBill = Guid.Empty;
        for (var day = 0; day < 5; day++)
        {
            clock.Value = DateTime.UtcNow.Date.AddDays(day - 5).AddHours(10);
            // Paid historical visit fixtures permit testing five business days in one run.
            var paid = new TableBill { RestaurantId = tenant, TableId = table.Id, BillSequenceNumber = day + 1, BillNumber = $"QA-{day+1}", Subtotal = 100, TotalAmount = 100, SettledAtUtc = clock.Value.AddMinutes(-5), SettledByEmployeeId = actor, PaymentMethod = "Cash" };
            db.Add(paid);
            db.BillPayments.Add(new() { RestaurantId = tenant, TableBillId = paid.Id, ActorEmployeeId = actor, Method = "Cash", Amount = 100, OperationId = Guid.NewGuid(), AcknowledgementJson = "{}", CollectedAtUtc = paid.SettledAtUtc.Value });
            await db.SaveChangesAsync();
            if (day < 4) await rewards.Verify(tenant, actor, new(customerId, paid.Id, true));
            else fifthBill = paid.Id;
        }
        async Task Fifth()
        {
            await using var concurrent = Context(connection);
            await new VisitRewardsService(concurrent, clock).Verify(tenant, actor, new(customerId, fifthBill, true));
        }
        await Task.WhenAll(Fifth(), Fifth());
        db.ChangeTracker.Clear();
        Assert.Equal(5, await db.VerifiedRewardVisits.CountAsync());
        var reward = await db.VisitRewards.AsNoTracking().SingleAsync();
        Assert.Equal(1, reward.Cycle);
        Assert.Equal(500, await db.BillPayments.SumAsync(p => p.Amount));
        Assert.Equal(1000, await db.StockMovements.SumAsync(m => m.QuantityChange));

        var bill = new TableBill { RestaurantId = tenant, TableId = table.Id, TableNumberSnapshot = 1, BillSequenceNumber = 6, CreatedAtUtc = DateTime.UtcNow,
            BillingProfileSnapshot = JsonSerializer.Serialize(new BillingProfile { Mode = "Exclusive", Rate = 5 }) };
        var freeLine = new OrderItem { Id = Guid.NewGuid(), MenuItemId = menu.Id, Quantity = 1, UnitPrice = 20, ItemNameSnapshot = "Tea" };
        var order = new Order { Id = Guid.NewGuid(), RestaurantId = tenant, TableId = table.Id, OrderNumber = 1, TableBill = bill, Status = "Served", Subtotal = 40, Tax = 2, TotalAmount = 42,
            CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow, OrderItems = [freeLine, new() { Id = Guid.NewGuid(), MenuItemId = menu.Id, Quantity = 1, UnitPrice = 20, ItemNameSnapshot = "Tea" }] };
        db.Add(order); await db.SaveChangesAsync();
        var before = await new BillingService(db).GetBillAsync(tenant, bill.Id);
        Assert.Equal(42, before.TotalAmount);
        var apply = new RedeemVisitRewardRequest(bill.Id, freeLine.Id, Guid.NewGuid(), before.Revision);
        async Task Apply()
        {
            await using var concurrent = Context(connection);
            await new VisitRewardsService(concurrent).Redeem(tenant, actor, reward.Id, apply);
        }
        await Task.WhenAll(Apply(), Apply());
        db.ChangeTracker.Clear();
        var after = await new BillingService(db).GetBillAsync(tenant, bill.Id);
        Assert.Equal(20, after.Subtotal); Assert.Equal(1, after.Tax); Assert.Equal(21, after.TotalAmount);
        Assert.Equal(1000, await db.StockMovements.SumAsync(m => m.QuantityChange));
        Assert.Empty(await db.SettledBillItemCosts.ToListAsync());
        await Assert.ThrowsAsync<ServiceConflictException>(() => new FloorOperationsService(db).SplitAsync(tenant, actor, bill.Id, new(Guid.NewGuid(), after.Revision, [10,11], null)));
        if (partial)
        {
            var payments = new BillPaymentService(db);
            await payments.RecordAsync(tenant, actor, bill.Id, new(Guid.NewGuid(), "Cash", 10, after.Revision, 21));
            Assert.Equal(1000, await db.StockMovements.SumAsync(m => m.QuantityChange));
            var last = new RecordBillPayment(Guid.NewGuid(), "UPI", 11, after.Revision, 11);
            await payments.RecordAsync(tenant, actor, bill.Id, last);
            await payments.RecordAsync(tenant, actor, bill.Id, last);
        }
        else
        {
            var settle = new SettleBillRequestDto { OperationId = Guid.NewGuid(), ExpectedRevision = after.Revision, ExpectedTotal = 21, PaymentMethod = "Cash" };
            await new BillingService(db).SettleAsync(tenant, bill.Id, actor, settle);
            await new BillingService(db).SettleAsync(tenant, bill.Id, actor, settle);
        }
        db.ChangeTracker.Clear();
        Assert.Equal(980, await db.StockMovements.SumAsync(m => m.QuantityChange));
        var movement = Assert.Single(await db.StockMovements.Where(m => m.ReferenceType == "TableBill" && m.ReferenceId == bill.Id.ToString()).ToListAsync());
        Assert.Equal(-20, movement.QuantityChange); Assert.Equal(10, movement.TotalCost);
        var cost = await db.SettledBillItemCosts.SingleAsync(c => c.VisitRewardId == reward.Id);
        Assert.True(cost.IsCostComplete); Assert.Equal(5, cost.TotalIngredientCost); Assert.Equal(0, cost.NetRevenue); Assert.Equal(0, cost.AllocatedTax);
        Assert.Equal(10, await db.SettledBillItemCosts.SumAsync(c => c.TotalIngredientCost));
        Assert.False(await db.StockMovements.AnyAsync(m => m.Reason.Contains("Waste")));
        Assert.Equal(21, (await new BillingService(db).ReceiptAsync(tenant, bill.Id)).TotalAmount);
        Assert.Equal(oldSubscription, JsonSerializer.Serialize(await db.Subscriptions.AsNoTracking().SingleAsync()));
        Assert.Equal(oldPlan, JsonSerializer.Serialize(await db.Plans.AsNoTracking().SingleAsync()));
        // The actual database index must reject a duplicate customer/day stamp.
        var existing = await db.VerifiedRewardVisits.AsNoTracking().FirstAsync();
        db.VerifiedRewardVisits.Add(new() { RestaurantId = tenant, CustomerId = customerId, BillId = existing.BillId, BusinessDate = existing.BusinessDate, VerifiedByEmployeeId = actor });
        var duplicate = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        Assert.IsType<PostgresException>(duplicate.InnerException);
        Assert.Equal("23505", ((PostgresException)duplicate.InnerException!).SqlState);
    }
}
