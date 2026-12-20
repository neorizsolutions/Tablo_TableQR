using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Extensions;
using Tablo.Api.Hubs;
using Tablo.Api.Services;

namespace Tablo.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Owner,Waiter")]
[Route("api/restaurants/{restaurantId:guid}/waiter-orders")]
public class WaiterOrdersController(ApplicationDbContext db, IHubContext<OrderHub> hub,
    ILogger<WaiterOrdersController> logger) : ControllerBase
{
    public record Preference(bool Enabled);
    public record Handoff(Guid WaiterId, Guid ExpectedWaiterId, DateTime ExpectedAssignedAtUtc);

    private Task<bool> Enabled(Guid id) => db.RestaurantSettings.AnyAsync(s =>
        s.RestaurantId == id && s.WaiterAssignmentsEnabled == true);

    [HttpGet("settings"), Authorize(Roles = "Admin,Owner")]
    public async Task<IActionResult> Settings(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        return Ok(new Preference(await Enabled(restaurantId)));
    }

    [HttpPut("settings"), Authorize(Roles = "Admin,Owner")]
    public async Task<IActionResult> Configure(Guid restaurantId, Preference request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var settings = await db.RestaurantSettings.FindAsync(restaurantId);
        if (settings == null)
        {
            settings = new RestaurantSettings { RestaurantId = restaurantId };
            db.RestaurantSettings.Add(settings);
        }
        settings.WaiterAssignmentsEnabled = request.Enabled;
        await db.SaveChangesAsync();
        await Notify(restaurantId);
        return Ok(request);
    }

    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> Active(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var orders = await db.Orders.AsNoTracking()
            .Where(o => o.RestaurantId == restaurantId && o.TrackWaiter == true &&
                o.OrderChannel == "DineIn" && o.TableId != null &&
                (o.Status == "Placed" || o.Status == "Accepted" || o.Status == "Preparing" || o.Status == "Ready"))
            .OrderBy(o => o.CreatedAt)
            .Select(o => new { o.Id, o.OrderNumber, o.Table!.TableNumber, o.Status, o.GroupLabel, cancellationPending = o.CancellationRequestId != null,
                o.AssignedWaiterId, o.AssignedWaiterName, o.AssignedAtUtc }).ToListAsync();
        var candidates = orders.Count > 0 && (User.IsInRole("Admin") || User.IsInRole("Owner"))
            ? await db.Employees.AsNoTracking().Where(e => e.RestaurantId == restaurantId && e.Role.Name == "Waiter"
                && !e.IsDeleted && e.IsActive).OrderBy(e => e.FirstName)
                .Select(e => new { e.Id, e.AllowedMenuIds, Name = (e.FirstName + " " + e.LastName).Trim() }).ToListAsync()
            : null;
        var waiters = candidates?.Where(e => WaiterAssignment.CanReceive(e.AllowedMenuIds))
            .Select(e => new { e.Id, e.Name });
        return Ok(new { enabled = await Enabled(restaurantId), orders, waiters });
    }

    [HttpPut("{orderId:guid}"), Authorize(Roles = "Admin,Owner")]
    public async Task<IActionResult> Reassign(Guid restaurantId, Guid orderId, Handoff request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var tableId = await db.Orders.Where(o => o.RestaurantId == restaurantId && o.Id == orderId)
            .Select(o => o.TableId).SingleOrDefaultAsync();
        if (tableId == null) return NotFound();
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, restaurantId, tableId.Value);
        await TableOrderTransaction.LockOrderAsync(db, restaurantId, orderId);
        var order = await db.Orders.SingleOrDefaultAsync(o => o.RestaurantId == restaurantId && o.Id == orderId);
        if (order == null) return NotFound();
        if (order.CancellationRequestId != null || order.TableId != tableId || order.Status is not ("Accepted" or "Preparing" or "Ready") ||
            order.AssignedWaiterId != request.ExpectedWaiterId || order.AssignedAtUtc != request.ExpectedAssignedAtUtc ||
            request.WaiterId == order.AssignedWaiterId)
            return Conflict(new { message = "The order or assignment changed. Refresh and try again." });
        try
        {
            await WaiterAssignment.AssignAsync(db, order, request.WaiterId, handoff: true);
            await db.SaveChangesAsync();
            if (tx != null) await tx.CommitAsync();
        }
        catch (ServiceConflictException ex) { return Conflict(new { message = ex.Message }); }
        await Notify(restaurantId);
        return Ok(new { order.Id });
    }

    private async Task Notify(Guid restaurantId)
    {
        try { await hub.Clients.Group($"restaurant_{restaurantId}").SendAsync("WaiterOrdersChanged"); }
        catch (Exception ex) { logger.LogWarning(ex, "Waiter dashboard refresh failed for {RestaurantId}", restaurantId); }
    }
}
