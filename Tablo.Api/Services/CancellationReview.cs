using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public record CustomerCancellationRequest(Guid OrderId, DateTime ExpectedUpdatedAtUtc, string Reason);

public static class CancellationReview
{
    public static string Reason(string? text)
    {
        var value = text?.Trim();
        if (string.IsNullOrEmpty(value) || value.Length > 400 || value.Any(char.IsControl) ||
            value.Equals("Other", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Give a specific reason in 1 to 400 characters.");
        return value;
    }

    public static void RequireAvailable(Order order)
    {
        if (order.CancellationReview == true && order.Status is ("Cancelled" or "Rejected"))
            throw new ServiceConflictException("This order is closed.");
        if (order.CancellationRequestId != null)
            throw new ServiceConflictException("A cancellation is awaiting manager review.");
    }

    private static void Record(ApplicationDbContext db, Order order, OrderStatusActorContext? actor, string action, string reason)
    {
        order.UpdatedAt = DateTime.UtcNow;
        db.OrderStatusAuditLogs.Add(new OrderStatusAuditLog {
            Id = Guid.NewGuid(), RestaurantId = order.RestaurantId, OrderId = order.Id,
            PreviousStatus = order.Status, NewStatus = order.Status, ChangedAtUtc = order.UpdatedAt,
            ChangedByEmployeeId = actor?.EmployeeId, ChangedByName = actor?.ActorLabel ?? "Customer",
            Reason = action + ": " + reason
        });
    }

    private static void Request(ApplicationDbContext db, Order order, OrderStatusActorContext? actor, string reason)
    {
        RequireAvailable(order);
        order.CancellationRequestId = Guid.NewGuid();
        order.CancellationReason = Reason(reason);
        if (actor == null) order.CustomerCancellation = true;
        Record(db, order, actor, "Cancellation requested", order.CancellationReason);
    }

    public static async Task RequestByCustomer(ApplicationDbContext db, CustomerVisit visit, CustomerCancellationRequest request)
    {
        if (visit.BillId == null || visit.ClosedAtUtc != null || visit.BillRequestedAtUtc != null)
            throw new ServiceConflictException("This visit is closed for changes.");
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, visit.RestaurantId, visit.TableId);
        await TableOrderTransaction.LockOrderAsync(db, visit.RestaurantId, request.OrderId);
        await db.Entry(visit).ReloadAsync();
        var order = await db.Orders.SingleOrDefaultAsync(o => o.Id == request.OrderId &&
            o.RestaurantId == visit.RestaurantId && o.TableId == visit.TableId &&
            o.DiningGroupId == visit.DiningGroupId && o.TableBillId == visit.BillId);
        if (visit.ClosedAtUtc != null || visit.BillRequestedAtUtc != null || order == null ||
            order.CancellationReview != true || order.OrderChannel != "DineIn" ||
            order.Status is not ("Placed" or "Accepted") || order.CustomerCancellation != null ||
            order.UpdatedAt != request.ExpectedUpdatedAtUtc ||
            !await db.TableBills.AnyAsync(b => b.Id == visit.BillId && b.RestaurantId == visit.RestaurantId &&
                b.SettledAtUtc == null && b.PaymentRevision == null && b.SplitAtUtc == null) ||
            await db.OrderStatusAuditLogs.AnyAsync(a => a.RestaurantId == visit.RestaurantId &&
                a.OrderId == request.OrderId && (a.NewStatus == "Preparing" || a.NewStatus == "Ready")))
            throw new ServiceConflictException("This order has changed or preparation has started. Please contact staff.");
        Request(db, order, null, request.Reason);
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
    }

    // True means a review event was recorded without changing the food status.
    public static bool Review(ApplicationDbContext db, Order order, UpdateOrderStatusRequestDto request, OrderStatusActorContext? actor)
    {
        var deciding = order.CancellationRequestId != null;
        if (request.CancellationRequestId != order.CancellationRequestId ||
            (!deciding && request.Status == "DeclineCancellation"))
            throw new ServiceConflictException("The cancellation request changed. Refresh this order.");
        if (order.CancellationReview != true) return false;
        if (order.Status is "Cancelled" or "Rejected")
            throw new ServiceConflictException("This order is closed.");
        if (deciding)
        {
            if (request.Status is not ("Cancelled" or "DeclineCancellation")) RequireAvailable(order);
            if (actor?.CanApproveCancellation != true) throw new UnauthorizedAccessException();
            var decline = request.Status == "DeclineCancellation";
            request.ExceptionReason = Reason(decline ? request.ExceptionReason : order.CancellationReason);
            order.CancellationRequestId = null;
            order.CancellationReason = null;
            if (decline)
            {
                if (order.CustomerCancellation == true) order.CustomerCancellation = false;
                Record(db, order, actor, "Cancellation declined", request.ExceptionReason);
                return true;
            }
            return false;
        }
        if (request.Status is not ("Cancelled" or "Rejected")) return false;
        if (order.Status == "Served")
            throw new ServiceConflictException("This order can no longer be cancelled.");
        request.ExceptionReason = Reason(request.ExceptionReason);
        if (request.Status == "Cancelled" && order.Status is ("Accepted" or "Preparing" or "Ready") &&
            actor?.CanApproveCancellation != true)
        {
            if (actor?.EmployeeId == null) throw new UnauthorizedAccessException();
            Request(db, order, actor, request.ExceptionReason);
            return true;
        }
        return false;
    }
}
