using System;

namespace Tablo.Api.Entities
{
    public class PlatformSetting
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public bool MaintenanceMode { get; set; }
        public string MaintenanceMessage { get; set; } = "Tablo is undergoing scheduled maintenance. Please check back shortly.";
        public int DefaultTrialDays { get; set; } = 14;
        public bool AllowSelfSignup { get; set; } = true;
        public bool GlobalEnableMarketplace { get; set; } = true;
        public bool GlobalEnableWhatsapp { get; set; } = true;
        public string UpdatedByEmail { get; set; } = "superadmin@tablo.local";
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
