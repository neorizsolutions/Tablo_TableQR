namespace Tablo.Api.Entities;

public class VisitRewardProgram
{
    public Guid RestaurantId { get; set; }
    public bool Enabled { get; set; }
    public Guid? MenuItemId { get; set; }
    public Guid UpdatedByEmployeeId { get; set; }
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class VerifiedRewardVisit
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RestaurantId { get; set; }
    public Guid CustomerId { get; set; }
    public Guid BillId { get; set; }
    public DateOnly BusinessDate { get; set; }
    public Guid VerifiedByEmployeeId { get; set; }
    public DateTime VerifiedAtUtc { get; set; } = DateTime.UtcNow;
}

public class VisitReward
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RestaurantId { get; set; }
    public Guid CustomerId { get; set; }
    public int Cycle { get; set; }
    public Guid MenuItemId { get; set; }
    public string ItemName { get; set; } = "";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public Guid? RedemptionBillId { get; set; }
    public Guid? RedemptionOrderItemId { get; set; }
    public Guid? RedeemedByEmployeeId { get; set; }
    public DateTime? RedeemedAtUtc { get; set; }
    public decimal? OriginalUnitPrice { get; set; }
    public string? OriginalItemName { get; set; }
    public Guid? OperationId { get; set; }
}
