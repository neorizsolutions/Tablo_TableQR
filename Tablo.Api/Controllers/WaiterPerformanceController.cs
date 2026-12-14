using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Extensions;

namespace Tablo.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Owner")]
[Route("api/restaurants/{restaurantId:guid}/waiter-performance")]
public class WaiterPerformanceController(ApplicationDbContext db) : ControllerBase
{
    public const int MinimumRatings = 3;

    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> Monthly(Guid restaurantId, [FromQuery] string month)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        if (!DateTime.TryParseExact(month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var local) || local.Year is < 2000 or > 9998)
            return BadRequest(new { message = "Choose a month in YYYY-MM format." });

        var start = new DateTimeOffset(local, TimeSpan.FromMinutes(330)).UtcDateTime;
        var end = start.AddMonths(1);
        var ratings = db.WaiterRatings.AsNoTracking().Where(r => r.RestaurantId == restaurantId &&
            r.RatedAtUtc >= start && r.RatedAtUtc < end);
        var groups = await ratings.GroupBy(r => r.WaiterId).Select(g => new {
            Id = g.Key, Count = g.Count(), Total = g.Sum(r => r.Stars),
            FiveStars = g.Count(r => r.Stars == 5),
            Name = g.OrderByDescending(r => r.RatedAtUtc).Select(r => r.WaiterName).First()
        }).ToListAsync();
        var ranked = groups.OrderByDescending(g => (decimal)g.Total / g.Count)
            .ThenByDescending(g => g.Count).ThenBy(g => g.Name).ToList();
        var best = ranked.FirstOrDefault(g => g.Count >= MinimumRatings);
        var rows = ranked.Select(g => new {
            g.Id, g.Name, g.Count, g.FiveStars,
            average = Math.Round((decimal)g.Total / g.Count, 2, MidpointRounding.AwayFromZero),
            leader = best != null && g.Count >= MinimumRatings && (long)g.Total * best.Count == (long)best.Total * g.Count
        });
        var comments = await ratings.Where(r => r.Comment != null).OrderByDescending(r => r.RatedAtUtc)
            .Take(20).Select(r => new { r.OrderId, r.WaiterName, r.Stars, r.Comment, r.RatedAtUtc }).ToListAsync();
        return Ok(new { minimumRatings = MinimumRatings, rows, comments });
    }
}
