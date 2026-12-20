using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Hubs;
namespace Tablo.Api.Services;

public class WorkspaceNotificationWorker(IServiceScopeFactory scopes, IHubContext<OrderHub> hub,
    ILogger<WorkspaceNotificationWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                var pending = await db.WorkspaceNotifications.Where(n => n.PublishedAtUtc == null)
                    .OrderBy(n => n.CreatedAtUtc).Take(200).ToListAsync(stoppingToken);
                foreach (var group in pending.GroupBy(n => n.RestaurantId))
                    await hub.Clients.Group($"workspace_notifications_{group.Key}").SendAsync("NotificationsChanged", cancellationToken: stoppingToken);
                foreach (var item in pending) item.PublishedAtUtc = DateTime.UtcNow;
                if (pending.Count > 0) await db.SaveChangesAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning(ex, "Notification refresh dispatch will retry."); }
        }
    }
}
