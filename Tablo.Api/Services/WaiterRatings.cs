using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public record SubmitWaiterRating(Guid OrderId, DateTime AssignedAtUtc,
    [Range(1, 5)] int Stars, [MaxLength(500)] string? Comment);

public class WaiterRatings(ApplicationDbContext db, TimeProvider clock)
{
    private IQueryable<Order> Eligible(CustomerVisit visit)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var cutoff = now.AddHours(-24);
        return db.Orders.AsNoTracking().Where(o =>
            visit.BillId != null && o.TableBillId == visit.BillId && o.RestaurantId == visit.RestaurantId &&
            o.TableId == visit.TableId && o.DiningGroupId == visit.DiningGroupId &&
            o.TrackWaiter == true && o.OrderChannel == "DineIn" && o.Status == "Served" &&
            o.AssignedWaiterId != null && o.AssignedWaiterName != null && o.AssignedAtUtc != null &&
            o.DeliveredAtUtc > cutoff && o.DeliveredAtUtc <= now &&
            db.Employees.Any(e => e.RestaurantId == o.RestaurantId && e.Id == o.AssignedWaiterId && e.Role.Name == "Waiter"));
    }

    public async Task<object> Prompts(CustomerVisit visit)
    {
        if (!visit.BillId.HasValue) return Array.Empty<object>();
        return await Eligible(visit).OrderByDescending(o => o.DeliveredAtUtc)
            .Select(o => new { orderId = o.Id, o.OrderNumber, waiterName = o.AssignedWaiterName,
                o.AssignedAtUtc, rated = db.WaiterRatings.Any(r => r.RestaurantId == o.RestaurantId && r.OrderId == o.Id) })
            .ToListAsync();
    }

    public async Task<object> Submit(CustomerVisit visit, SubmitWaiterRating request)
    {
        if (request.AssignedAtUtc.Kind != DateTimeKind.Utc) throw new ArgumentException("Refresh this order before rating.");
        if (request.Stars is < 1 or > 5 || request.Comment?.Length > 500 || request.Comment?.Contains('\0') == true)
            throw new ArgumentException("Choose 1 to 5 stars and use up to 500 characters.");
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, visit.RestaurantId, visit.TableId);
        await TableOrderTransaction.LockOrderAsync(db, visit.RestaurantId, request.OrderId);
        var order = await Eligible(visit).SingleOrDefaultAsync(o => o.Id == request.OrderId &&
            o.AssignedAtUtc == request.AssignedAtUtc);
        if (order == null) throw new ServiceConflictException("This order is no longer available for feedback.");
        if (await db.WaiterRatings.AnyAsync(r => r.OrderId == order.Id))
            throw new ServiceConflictException("Your party already rated this order.");
        db.WaiterRatings.Add(new WaiterRating {
            OrderId = order.Id, RestaurantId = visit.RestaurantId,
            WaiterId = order.AssignedWaiterId!.Value, WaiterName = order.AssignedWaiterName!,
            Stars = request.Stars, Comment = string.IsNullOrWhiteSpace(request.Comment) ? null : request.Comment.Trim(),
            RatedAtUtc = clock.GetUtcNow().UtcDateTime
        });
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return new { rated = true };
    }
}
