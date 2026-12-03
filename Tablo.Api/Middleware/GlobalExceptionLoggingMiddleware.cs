using System.Security.Claims;
using System.Text.Json;
using Tablo.Api.Data;
using Tablo.Api.Entities;

namespace Tablo.Api.Middleware
{
    public class GlobalExceptionLoggingMiddleware
    {
        private readonly RequestDelegate _next;
        private readonly ILogger<GlobalExceptionLoggingMiddleware> _logger;

        public GlobalExceptionLoggingMiddleware(RequestDelegate next, ILogger<GlobalExceptionLoggingMiddleware> logger)
        {
            _next = next;
            _logger = logger;
        }

        public async Task InvokeAsync(HttpContext context, ApplicationDbContext db)
        {
            try
            {
                await _next(context);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Unhandled API exception on {Method} {Path}", context.Request.Method, context.Request.Path);

                try
                {
                    Guid? restaurantId = null;
                    var restClaim = context.User?.FindFirst("RestaurantId")?.Value;
                    if (Guid.TryParse(restClaim, out var parsedRest))
                    {
                        restaurantId = parsedRest;
                    }

                    var actorEmail = context.User?.FindFirst(ClaimTypes.Email)?.Value;

                    db.PlatformExceptionLogs.Add(new PlatformExceptionLog
                    {
                        Id = Guid.NewGuid(),
                        Source = "Backend",
                        RequestPath = context.Request.Path.ToString(),
                        HttpMethod = context.Request.Method,
                        StatusCode = 500,
                        ExceptionType = ex.GetType().Name,
                        Message = ex.Message.Length > 1900 ? ex.Message[..1900] : ex.Message,
                        StackTrace = ex.StackTrace,
                        RestaurantId = restaurantId,
                        ActorEmail = actorEmail,
                        IsResolved = false,
                        CreatedAtUtc = DateTime.UtcNow
                    });
                    await db.SaveChangesAsync();
                }
                catch (Exception dbEx)
                {
                    _logger.LogWarning(dbEx, "Failed to persist PlatformExceptionLog to database.");
                }

                if (!context.Response.HasStarted)
                {
                    context.Response.StatusCode = 500;
                    context.Response.ContentType = "application/json";
                    await context.Response.WriteAsync(JsonSerializer.Serialize(new
                    {
                        message = "An unexpected server error occurred. The incident has been logged for platform engineering."
                    }));
                }
            }
        }
    }
}
