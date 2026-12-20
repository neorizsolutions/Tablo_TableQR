using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Hubs;
using Tablo.Api.Interfaces;
using Tablo.Api.Repositories;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class SimpleCancellationTests
{
    private static ApplicationDbContext Database() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static OrderService Service(ApplicationDbContext db)
    {
        var subscriptions = new Mock<ISubscriptionService>();
        subscriptions.Setup(s => s.HasCapabilityAsync(It.IsAny<Guid>(), It.IsAny<string>())).ReturnsAsync(true);
        return new(new OrderRepository(db), Mock.Of<IHubContext<OrderHub>>(), db,
            NullLogger<OrderService>.Instance, subscriptions: subscriptions.Object);
    }
    private static readonly OrderStatusActorContext Manager = new(null, "Owner", true, true);

    [Theory]
    [InlineData("NotCooked", false)]
    [InlineData("KitchenWaste", true)]
    public async Task WholeOrderCancelsRemainingPortionsAndRecordsWasteOnlyOnce(string outcome, bool waste)
    {
        await using var db = Database();
        var restaurant = Guid.NewGuid();
        var ingredient = new Ingredient { RestaurantId = restaurant, CurrentAverageCost = 2m };
        var menu = new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant, Name = "Dish" };
        var bill = new TableBill { RestaurantId = restaurant };
        var order = new Order { RestaurantId = restaurant, TableBill = bill, Status = "Preparing",
            Subtotal = 200m, Tax = 10m, TotalAmount = 210m };
        var item = new OrderItem { Order = order, MenuItem = menu, ItemNameSnapshot = "Dish",
            Quantity = 3, CancelledQuantity = 1, UnitPrice = 100m };
        var reservation = new StockReservation { RestaurantId = restaurant, Order = order,
            OrderItem = item, ReservedQuantity = 20m };
        db.AddRange(ingredient, menu, bill, order, item, reservation,
            new RecipeItem { RestaurantId = restaurant, MenuItem = menu, Ingredient = ingredient,
                UsableQuantity = 10m, YieldPercent = 100m });
        await db.SaveChangesAsync();
        var request = new UpdateOrderStatusRequestDto { Status = "Cancelled", ExceptionReason = "Customer changed plans",
            CancellationOutcome = outcome };
        await Service(db).UpdateOrderStatusAsync(restaurant, order.Id, request, Manager);
        Assert.Equal("Released", reservation.Status);
        Assert.Equal(0m, reservation.ReservedQuantity);
        Assert.True(item.IsCancelled);
        Assert.Equal(3, item.CancelledQuantity);
        Assert.Equal(0m, (await new BillingService(db).ViewAsync(bill)).TotalAmount);
        var log = await db.ItemCancellationLogs.SingleAsync();
        Assert.Equal(2, log.QuantityCancelled);
        Assert.Equal(outcome, log.ProductionOutcome);
        if (waste)
        {
            var movement = await db.StockMovements.SingleAsync();
            Assert.Equal(-20m, movement.QuantityChange);
            Assert.Equal(40m, movement.TotalCost);
            Assert.Equal(40m, log.WastedCost);
        }
        else Assert.Empty(await db.StockMovements.ToListAsync());
        await Assert.ThrowsAsync<ServiceConflictException>(() =>
            Service(db).UpdateOrderStatusAsync(restaurant, order.Id, request, Manager));
        Assert.Single(await db.ItemCancellationLogs.ToListAsync());
        Assert.Equal(waste ? 1 : 0, await db.StockMovements.CountAsync());
    }

    [Theory]
    [InlineData("NotCooked", 0)]
    [InlineData("KitchenWaste", 1)]
    public async Task ItemCancellationUsesSameOutcomesAndReplaysWithoutDuplicatingWaste(string outcome, int movements)
    {
        await using var db = Database();
        var restaurant = Guid.NewGuid();
        var ingredient = new Ingredient { RestaurantId = restaurant, CurrentAverageCost = 2m };
        var menu = new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant, Name = "Dish" };
        var order = new Order { RestaurantId = restaurant, Status = "Placed", Subtotal = 200m, Tax = 10m, TotalAmount = 210m };
        var item = new OrderItem { Order = order, MenuItem = menu, ItemNameSnapshot = "Dish", Quantity = 2, UnitPrice = 100m };
        var reservation = new StockReservation { RestaurantId = restaurant, Order = order, OrderItem = item, ReservedQuantity = 20m };
        db.AddRange(ingredient, menu, order, item, reservation, new RecipeItem {
            RestaurantId = restaurant, MenuItem = menu, Ingredient = ingredient, UsableQuantity = 10m });
        await db.SaveChangesAsync();
        var request = new CancelOrderItemRequestDto { OperationId = Guid.NewGuid().ToString(), Quantity = 1,
            Outcome = outcome, Reason = "Customer changed plans" };
        var response = await Service(db).CancelOrderItemAsync(restaurant, order.Id, item.Id, request);
        Assert.Equal(1, response.RemainingQuantity);
        Assert.Equal(105m, response.NewOrderTotal);
        Assert.Equal(10m, (await db.StockReservations.SingleAsync()).ReservedQuantity);
        Assert.Equal(movements, await db.StockMovements.CountAsync());
        if (movements > 0) Assert.Equal(20m, response.WastedCost);
        var replay = await Service(db).CancelOrderItemAsync(restaurant, order.Id, item.Id, request);
        Assert.Equal(response.CancellationLogId, replay.CancellationLogId);
        Assert.Single(await db.ItemCancellationLogs.ToListAsync());
        Assert.Equal(movements, await db.StockMovements.CountAsync());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Unknown")]
    public async Task WholeOrderRequiresValidOutcomeWithoutStockChanges(string? outcome)
    {
        await using var db = Database();
        var order = new Order { RestaurantId = Guid.NewGuid(), Status = "Placed" };
        db.Orders.Add(order);
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ArgumentException>(() => Service(db).UpdateOrderStatusAsync(order.RestaurantId,
            order.Id, new() { Status = "Cancelled", ExceptionReason = "Duplicate", CancellationOutcome = outcome }, Manager));
        Assert.Equal("Placed", order.Status);
        Assert.Empty(await db.ItemCancellationLogs.ToListAsync());
        Assert.Empty(await db.StockMovements.ToListAsync());
    }

    [Theory]
    [InlineData("settled")]
    [InlineData("payment")]
    [InlineData("split")]
    public async Task ProtectedBillsCannotBeCancelled(string protection)
    {
        await using var db = Database();
        var bill = new TableBill { RestaurantId = Guid.NewGuid() };
        if (protection == "settled") bill.SettledAtUtc = DateTime.UtcNow;
        if (protection == "payment") bill.PaymentRevision = "paid";
        if (protection == "split") bill.SplitAtUtc = DateTime.UtcNow;
        var order = new Order { RestaurantId = bill.RestaurantId, TableBill = bill, Status = "Accepted" };
        db.AddRange(bill, order);
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ArgumentException>(() => Service(db).UpdateOrderStatusAsync(order.RestaurantId,
            order.Id, new() { Status = "Cancelled", ExceptionReason = "Duplicate", CancellationOutcome = "KitchenWaste" }, Manager));
        Assert.Equal("Accepted", order.Status);
        Assert.Empty(await db.StockMovements.ToListAsync());
    }
}
