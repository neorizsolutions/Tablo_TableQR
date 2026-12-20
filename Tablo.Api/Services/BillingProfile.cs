using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;
using Tablo.Api.Entities;
using Tablo.Api.DTOs;

namespace Tablo.Api.Services;

public enum FoodChannel { DineIn, Parcel, Storefront }

public sealed record BillingProfile : IValidatableObject
{
    [JsonRequired, Required, RegularExpression("^(Legacy|Exclusive|Inclusive|None)$")]
    public string Mode { get; init; } = "Legacy";

    [JsonRequired, Range(typeof(decimal), "0", "100")]
    public decimal Rate { get; init; } = 5m;

    [JsonRequired, Required, RegularExpression("^[A-Z0-9]{1,12}$")]
    public string BillPrefix { get; init; } = "BILL";

    [MaxLength(120), RegularExpression(@"^[^\p{C}]*$")]
    public string? ReceiptFooter { get; init; }

    [MaxLength(150), RegularExpression(@"^[^\p{C}]*$")]
    public string? LegalName { get; init; }
    [MaxLength(400), RegularExpression(@"^[^\p{C}]*$")]
    public string? RegisteredAddress { get; init; }
    [MaxLength(60), RegularExpression(@"^[^\p{C}]*$")]
    public string? RegisteredState { get; init; }
    [RegularExpression(@"^[0-9]{14}$")]
    public string? FssaiNumber { get; init; }
    [MaxLength(50), RegularExpression(@"^[A-Za-z0-9./-]+$")]
    public string? BusinessRegistration { get; init; }
    [Required, RegularExpression("^(Combined|IntraState|InterState)$")]
    public string TaxDisplay { get; init; } = "Combined";
    public Dictionary<Guid, decimal>? ItemRates { get; init; }
    public string[]? PaymentMethods { get; init; }
    public bool ShowContact { get; init; } = true;

    public void RequirePayment(string method)
    {
        if (PaymentMethods != null && (method is "Cash" or "Card" or "UPI") && !PaymentMethods.Contains(method))
            throw new ServiceConflictException("This payment method is disabled for this bill.");
    }

    public void ApplyTo(BillDto bill, decimal precedingTax = 0)
    {
        bill.TaxInclusive = Mode == "Inclusive";
        bill.ReceiptFooter = ReceiptFooter;
        bill.PaymentMethods = PaymentMethods;
        bill.LegalName = LegalName;
        bill.RegisteredAddress = RegisteredAddress;
        bill.RegisteredState = RegisteredState;
        bill.BusinessRegistration = BusinessRegistration;
        bill.FssaiNumber = FssaiNumber;
        bill.HideContact = !ShowContact;
        if (TaxDisplay == "IntraState")
        {
            // Round cumulative shares so two odd paise cannot both go to CGST.
            static decimal Half(decimal tax) => decimal.Round(tax / 2, 2, MidpointRounding.AwayFromZero);
            bill.Cgst = Half(precedingTax + bill.Tax) - Half(precedingTax);
            bill.Sgst = bill.Tax - bill.Cgst;
        }
        else if (TaxDisplay == "InterState") bill.Igst = bill.Tax;
    }

    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (PaymentMethods != null && (PaymentMethods.Length is < 1 or > 3 ||
            PaymentMethods.Any(m => m is not ("Cash" or "Card" or "UPI")) ||
            PaymentMethods.Distinct().Count() != PaymentMethods.Length))
            yield return new ValidationResult("Select at least one valid payment method.", [nameof(PaymentMethods)]);
        if (ItemRates is { Count: > 0 } && (Mode is "Legacy" or "None" ||
            ItemRates.Values.Any(r => r < 0 || r > 100 || decimal.Round(r, 2) != r)))
            yield return new ValidationResult("Item rates require inclusive or exclusive pricing and valid percentages.", [nameof(ItemRates)]);
        if (Rate != decimal.Round(Rate, 2) || Mode switch
            {
                "Legacy" => Rate != 5m,
                "None" => Rate != 0m,
                _ => Rate <= 0m
            })
            yield return new ValidationResult("Choose a valid GST rate with up to two decimal places.", [nameof(Rate)]);
    }

    public static BillingProfile Read(string? json) => json is null ? new() :
        JsonSerializer.Deserialize<BillingProfile>(json) ?? throw new InvalidOperationException("Invalid billing profile.");

    public string Number(int sequence) => $"{BillPrefix}-{sequence:D4}";

    public decimal RateFor(Guid menuItemId) => ItemRates?.GetValueOrDefault(menuItemId, Rate) ?? Rate;

    public (decimal Net, decimal Tax) CalculateLines(IEnumerable<OrderItem> lines, FoodChannel channel)
    {
        decimal net = 0, tax = 0;
        foreach (var group in lines.Where(i => !i.IsCancelled && i.Quantity > i.CancelledQuantity)
                     .GroupBy(i => RateFor(i.MenuItemId)))
        {
            var amount = group.Sum(i => (i.Quantity - i.CancelledQuantity) * i.UnitPrice);
            var quote = (this with { Rate = group.Key }).Calculate(amount, channel);
            net += quote.Net;
            tax += quote.Tax;
        }
        return (net, tax);
    }

    // Menu prices remain unchanged. Stored subtotals always exclude tax, including for inclusive menus.
    public (decimal Net, decimal Tax) Calculate(decimal menuAmount, FoodChannel channel)
    {
        if (Mode == "None") return (menuAmount, 0m);
        bool inclusive = Mode == "Inclusive";
        var tax = menuAmount * Rate / (inclusive ? 100m + Rate : 100m);
        var digits = Mode == "Legacy" && channel == FoodChannel.DineIn ? 0 : 2;
        var rounding = Mode == "Legacy" && channel == FoodChannel.Storefront
            ? MidpointRounding.ToEven : MidpointRounding.AwayFromZero;
        tax = decimal.Round(tax, digits, rounding);
        return (inclusive ? menuAmount - tax : menuAmount, tax);
    }
}
