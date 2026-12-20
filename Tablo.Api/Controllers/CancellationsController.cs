using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Extensions;

namespace Tablo.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Owner")]
[Route("api/restaurants/{restaurantId:guid}/cancellations")]
public class CancellationsController(ApplicationDbContext db) : ControllerBase
{
    public record Preference(bool Enabled);

    [HttpGet("settings")]
    public async Task<IActionResult> Settings(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        return Ok(new Preference(await db.RestaurantSettings.AnyAsync(s =>
            s.RestaurantId == restaurantId && s.CancellationReviewEnabled == true)));
    }

    [HttpPut("settings")]
    public async Task<IActionResult> Configure(Guid restaurantId, Preference request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var settings = await db.RestaurantSettings.FindAsync(restaurantId);
        if (settings == null)
        {
            settings = new RestaurantSettings { RestaurantId = restaurantId };
            db.RestaurantSettings.Add(settings);
        }
        settings.CancellationReviewEnabled = request.Enabled;
        await db.SaveChangesAsync();
        return Ok(request);
    }

    [HttpGet("history"), ResponseCache(NoStore = true)]
    public async Task<IActionResult> History(Guid restaurantId, string month, int page = 1)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        if (page is < 1 or > 100000 || !DateTime.TryParseExact(month + "-01", "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var local) || local.Year is < 2000 or > 9998)
            return BadRequest(new { message = "Select a valid month and page." });
        var start = new DateTimeOffset(local, TimeSpan.FromMinutes(330)).UtcDateTime;
        var end = start.AddMonths(1);
        var logs = db.OrderStatusAuditLogs.AsNoTracking().Where(a => a.RestaurantId == restaurantId &&
            a.ChangedAtUtc >= start && a.ChangedAtUtc < end &&
            (a.NewStatus == "Cancelled" || a.NewStatus == "Rejected" ||
             (a.PreviousStatus == a.NewStatus && a.Reason != null &&
              (a.Reason.StartsWith("Cancellation requested:") || a.Reason.StartsWith("Cancellation declined:")))));
        var items = db.ItemCancellationLogs.AsNoTracking().Where(i => i.RestaurantId == restaurantId &&
            i.TimestampUtc >= start && i.TimestampUtc < end);
        var events = logs.Select(a => new {
            a.Id, a.OrderId, At = a.ChangedAtUtc, Action = a.NewStatus == a.PreviousStatus ?
                (a.Reason!.StartsWith("Cancellation declined:") ? "Declined" : "Requested") : a.NewStatus,
            a.Reason, Actor = a.ChangedByName, Item = (string?)null, Quantity = 0, Cost = (decimal?)null
        }).Concat(items.Select(i => new {
            i.Id, i.OrderId, At = i.TimestampUtc, Action = i.ProductionOutcome,
            Reason = (string?)i.Reason, Actor = i.ApproverNameSnapshot, Item = (string?)i.ItemNameSnapshot,
            Quantity = i.QuantityCancelled, Cost = i.WastedCost
        }));
        var rows = await (from e in events
            join o in db.Orders.Where(o => o.RestaurantId == restaurantId) on e.OrderId equals o.Id
            orderby e.At descending, e.Id
            select new { e.Id, o.OrderNumber, e.At, e.Action, e.Reason, e.Actor, e.Item, e.Quantity, e.Cost })
            .Skip((page-1)*20).Take(20).ToListAsync();
        return Ok(new {
            rows, total = await logs.CountAsync() + await items.CountAsync(),
            cancelled = await logs.CountAsync(a => a.NewStatus == "Cancelled"),
            rejected = await logs.CountAsync(a => a.NewStatus == "Rejected"),
            portions = await items.SumAsync(i => i.QuantityCancelled),
            waste = await items.SumAsync(i => i.WastedCost) ?? 0m
        });
    }
}
