using System.ComponentModel.DataAnnotations;
namespace Tablo.Api.Entities;

public class WorkspaceNotification
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RestaurantId { get; set; }
    [MaxLength(240)] public string EventKey { get; set; } = "";
    [MaxLength(40)] public string Kind { get; set; } = "";
    [MaxLength(64)] public string RequiredMenuId { get; set; } = "";
    public Guid? AudienceEmployeeId { get; set; }
    public bool ManagerOnly { get; set; }
    [MaxLength(300)] public string Title { get; set; } = "";
    public Guid? OrderId { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
public class WorkspaceNotificationRead
{
    public Guid NotificationId { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid RestaurantId { get; set; }
    public DateTime ReadAtUtc { get; set; } = DateTime.UtcNow;
}
public class WorkspaceNotificationPreference
{
    public Guid RestaurantId { get; set; }
    public Guid EmployeeId { get; set; }
    public string[] MutedKinds { get; set; } = [];
    public bool SoundEnabled { get; set; }
    [Range(0,100)] public int Volume { get; set; } = 40;
    [RegularExpression("^(chime|bell|school-bell)$")] public string Sound { get; set; } = "chime";
}
