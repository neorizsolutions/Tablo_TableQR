using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Extensions;

namespace Tablo.Api.Controllers;

[NonController, Authorize(Roles = "Admin,Owner")]
[Route("api/restaurants/{restaurantId:guid}/waiter-performance")]
public class WaiterPerformanceController(ApplicationDbContext db) : ControllerBase
{
    public const int MinimumRatings = 3;

    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> Monthly(Guid restaurantId, [FromQuery] string month, [FromQuery] Guid? waiterId = null)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        if (!DateTime.TryParseExact(month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var local) || local.Year is < 2000 or > 9998)
            return BadRequest(new { message = "Choose a month in YYYY-MM format." });

        static DateTime IndianMonthUtc(DateTime date) =>
            new DateTimeOffset(date, TimeSpan.FromMinutes(330)).UtcDateTime;
        var start = IndianMonthUtc(local);
        var end = IndianMonthUtc(local.AddMonths(1));
        var historyStart = IndianMonthUtc(local.AddMonths(-11));
        var ratings = db.WaiterRatings.AsNoTracking().Where(r => r.RestaurantId == restaurantId &&
            r.RatedAtUtc >= start && r.RatedAtUtc < end);
        var active = await db.Employees.AsNoTracking().Where(e => e.RestaurantId == restaurantId &&
            e.IsActive && !e.IsDeleted && e.Role.Name == "Waiter")
            .Select(e => new { e.Id, name = e.FirstName + " " + e.LastName }).ToListAsync();
        var handled = await db.Orders.AsNoTracking().Where(o => o.RestaurantId == restaurantId &&
            o.TrackWaiter == true && o.OrderChannel == "DineIn" && o.Status == "Served" &&
            o.AssignedWaiterId != null && o.DeliveredAtUtc >= start && o.DeliveredAtUtc < end)
            .GroupBy(o => o.AssignedWaiterId!.Value).Select(g => new { Id = g.Key, Count = g.Count() }).ToListAsync();
        var history = await db.WaiterRatings.AsNoTracking().Where(r => r.RestaurantId == restaurantId &&
            r.RatedAtUtc >= historyStart && r.RatedAtUtc < end && (!waiterId.HasValue || r.WaiterId == waiterId))
            .Select(r => new { r.RatedAtUtc, r.Stars }).ToListAsync();
        var trends = Enumerable.Range(-11, 12).Select(offset => {
            var monthLocal = local.AddMonths(offset);
            var date = IndianMonthUtc(monthLocal);
            var next = IndianMonthUtc(monthLocal.AddMonths(1));
            var values = history.Where(r => r.RatedAtUtc >= date && r.RatedAtUtc < next).ToList();
            return new { month = monthLocal.ToString("yyyy-MM", CultureInfo.InvariantCulture), count = values.Count,
                average = values.Count == 0 ? (decimal?)null : (decimal)values.Sum(r => r.Stars) / values.Count };
        });
        var groups = await ratings.GroupBy(r => r.WaiterId).Select(g => new {
            Id = g.Key, Count = g.Count(), Total = g.Sum(r => r.Stars),
            FiveStars = g.Count(r => r.Stars == 5),
            OneStar = g.Count(r => r.Stars == 1), TwoStars = g.Count(r => r.Stars == 2),
            ThreeStars = g.Count(r => r.Stars == 3), FourStars = g.Count(r => r.Stars == 4),
            Name = g.OrderByDescending(r => r.RatedAtUtc).Select(r => r.WaiterName).First()
        }).ToListAsync();
        var ranked = groups.OrderByDescending(g => (decimal)g.Total / g.Count)
            .ThenByDescending(g => g.Count).ThenBy(g => g.Name).ToList();
        var best = ranked.FirstOrDefault(g => g.Count >= MinimumRatings);
        var rows = ranked.Where(g => !waiterId.HasValue || g.Id == waiterId).Select(g => new {
            g.Id, g.Name, g.Count, g.FiveStars, totalStars = g.Total,
            ordersHandled = handled.FirstOrDefault(h => h.Id == g.Id)?.Count ?? 0,
            distribution = new[] { g.OneStar, g.TwoStars, g.ThreeStars, g.FourStars, g.FiveStars },
            rank = g.Count < MinimumRatings ? (int?)null : 1 + ranked.Count(other =>
                other.Count >= MinimumRatings && (long)other.Total * g.Count > (long)g.Total * other.Count),
            average = Math.Round((decimal)g.Total / g.Count, 2, MidpointRounding.AwayFromZero),
            leader = best != null && g.Count >= MinimumRatings && (long)g.Total * best.Count == (long)best.Total * g.Count
        });
        var comments = await ratings.Where(r => r.Comment != null && (!waiterId.HasValue || r.WaiterId == waiterId)).OrderByDescending(r => r.RatedAtUtc)
            .Take(20).Select(r => new { r.OrderId, r.WaiterName, r.Stars, r.Comment, r.RatedAtUtc }).ToListAsync();
        return Ok(new { minimumRatings = MinimumRatings, rows, comments, trends,
            activeWaiters = active.Count, roster = active.Select(e => new { e.Id, e.name,
                ordersHandled = handled.FirstOrDefault(h => h.Id == e.Id)?.Count ?? 0 }),
            ordersHandled = handled.Where(h => !waiterId.HasValue || h.Id == waiterId).Sum(h => h.Count),
            totalRatings = groups.Where(g => !waiterId.HasValue || g.Id == waiterId).Sum(g => g.Count),
            average = groups.Where(g => !waiterId.HasValue || g.Id == waiterId).Sum(g => g.Count) == 0 ? (decimal?)null : (decimal)groups.Where(g => !waiterId.HasValue || g.Id == waiterId).Sum(g => g.Total) / groups.Where(g => !waiterId.HasValue || g.Id == waiterId).Sum(g => g.Count)
        });
    }
}
