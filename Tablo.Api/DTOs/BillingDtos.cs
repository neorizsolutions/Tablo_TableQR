using System.ComponentModel.DataAnnotations;

namespace Tablo.Api.DTOs;

public class StaffOrderRequestDto
{
    public Guid? DiningGroupId { get; set; }
    public Guid OperationId { get; set; }
    public Guid TableId { get; set; }
    [Required, MinLength(1), MaxLength(200)]
    public List<OrderItemRequestDto> Items { get; set; } = new();
}

public class SettleBillRequestDto
{
    public Guid OperationId { get; set; }
    [Required, StringLength(64, MinimumLength = 64)]
    public string ExpectedRevision { get; set; } = string.Empty;
    [Range(typeof(decimal), "0", "9999999999999999.99")]
    public decimal ExpectedTotal { get; set; }
    [Required, RegularExpression("^(Cash|UPI|Card)$")]
    public string PaymentMethod { get; set; } = string.Empty;
}

public class BillDto
{
    public Guid? DiningGroupId { get; set; }
    public string? GroupLabel { get; set; }
    public Guid? ParentBillId { get; set; }
    public string? ShareDescription { get; set; }
    public decimal PaidAmount { get; set; }
    public decimal RemainingAmount { get; set; }
    public List<BillPaymentDto> Payments { get; set; } = new();
    public string? BillNumber { get; set; }
    public string? RestaurantName { get; set; }
    public string? RestaurantAddress { get; set; }
    public string? RestaurantContactPhone { get; set; }
    public string? RestaurantContactEmail { get; set; }
    public string? LegalName { get; set; }
    public string? RegisteredAddress { get; set; }
    public string? RegisteredState { get; set; }
    public string? BusinessRegistration { get; set; }
    public string? FssaiNumber { get; set; }
    public bool HideContact { get; set; }
    public decimal? Cgst { get; set; }
    public decimal? Sgst { get; set; }
    public decimal? Igst { get; set; }
    public string[]? PaymentMethods { get; set; }
    public string? ReceiptFooter { get; set; }
    public bool TaxInclusive { get; set; }
    public string? RestaurantGstin { get; set; }
    public Guid? SettledByEmployeeId { get; set; }
    public string? SettledByEmployeeName { get; set; }
    public Guid Id { get; set; }
    public int TableNumber { get; set; }
    public string Status { get; set; } = "Open";
    public string Revision { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? SettledAtUtc { get; set; }
    public string? PaymentMethod { get; set; }
    public decimal Subtotal { get; set; }
    public decimal PackagingCharge { get; set; }
    public decimal? LeftoverPackingCharge { get; set; }
    public string? VehiclePlate { get; set; }
    public string? ParkingBay { get; set; }
    public string? PackagingChargeModeSnapshot { get; set; }
    public decimal PackagingRateSnapshot { get; set; }
    public string? PackagingWaiverReason { get; set; }
    public string? PackagingWaivedBy { get; set; }
    public bool IsPackagingWaived { get; set; }
    public string OrderChannel { get; set; } = "DineIn";
    public int? DailyTokenNumber { get; set; }
    public string? BusinessDate { get; set; }
    public decimal Tax { get; set; }
    public decimal Discount { get; set; }
    public decimal RoundOff { get; set; }
    public decimal TotalAmount { get; set; }
    public bool CanSettle { get; set; }
    public List<BillOrderDto> Orders { get; set; } = new();
}

public record BillPaymentDto(
    Guid Id,
    string Method,
    decimal Amount,
    DateTime CollectedAtUtc,
    Guid ActorEmployeeId,
    string? ReceiptNumber = null,
    string? ActorEmployeeName = null);

public class BillOrderDto
{
    public Guid Id { get; set; }
    public int OrderNumber { get; set; }
    public string Status { get; set; } = string.Empty;
    public decimal TotalAmount { get; set; }
    public List<OrderItemDto> Items { get; set; } = new();
}

public class TableBillReviewDto
{
    public Guid TableId { get; set; }
    public int TableNumber { get; set; }
    public List<BillDto> OpenBills { get; set; } = new();
    public BillDto? OpenBill { get; set; }
    public int UnbilledActiveOrderCount { get; set; }
    public List<BillDto> RecentSettlements { get; set; } = new();
}

public record BillReadyGroupDto(Guid? DiningGroupId, string? GroupLabel);
public record BillReadyDetailDto(
    Guid? DiningGroupId,
    string? GroupLabel,
    string BillNumber,
    decimal TotalAmount,
    decimal RemainingAmount,
    int OrderCount,
    int ItemCount,
    bool IsGroupBill);
public record ServiceTableDto(Guid Id, int TableNumber, bool IsActive, string Status,
    int ActiveOrdersCount, IReadOnlyList<BillReadyGroupDto> BillReadyGroups,
    IReadOnlyList<BillReadyDetailDto>? BillReadyDetails = null);

public record RecentSettledBillDto(
    Guid BillId,
    string BillNumber,
    Guid? TableId,
    int TableNumber,
    string? GroupLabel,
    decimal TotalAmount,
    string PaymentMethod,
    DateTime SettledAtUtc);
