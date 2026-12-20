using System.ComponentModel.DataAnnotations;
namespace Tablo.Api.Entities;
public class WebsiteEnquiry
{
 public Guid Id { get; set; } = Guid.NewGuid();
 [MaxLength(120)] public string Name { get; set; } = "";
 [MaxLength(160)] public string Restaurant { get; set; } = "";
 [MaxLength(200)] public string Email { get; set; } = "";
 [MaxLength(25)] public string Phone { get; set; } = "";
 [MaxLength(100)] public string City { get; set; } = "";
 [MaxLength(20)] public string Plan { get; set; } = "";
 [MaxLength(160)] public string PreferredTime { get; set; } = "";
 [MaxLength(2000)] public string Message { get; set; } = "";
 [MaxLength(10)] public string Kind { get; set; } = "demo";
 public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
 public bool Consent { get; set; }
 [MaxLength(20)] public string Status { get; set; } = "New";
 public DateTime? UpdatedAtUtc { get; set; }
 [MaxLength(20)] public string EmailStatus { get; set; } = "Pending";
 [MaxLength(200)] public string NotificationEmail { get; set; } = "";
 public int EmailAttempts { get; set; }
 public DateTime? EmailSentAtUtc { get; set; }
 public DateTime? EmailNextAttemptAtUtc { get; set; }
 public DateTime? EmailLeaseUntilUtc { get; set; }
 [ConcurrencyCheck] public Guid EmailLeaseId { get; set; }
 [MaxLength(200)] public string EmailLastError { get; set; } = "";
 [MaxLength(500)] public string EmailProviderMessageId { get; set; } = "";
}
