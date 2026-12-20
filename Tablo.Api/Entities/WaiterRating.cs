using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Tablo.Api.Entities;

public class WaiterRating
{
    [Key, DatabaseGenerated(DatabaseGeneratedOption.None)]
    public Guid OrderId { get; set; }
    public Guid RestaurantId { get; set; }
    public Guid WaiterId { get; set; }
    [MaxLength(201)] public string WaiterName { get; set; } = "";
    public int Stars { get; set; }
    [MaxLength(500)] public string? Comment { get; set; }
    public DateTime RatedAtUtc { get; set; }
}
