using System;

namespace Tablo.Api.Entities
{
    public class PlatformInvoice
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public Guid RestaurantId { get; set; }
        public string RestaurantName { get; set; } = string.Empty;
        public string InvoiceNumber { get; set; } = string.Empty;
        public string PlanCode { get; set; } = "basic";
        public decimal AmountInr { get; set; }
        public decimal GstAmountInr { get; set; }
        public decimal TotalInr { get; set; }
        /// <summary>
        /// Razorpay | Stripe | ManualUTR
        /// </summary>
        public string PaymentMethod { get; set; } = "Razorpay";
        public string? TransactionRef { get; set; }
        /// <summary>
        /// Paid | Pending | Failed | Refunded
        /// </summary>
        public string Status { get; set; } = "Paid";
        public int AttemptCount { get; set; } = 1;
        public DateTime DueDateUtc { get; set; } = DateTime.UtcNow;
        public DateTime? PaidAtUtc { get; set; }
        public string? Notes { get; set; }
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
