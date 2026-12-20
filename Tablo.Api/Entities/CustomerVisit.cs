namespace Tablo.Api.Entities;

public class CustomerVisit
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RestaurantId { get; set; }
    public Guid TableId { get; set; }
    public Guid? DiningGroupId { get; set; }
    public Guid? BillId { get; set; }
    public int GuestCount { get; set; }
    public string JoinCodeHash { get; set; } = "";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? BillRequestedAtUtc { get; set; }
    public DateTime? AcceptedAtUtc { get; set; }
    public DateTime? ClosedAtUtc { get; set; }
}

public class CustomerVisitSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RestaurantId { get; set; }
    public Guid VisitId { get; set; }
    public string TokenHash { get; set; } = "";
    public DateTime ExpiresAtUtc { get; set; }
}
