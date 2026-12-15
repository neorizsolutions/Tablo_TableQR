using System.ComponentModel.DataAnnotations;

namespace Tablo.Api.Entities
{
    public class Restaurant
    {
        public Guid Id { get; set; }
        
        [Required]
        [MaxLength(255)]
        public string Name { get; set; } = string.Empty;
        
        [MaxLength(1000)]
        public string? Description { get; set; }
        
        [MaxLength(500)]
        public string? Address { get; set; }
        
        [Required]
        [MaxLength(255)]
        [EmailAddress]
        public string ContactEmail { get; set; } = string.Empty;
        
        [MaxLength(50)]
        public string? ContactPhone { get; set; }

        [MaxLength(20)]
        public string? Gstin { get; set; }
        
        // Only newly provisioned tenants opt in. Null means pre-onboarding.
        [ConcurrencyCheck]
        public bool? OnboardingPending { get; set; }

        [MaxLength(100)] public string? City { get; set; }
        [MaxLength(100)] public string? State { get; set; }
        [MaxLength(6)] public string? PinCode { get; set; }
        [MaxLength(2048)] public string? GoogleReviewUrl { get; set; }
        [MaxLength(1000)]
        public string? LogoUrl { get; set; }

        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }

        // Navigation Properties
        public ICollection<RestaurantTable> Tables { get; set; } = new List<RestaurantTable>();
        public ICollection<Category> Categories { get; set; } = new List<Category>();
        public ICollection<MenuItem> MenuItems { get; set; } = new List<MenuItem>();
        public ICollection<Order> Orders { get; set; } = new List<Order>();
        public ICollection<Employee> Employees { get; set; } = new List<Employee>();
        public ICollection<ServiceRequest> ServiceRequests { get; set; } = new List<ServiceRequest>();
        public RestaurantSettings? Settings { get; set; }
        public Subscription? Subscription { get; set; }
        public ICollection<SubscriptionAuditLog> SubscriptionAuditLogs { get; set; } = new List<SubscriptionAuditLog>();
        public ICollection<Outlet> Outlets { get; set; } = new List<Outlet>();
    }
}
