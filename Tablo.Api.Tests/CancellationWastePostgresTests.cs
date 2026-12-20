using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Npgsql;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Hubs;
using Tablo.Api.Interfaces;
using Tablo.Api.Repositories;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class CancellationWastePostgresTests
{
    private static ApplicationDbContext Context(string connection) => new(
        new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);

    private static async Task WithDatabase(Func<string, Task> test)
    {
        var setting = Environment.GetEnvironmentVariable("TABLO_CANCELLATION_TEST_CONNECTION")
            ?? throw new InvalidOperationException("Configure the isolated cancellation PostgreSQL test container.");
        var connection = new NpgsqlConnectionStringBuilder(setting);
        if (connection.Host != "tablo-cancellation-db" || connection.Port != 5432 ||
            connection.Username != "tablo_test" || connection.Database != "postgres")
            throw new InvalidOperationException("Only the dedicated cancellation test container is allowed.");
        connection.Pooling = false;
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync();
        var name = "tablo_cancel_" + Guid.NewGuid().ToString("N");
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {name}", admin))
            await create.ExecuteNonQueryAsync();
        connection.Database = name;
        try
        {
            await using (var schema = Context(connection.ConnectionString))
                await schema.Database.EnsureCreatedAsync();
            await test(connection.ConnectionString);
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP DATABASE {name} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }

    private static OrderService Service(ApplicationDbContext db)
    {
        var subscriptions = new Mock<ISubscriptionService>();
        subscriptions.Setup(s => s.HasCapabilityAsync(It.IsAny<Guid>(), It.IsAny<string>())).ReturnsAsync(true);
        return new(new OrderRepository(db), Mock.Of<IHubContext<OrderHub>>(), db,
            NullLogger<OrderService>.Instance, subscriptions: subscriptions.Object);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(true, true)]
    [InlineData(false, false)]
    [InlineData(false, true)]
    public async Task PartialWasteThenRemainingCancellationHasDistinctLedgerReferencesAndNoDuplicateConsumption(
        bool finishWholeOrder, bool legacyFirstReference)
    {
        await WithDatabase(async connection =>
        {
            Guid restaurantId, orderId, itemId, billId, actorId, sugarId, teaId;
            await using (var seed = Context(connection))
            {
                var restaurant = new Restaurant { Id = Guid.NewGuid(), Name = "Cancellation regression", ContactEmail = "cancel@test.invalid" };
                var table = new RestaurantTable { Id = Guid.NewGuid(), Restaurant = restaurant, TableNumber = 8,
                    IsActive = true, QRToken = Guid.NewGuid().ToString("N") };
                var actor = new Employee { Id = Guid.NewGuid(), Restaurant = restaurant,
                    Role = new Role { Id = Guid.NewGuid(), Name = "Admin" }, Email = "cancel@test.invalid", IsActive = true };
                var category = new Category { Id = Guid.NewGuid(), Restaurant = restaurant, Name = "Test drinks" };
                var menu = new MenuItem { Id = Guid.NewGuid(), Restaurant = restaurant, Category = category,
                    Name = "Test Black Tea", Price = 15m, IsAvailable = true };
                var bill = new TableBill { RestaurantId = restaurant.Id, TableId = table.Id };
                var order = new Order { Id = Guid.NewGuid(), Restaurant = restaurant, Table = table, TableBill = bill,
                    Status = "Accepted", CancellationReview = true, Subtotal = 30m, Tax = 2m, TotalAmount = 32m };
                var item = new OrderItem { Order = order, MenuItem = menu, Quantity = 2,
                    ItemNameSnapshot = "Test Black Tea", UnitPrice = 15m, ReleaseState = "Held" };
                var sugar = new Ingredient { Restaurant = restaurant, Name = "Test sugar", BaseUnit = "g", CurrentAverageCost = 0.045m };
                var tea = new Ingredient { Restaurant = restaurant, Name = "Test tea", BaseUnit = "g", CurrentAverageCost = 0.35m };
                seed.AddRange(restaurant, table, actor, category, menu, bill, order, item, sugar, tea,
                    new RestaurantSettings { RestaurantId = restaurant.Id, KotPrintingEnabled = true },
                    new RecipeItem { RestaurantId = restaurant.Id, MenuItem = menu, Ingredient = sugar, UsableQuantity = 15m },
                    new RecipeItem { RestaurantId = restaurant.Id, MenuItem = menu, Ingredient = tea, UsableQuantity = 8m },
                    new StockReservation { RestaurantId = restaurant.Id, Order = order, OrderItem = item, Ingredient = sugar, ReservedQuantity = 30m },
                    new StockReservation { RestaurantId = restaurant.Id, Order = order, OrderItem = item, Ingredient = tea, ReservedQuantity = 16m },
                    new StockMovement { RestaurantId = restaurant.Id, Ingredient = sugar, QuantityChange = 1000m, UnitSnapshot = "g", Reason = "OpeningStock" },
                    new StockMovement { RestaurantId = restaurant.Id, Ingredient = tea, QuantityChange = 1000m, UnitSnapshot = "g", Reason = "OpeningStock" });
                await seed.SaveChangesAsync();
                restaurantId = restaurant.Id; orderId = order.Id; itemId = item.Id; billId = bill.Id;
                actorId = actor.Id; sugarId = sugar.Id; teaId = tea.Id;
            }
            var first = new CancelOrderItemRequestDto { OperationId = Guid.NewGuid().ToString(), Quantity = 1,
                Outcome = "KitchenWaste", Reason = "Regression first portion", RequestedByEmployeeId = actorId };
            Guid firstLogId;
            await using (var db = Context(connection))
            {
                var result = await Service(db).CancelOrderItemAsync(restaurantId, orderId, itemId, first);
                firstLogId = result.CancellationLogId;
                Assert.Equal(3.475m, result.WastedCost);
                Assert.Equal(1, result.RemainingQuantity);
                var replay = await Service(db).CancelOrderItemAsync(restaurantId, orderId, itemId, first);
                Assert.Equal(firstLogId, replay.CancellationLogId);
            }
            if (legacyFirstReference)
            {
                await using var old = Context(connection);
                foreach (var movement in await old.StockMovements.Where(m => m.ReferenceType == "ItemCancellationWaste").ToListAsync())
                    movement.ReferenceId = itemId.ToString();
                await old.SaveChangesAsync();
            }
            await using (var db = Context(connection))
            {
                if (finishWholeOrder)
                {
                    await Service(db).UpdateOrderStatusAsync(restaurantId, orderId, new() {
                        RestaurantId = restaurantId, Status = "Cancelled", ExpectedCurrentStatus = "Accepted",
                        CancellationOutcome = "KitchenWaste", ExceptionReason = "Regression remaining whole order"
                    }, new(actorId, "Regression Admin", true, true));
                    await Assert.ThrowsAsync<ServiceConflictException>(() => Service(db).UpdateOrderStatusAsync(restaurantId, orderId,
                        new() { Status = "Cancelled", CancellationOutcome = "KitchenWaste", ExceptionReason = "Retry" },
                        new(actorId, "Regression Admin", true, true)));
                }
                else
                {
                    var second = new CancelOrderItemRequestDto { OperationId = Guid.NewGuid().ToString(), Quantity = 1,
                        Outcome = "KitchenWaste", Reason = "Regression remaining item", RequestedByEmployeeId = actorId };
                    var result = await Service(db).CancelOrderItemAsync(restaurantId, orderId, itemId, second);
                    var replay = await Service(db).CancelOrderItemAsync(restaurantId, orderId, itemId, second);
                    Assert.Equal(result.CancellationLogId, replay.CancellationLogId);
                }
            }
            await using var verify = Context(connection);
            Assert.Equal("Cancelled", (await verify.Orders.SingleAsync()).Status);
            Assert.Equal(2, (await verify.OrderItems.SingleAsync()).CancelledQuantity);
            Assert.All(await verify.StockReservations.ToListAsync(), r => Assert.Equal("Released", r.Status));
            var logs = await verify.ItemCancellationLogs.ToListAsync();
            Assert.Equal(2, logs.Count);
            Assert.Equal(6.95m, logs.Sum(l => l.WastedCost));
            var waste = await verify.StockMovements.Where(m => m.ReferenceType == "ItemCancellationWaste").ToListAsync();
            Assert.Equal(4, waste.Count);
            Assert.Equal(2, waste.Select(m => m.ReferenceId).Distinct().Count());
            Assert.All(waste, m => Assert.Contains(m.ReferenceId,
                logs.Select(l => legacyFirstReference && l.Id == firstLogId ? itemId.ToString() : l.Id.ToString())));
            Assert.Equal(970m, await verify.StockMovements.Where(m => m.IngredientId == sugarId).SumAsync(m => m.QuantityChange));
            Assert.Equal(984m, await verify.StockMovements.Where(m => m.IngredientId == teaId).SumAsync(m => m.QuantityChange));
            var finalBill = await new BillingService(verify).ViewAsync(await verify.TableBills.SingleAsync(b => b.Id == billId));
            Assert.Equal(0m, finalBill.TotalAmount);
        });
    }
}
