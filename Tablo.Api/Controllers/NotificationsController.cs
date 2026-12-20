using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Extensions;
using Tablo.Api.Interfaces;
using Tablo.Api.Services;
namespace Tablo.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Owner,Waiter,Kitchen,Cashier")]
[Route("api/restaurants/{restaurantId:guid}/notifications")]
public class NotificationsController(ApplicationDbContext db, ISubscriptionService subscriptions) : ControllerBase
{
    private async Task<IQueryable<WorkspaceNotification>?> Visible(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return null;
        var employee = await db.Employees.AsNoTracking().Include(e => e.Role).SingleOrDefaultAsync(e =>
            e.Id == User.GetUserId() && e.RestaurantId == restaurantId && e.IsActive && !e.IsDeleted);
        if (employee == null || !User.IsInRole(employee.Role.Name)) return null;
        var menus = new List<string>();
        foreach (var (id, menu) in NavigationAccess.Menus)
        {
            if (!NavigationAccess.Allows(employee, [id])) continue;
            var entitled = menu.Capabilities.Length == 0;
            foreach (var cap in menu.Capabilities)
                if (await subscriptions.HasCapabilityAsync(restaurantId, cap)) { entitled = true; break; }
            if (entitled) menus.Add(id);
        }
        var muted = await db.WorkspaceNotificationPreferences.Where(p => p.RestaurantId == restaurantId && p.EmployeeId == employee.Id)
            .Select(p => p.MutedKinds).SingleOrDefaultAsync() ?? [];
        var manager = employee.Role.Name is "Admin" or "Owner";
        return db.WorkspaceNotifications.AsNoTracking().Where(n => n.RestaurantId == restaurantId && !muted.Contains(n.Kind) &&
            (menus.Contains(n.RequiredMenuId) || (n.RequiredMenuId == "orders-servicedesk" &&
                (menus.Contains("kitchen-queue") || menus.Contains("cashier-billing")))) && (!n.ManagerOnly || manager) &&
            (n.AudienceEmployeeId == null || n.AudienceEmployeeId == employee.Id));
    }

    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> List(Guid restaurantId, [FromQuery] int page = 1)
    {
        var visible = await Visible(restaurantId);
        if (visible == null) return Forbid();
        if (page < 1 || page > 10000) return BadRequest();
        var user = User.GetUserId();
        var reads = db.WorkspaceNotificationReads.Where(r => r.RestaurantId == restaurantId && r.EmployeeId == user);
        var total = await visible.CountAsync();
        var unread = await visible.CountAsync(n => !reads.Any(r => r.NotificationId == n.Id));
        var items = await visible.OrderByDescending(n => n.CreatedAtUtc).ThenByDescending(n => n.Id)
            .Skip((page - 1) * 50).Take(50).Select(n => new { n.Id, n.Kind, n.Title, n.OrderId, n.CreatedAtUtc, n.RequiredMenuId,
                read = reads.Any(r => r.NotificationId == n.Id) }).ToListAsync();
        return Ok(new { items, total, unread, page, pageSize = 50 });
    }

    [HttpPut("{id:guid}/read")]
    public async Task<IActionResult> Read(Guid restaurantId, Guid id)
    {
        var visible = await Visible(restaurantId);
        if (visible == null) return Forbid();
        if (!await visible.AnyAsync(n => n.Id == id)) return NotFound();
        await Mark(restaurantId, visible.Where(n => n.Id == id));
        return NoContent();
    }
    [HttpPut("read-all")]
    public async Task<IActionResult> ReadAll(Guid restaurantId)
    {
        var visible = await Visible(restaurantId);
        if (visible == null) return Forbid();
        await Mark(restaurantId, visible);
        return NoContent();
    }
    private async Task Mark(Guid restaurantId, IQueryable<WorkspaceNotification> query)
    {
        var user = User.GetUserId();
        // PostgreSQL conflict handling makes simultaneous cross-device reads idempotent.
        var ids = await query.Select(n => n.Id).ToArrayAsync();
        if (ids.Length == 0) return;
        if (db.Database.IsNpgsql())
            await db.Database.ExecuteSqlInterpolatedAsync($"""INSERT INTO "WorkspaceNotificationReads" ("NotificationId", "EmployeeId", "RestaurantId", "ReadAtUtc") SELECT unnest({ids}), {user}, {restaurantId}, {DateTime.UtcNow} ON CONFLICT DO NOTHING""");
        else
        {
            var read = await db.WorkspaceNotificationReads.Where(r => r.EmployeeId == user && r.RestaurantId == restaurantId)
                .Select(r => r.NotificationId).ToListAsync();
            foreach (var id in ids.Except(read)) db.WorkspaceNotificationReads.Add(new() { NotificationId = id, EmployeeId = user, RestaurantId = restaurantId });
            await db.SaveChangesAsync();
        }
    }
    [HttpGet("preferences")]
    public async Task<IActionResult> Preferences(Guid restaurantId)
    {
        if (await Visible(restaurantId) == null) return Forbid();
        return Ok(await db.WorkspaceNotificationPreferences.AsNoTracking().SingleOrDefaultAsync(p =>
            p.RestaurantId == restaurantId && p.EmployeeId == User.GetUserId()) ?? new WorkspaceNotificationPreference());
    }
    [HttpPut("preferences")]
    public async Task<IActionResult> SavePreferences(Guid restaurantId, WorkspaceNotificationPreference request)
    {
        if (await Visible(restaurantId) == null) return Forbid();
        string[] kinds = ["order", "assignment", "ready", "cancellation", "stock", "feedback", "system"];
        if (request.MutedKinds == null || request.MutedKinds.Any(k => !kinds.Contains(k))) return BadRequest(new { message = "Unknown notification type." });
        var user = User.GetUserId();
        var pref = await db.WorkspaceNotificationPreferences.FindAsync(restaurantId, user);
        if (pref == null) { pref = new() { RestaurantId = restaurantId, EmployeeId = user }; db.WorkspaceNotificationPreferences.Add(pref); }
        pref.MutedKinds = request.MutedKinds.Distinct().ToArray();
        pref.Sound = request.Sound; pref.Volume = request.Volume; pref.SoundEnabled = request.SoundEnabled;
        await db.SaveChangesAsync();
        return Ok(pref);
    }
}
