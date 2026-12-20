using System;

namespace Tablo.Api.Entities
{
    public class PlatformOperator
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public string Username { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string DisplayName { get; set; } = string.Empty;
        public string PasswordHash { get; set; } = string.Empty;
        /// <summary>
        /// PlatformOwner | SupportAgent | BillingManager | DevOps
        /// </summary>
        public string OperatorRole { get; set; } = "PlatformOwner";
        public bool IsActive { get; set; } = true;
        public DateTime? LastLoginAtUtc { get; set; }
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
