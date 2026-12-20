using System;

namespace Tablo.Api.Entities
{
    public class PlatformExceptionLog
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        /// <summary>
        /// Backend | Frontend
        /// </summary>
        public string Source { get; set; } = "Backend";
        public string RequestPath { get; set; } = string.Empty;
        public string HttpMethod { get; set; } = "GET";
        public int StatusCode { get; set; } = 500;
        public string ExceptionType { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
        public string? StackTrace { get; set; }
        public Guid? RestaurantId { get; set; }
        public string? ActorEmail { get; set; }
        public bool IsResolved { get; set; }
        public string? ResolvedByEmail { get; set; }
        public DateTime? ResolvedAtUtc { get; set; }
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
