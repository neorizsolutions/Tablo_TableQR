using System.ComponentModel.DataAnnotations;

namespace Tablo.Api.DTOs
{
    public class CreateOrderRequestDto
    {
        // Set only by the authenticated staff submission path.
        [System.Text.Json.Serialization.JsonIgnore]
        public Guid? StaffActorId { get; set; }
        public Guid? DiningGroupId { get; set; }
        public string? CustomerSession { get; set; }
        public Guid? OperationId { get; set; }
        [Required]
        public string QRToken { get; set; } = string.Empty;

        [Required]
        [MinLength(1, ErrorMessage = "At least one item is required")]
        public List<OrderItemRequestDto> Items { get; set; } = new List<OrderItemRequestDto>();
    }
}
