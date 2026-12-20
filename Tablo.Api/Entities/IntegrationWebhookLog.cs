using System;

namespace Tablo.Api.Entities
{
    public class IntegrationWebhookLog
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public Guid? RestaurantId { get; set; }
        public string RestaurantName { get; set; } = string.Empty;
        /// <summary>
        /// Swiggy | Zomato | WhatsApp | Email | ThermalPOS
        /// </summary>
        public string Provider { get; set; } = "Swiggy";
        public string EventType { get; set; } = string.Empty;
        public string EndpointUrl { get; set; } = string.Empty;
        public int StatusCode { get; set; } = 200;
        /// <summary>
        /// Delivered | Failed | Retrying
        /// </summary>
        public string Status { get; set; } = "Delivered";
        public string? PayloadPreview { get; set; }
        public string? ErrorMessage { get; set; }
        public int AttemptCount { get; set; } = 1;
        public DateTime LastAttemptAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
