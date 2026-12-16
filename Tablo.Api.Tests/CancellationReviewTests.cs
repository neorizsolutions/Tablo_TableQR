using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Hubs;
using Tablo.Api.Repositories;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class CancellationReviewTests
{
    private static ApplicationDbContext Database() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static readonly OrderStatusActorContext Waiter = new(Guid.NewGuid(), "Waiter");
    private static readonly OrderStatusActorContext Manager = new(Guid.NewGuid(), "Manager", true, true);

    [Theory]
    [InlineData("Accepted")]
    [InlineData("Preparing")]
    [InlineData("Ready")]
    public async Task PendingKeepsReservationAndAmountUntilApproved(string status)
    {
        await using var db = Database();
        var restaurant = Guid.NewGuid();
        var bill = new TableBill { RestaurantId = restaurant, TableId = Guid.NewGuid() };
        var order = new Order { Id = Guid.NewGuid(), RestaurantId = restaurant, TableId = bill.TableId,
            TableBill = bill, CancellationReview = true, Status = status, TotalAmount = 105, Subtotal = 100, Tax = 5 };
        var stock = new StockReservation { RestaurantId = restaurant, Order = order, ReservedQuantity = 1 };
        db.AddRange(bill, order, stock);
        await db.SaveChangesAsync();
        var service = new OrderService(new OrderRepository(db), Mock.Of<IHubContext<OrderHub>>(), db,
            NullLogger<OrderService>.Instance);
        Task<OrderDto> Change(string action, OrderStatusActorContext by, Guid? requestId = null) =>
            service.UpdateOrderStatusAsync(restaurant, order.Id, new UpdateOrderStatusRequestDto {
                RestaurantId = restaurant, Status = action, ExceptionReason = "Duplicate", CancellationRequestId = requestId, CancellationOutcome = "NotCooked"
            }, by);
        await Change("Cancelled", Waiter);
        var requestId = order.CancellationRequestId;
        Assert.NotNull(requestId);
        Assert.Equal(status, order.Status);
        Assert.Equal("Active", stock.Status);
        Assert.Equal(105m, (await new BillingService(db).ViewAsync(bill)).TotalAmount);
        await Assert.ThrowsAsync<ServiceConflictException>(() => Change("Cancelled", Manager, Guid.NewGuid()));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Change("Cancelled", Waiter, requestId));
        await Assert.ThrowsAsync<ServiceConflictException>(() => Change("Served", Waiter));
        await Change("Cancelled", Manager, requestId);
        Assert.Equal("Cancelled", order.Status);
        Assert.Null(order.CancellationRequestId);
        Assert.Equal("Released", stock.Status);
        Assert.Equal(0m, (await new BillingService(db).ViewAsync(bill)).TotalAmount);
        await Assert.ThrowsAsync<ServiceConflictException>(() => Change("Cancelled", Manager, requestId));
        Assert.Equal(2, await db.OrderStatusAuditLogs.CountAsync());
    }

    [Fact]
    public async Task OnlyMatchingPartyMayRequestBeforePreparationAndManagerCanDecline()
    {
        await using var db = Database();
        var bill = new TableBill { RestaurantId = Guid.NewGuid(), TableId = Guid.NewGuid() };
        var visit = new CustomerVisit { RestaurantId = bill.RestaurantId, TableId = bill.TableId!.Value, BillId = bill.Id };
        var order = new Order { Id = Guid.NewGuid(), TableId = visit.TableId, RestaurantId = visit.RestaurantId,
            TableBillId = bill.Id, Status = "Preparing", UpdatedAt = DateTime.UtcNow, CancellationReview = true };
        db.AddRange(bill, visit, order);
        await db.SaveChangesAsync();
        Task Request() => CancellationReview.RequestByCustomer(db, visit, new(order.Id, order.UpdatedAt, "Mistake"));
        await Assert.ThrowsAsync<ServiceConflictException>(Request);
        order.Status = "Placed";
        visit.DiningGroupId = Guid.NewGuid();
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceConflictException>(Request);
        visit.DiningGroupId = null;
        await db.SaveChangesAsync();
        await Request();
        Assert.True(order.CustomerCancellation);
        Assert.True(CancellationReview.Review(db, order, new() {
            Status = "DeclineCancellation", CancellationRequestId = order.CancellationRequestId, ExceptionReason = "Customer confirmed"
        }, Manager));
        await db.SaveChangesAsync();
        Assert.False(order.CustomerCancellation);
        Assert.Null(order.CancellationRequestId);
        Assert.Equal("Placed", order.Status);
        await Assert.ThrowsAsync<ServiceConflictException>(Request);
    }

    [Fact]
    public void LegacyOrderIsExemptAndNewOrderRequiresReason()
    {
        using var db = Database();
        var order = new Order { Status = "Accepted" };
        var request = new UpdateOrderStatusRequestDto { Status = "Cancelled", ExceptionReason = " " };
        Assert.False(CancellationReview.Review(db, order, request, Waiter));
        order.CancellationReview = true;
        Assert.Throws<ArgumentException>(() => CancellationReview.Review(db, order, request, Waiter));
    }
}
