using System;
using System.ComponentModel.DataAnnotations;

namespace Tablo.Api.DTOs
{
    public class UpdateOrderStatusRequestDto
    {
        [Required]
        public Guid RestaurantId { get; set; }

        [Required]
        public string Status { get; set; } = string.Empty;

        public Guid? CancellationRequestId { get; set; }
        public string? ExceptionReason { get; set; }
        public string? CancellationOutcome { get; set; }

        public string? ExpectedCurrentStatus { get; set; }

        public DateTime? ExpectedUpdatedAtUtc { get; set; }
    }

    public record OrderStatusActorContext(
        Guid? EmployeeId,
        string? ActorLabel,
        bool CanAcceptPlacedOrder = true,
        bool CanApproveCancellation = false);
}
