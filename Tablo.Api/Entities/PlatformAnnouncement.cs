using System.ComponentModel.DataAnnotations;

namespace Tablo.Api.Entities
{
    public class PlatformAnnouncement
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        [MaxLength(160)]
        public string Title { get; set; } = string.Empty;

        [Required]
        [MaxLength(1000)]
        public string Message { get; set; } = string.Empty;

        [MaxLength(30)]
        public string Severity { get; set; } = "Info"; // Info, Warning, Maintenance, Release

        [MaxLength(30)]
        public string TargetPlanCode { get; set; } = "all"; // all, basic, plus, premium

        public bool IsActive { get; set; } = true;

        [MaxLength(200)]
        public string CreatedByEmail { get; set; } = "superadmin@tablo.local";

        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
