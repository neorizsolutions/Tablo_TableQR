using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public record SubmitRestaurantFeedback([Range(1, 5)] int OverallRating,
    [Range(1, 5)] int FoodRating, [Range(1, 5)] int ServiceRating,
    [Range(1, 5)] int AmbianceRating, [MaxLength(500)] string? Comments);

// Feedback belongs to a dining bill, never an individual employee.
public class RestaurantFeedback(ApplicationDbContext db, TimeProvider clock)
{
    private IQueryable<Order> Eligible(CustomerVisit visit) => db.Orders.AsNoTracking().Where(o =>
        visit.BillId != null && o.RestaurantId == visit.RestaurantId && o.TableId == visit.TableId &&
        o.TableBillId == visit.BillId && o.DiningGroupId == visit.DiningGroupId &&
        o.OrderChannel == "DineIn" && o.Status == "Served");

    public async Task<object> Prompt(CustomerVisit visit) => new {
        eligible = await Eligible(visit).AnyAsync(),
        rated = visit.BillId != null && await db.CustomerFeedbacks.AnyAsync(f =>
            f.RestaurantId == visit.RestaurantId && f.BillId == visit.BillId && f.Channel == "QrDineIn")
    };

    public async Task<object> Submit(CustomerVisit visit, SubmitRestaurantFeedback request)
    {
        if (new[] { request.OverallRating, request.FoodRating, request.ServiceRating, request.AmbianceRating }
            .Any(value => value is < 1 or > 5) || request.Comments?.Length > 500 || request.Comments?.Contains('\0') == true)
            throw new ArgumentException("Choose 1 to 5 stars for each rating and use up to 500 characters.");
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, visit.RestaurantId, visit.TableId);
        if (!await Eligible(visit).AnyAsync())
            throw new ServiceConflictException("Restaurant feedback is available after your food has been served.");
        if (await db.CustomerFeedbacks.AnyAsync(f => f.RestaurantId == visit.RestaurantId &&
            f.BillId == visit.BillId && f.Channel == "QrDineIn"))
            throw new ServiceConflictException("Your party has already rated this restaurant visit.");
        var tableNumber = await db.RestaurantTables.Where(t => t.Id == visit.TableId && t.RestaurantId == visit.RestaurantId)
            .Select(t => (int?)t.TableNumber).SingleOrDefaultAsync();
        db.CustomerFeedbacks.Add(new CustomerFeedback {
            RestaurantId = visit.RestaurantId, BillId = visit.BillId, Channel = "QrDineIn", TableNumber = tableNumber,
            OverallRating = request.OverallRating, FoodRating = request.FoodRating,
            ServiceRating = request.ServiceRating, AmbianceRating = request.AmbianceRating,
            Comments = string.IsNullOrWhiteSpace(request.Comments) ? null : request.Comments.Trim(),
            CreatedAtUtc = clock.GetUtcNow().UtcDateTime
        });
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return new { rated = true };
    }
}
