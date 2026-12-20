using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public static class WaiterAssignment
{
    public static bool CanReceive(string[]? menus) =>
        menus == null || menus.Contains("orders-servicedesk", StringComparer.Ordinal);

    public static async Task AssignAsync(ApplicationDbContext db, Order order, Guid? employeeId, bool handoff = false)
    {
        if (order.TrackWaiter != true || order.OrderChannel != "DineIn" || !order.TableId.HasValue)
            throw new ServiceConflictException("This order does not support waiter assignment.");
        if (!handoff && order.AssignedWaiterId != null)
            throw new ServiceConflictException("This order already has a waiter.");
        var employee = await db.Employees.AsNoTracking()
            .Where(e => e.RestaurantId == order.RestaurantId && e.Id == employeeId && e.IsActive && !e.IsDeleted &&
                (!handoff || e.Role.Name == "Waiter"))
            .Select(e => new { e.FirstName, e.LastName, e.AllowedMenuIds }).SingleOrDefaultAsync();
        if (employee == null || (handoff && !CanReceive(employee.AllowedMenuIds)))
            throw new ServiceConflictException("Choose an active waiter at this restaurant.");
        order.AssignedWaiterId = employeeId;
        order.AssignedWaiterName = $"{employee.FirstName} {employee.LastName}".Trim();
        order.AssignedAtUtc = DateTime.UtcNow;
    }
}
