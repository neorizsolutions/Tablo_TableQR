using System.ComponentModel.DataAnnotations;

namespace Tablo.Api.Entities
{
    public class OrderStatusAuditLog
    {
        public Guid Id { get; set; }

        public Guid RestaurantId { get; set; }

        public Guid OrderId { get; set; }
        public Order Order { get; set; } = null!;

        [Required]
        [MaxLength(50)]
        public string PreviousStatus { get; set; } = string.Empty;

        [Required]
        [MaxLength(50)]
        public string NewStatus { get; set; } = string.Empty;

        public Guid? ChangedByEmployeeId { get; set; }

        [MaxLength(200)]
        public string? ChangedByName { get; set; }

        [MaxLength(500)]
        public string? Reason { get; set; }

        public DateTime ChangedAtUtc { get; set; }
    }
}
