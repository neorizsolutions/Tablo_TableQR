using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
namespace Tablo.Api.Services;

// Captured in the same SaveChanges transaction as the domain change. No external side effects.
public static class WorkspaceNotificationCapture
{
    public static void Capture(ApplicationDbContext db)
    {
        db.ChangeTracker.DetectChanges();
        void Add(Guid restaurant, string key, string kind, string menu, string title,
            Guid? order = null, Guid? audience = null, bool manager = false)
        {
            if (db.WorkspaceNotifications.Local.Any(n => n.RestaurantId == restaurant && n.EventKey == key)) return;
            db.WorkspaceNotifications.Add(new WorkspaceNotification { RestaurantId = restaurant,
                EventKey = key, Kind = kind, RequiredMenuId = menu, Title = title,
                OrderId = order, AudienceEmployeeId = audience, ManagerOnly = manager });
        }
        foreach (var e in db.ChangeTracker.Entries<Order>().ToArray())
        {
            var o = e.Entity;
            if (e.State == EntityState.Added)
                Add(o.RestaurantId, $"order:{o.Id}:created", "order", "orders-servicedesk",
                    $"New {(o.OrderSource == "WebQr" ? "QR" : o.OrderSource == "Counter" ? "staff" : o.OrderSource ?? "incoming")} order #{o.OrderNumber}", o.Id);
            if (e.State == EntityState.Added && o.AssignedWaiterId.HasValue)
                Add(o.RestaurantId, $"order:{o.Id}:assigned:{o.AssignedWaiterId}:{o.AssignedAtUtc:O}",
                    "assignment", "orders-servicedesk", $"Order #{o.OrderNumber} assigned to you", o.Id, o.AssignedWaiterId);
            if (e.State != EntityState.Modified) continue;
            if (e.Property(x => x.AssignedWaiterId).IsModified && e.Property(x => x.AssignedWaiterId).OriginalValue != o.AssignedWaiterId && o.AssignedWaiterId.HasValue)
                Add(o.RestaurantId, $"order:{o.Id}:assigned:{o.AssignedWaiterId}:{o.AssignedAtUtc:O}",
                    "assignment", "orders-servicedesk", $"Order #{o.OrderNumber} assigned to you", o.Id, o.AssignedWaiterId);
            if (e.Property(x => x.Status).IsModified && e.Property(x => x.Status).OriginalValue != o.Status && o.Status == "Ready")
                Add(o.RestaurantId, $"order:{o.Id}:ready:{o.UpdatedAt:O}", "ready", "orders-servicedesk",
                    $"Order #{o.OrderNumber} is ready · awaiting service", o.Id, o.AssignedWaiterId);
            var request = e.Property(x => x.CancellationRequestId);
            if (request.IsModified && request.OriginalValue != o.CancellationRequestId && o.CancellationRequestId.HasValue)
                Add(o.RestaurantId, $"cancel:{o.CancellationRequestId}:requested", "cancellation", "orders-servicedesk",
                    $"Cancellation approval requested for order #{o.OrderNumber}", o.Id, manager: true);
            if (request.IsModified && request.OriginalValue.HasValue && !o.CancellationRequestId.HasValue)
                Add(o.RestaurantId, $"cancel:{request.OriginalValue}:decision", "cancellation", "orders-servicedesk",
                    $"Cancellation {(o.Status == "Cancelled" ? "approved" : "declined")} for order #{o.OrderNumber}", o.Id, manager: true);
        }
        foreach (var e in db.ChangeTracker.Entries<WaiterRating>().Where(e => e.State == EntityState.Added).ToArray())
            Add(e.Entity.RestaurantId, $"rating:{e.Entity.OrderId}", "feedback", "staff-management", "New waiter service rating", e.Entity.OrderId, manager: true);
        foreach (var e in db.ChangeTracker.Entries<CustomerFeedback>().Where(e => e.State == EntityState.Added).ToArray())
            Add(e.Entity.RestaurantId, $"feedback:{e.Entity.Id}", "feedback", "crm-loyalty", "New guest feedback", manager: true);
        foreach (var e in db.ChangeTracker.Entries<Subscription>().Where(e => e.State == EntityState.Modified).ToArray())
            if ((e.Property(x => x.Status).IsModified && e.Property(x => x.Status).OriginalValue != e.Entity.Status) ||
                (e.Property(x => x.PlanId).IsModified && e.Property(x => x.PlanId).OriginalValue != e.Entity.PlanId))
                Add(e.Entity.RestaurantId, $"subscription:{e.Entity.Id}:{e.Entity.UpdatedAtUtc:O}:{e.Entity.Status}:{e.Entity.PlanId}",
                    "system", "overview", "Your subscription has changed", manager: true);
        var changes = db.ChangeTracker.Entries<StockMovement>().Where(e => e.State == EntityState.Added)
            .Select(e => e.Entity).ToArray();
        foreach (var group in changes.GroupBy(m => new { m.RestaurantId, m.IngredientId }))
        {
            var ingredient = db.Ingredients.Local.FirstOrDefault(i => i.Id == group.Key.IngredientId && i.RestaurantId == group.Key.RestaurantId)
                ?? db.Ingredients.AsNoTracking().FirstOrDefault(i => i.Id == group.Key.IngredientId && i.RestaurantId == group.Key.RestaurantId);
            if (ingredient?.LowStockThreshold is not decimal threshold) continue;
            var before = db.StockMovements.Where(m => m.RestaurantId == group.Key.RestaurantId && m.IngredientId == group.Key.IngredientId)
                .Sum(m => (decimal?)m.QuantityChange) ?? 0;
            if (before > threshold && before + group.Sum(m => m.QuantityChange) <= threshold)
                Add(group.Key.RestaurantId, $"stock:{group.First().Id}", "stock", "inventory-stock", $"Low stock: {ingredient.Name}", manager: true);
        }
    }
}
