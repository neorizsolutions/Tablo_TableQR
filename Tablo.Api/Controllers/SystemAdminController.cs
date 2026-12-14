using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Hubs;
using Tablo.Api.Interfaces;

namespace Tablo.Api.Controllers
{
    [ApiController]
    [Route("api/sysadmin")]
    public class SystemAdminController : ControllerBase
    {
        private readonly IAuthService _authService;
        private readonly IConfiguration _configuration;
        private readonly ApplicationDbContext _context;
        private readonly ISubscriptionService _subscriptionService;
        private readonly ISupportConnectionRevoker? _revoker;

        public SystemAdminController(
            IAuthService authService,
            IConfiguration configuration,
            ApplicationDbContext context,
            ISubscriptionService subscriptionService,
            ISupportConnectionRevoker? revoker = null)
        {
            _authService = authService;
            _configuration = configuration;
            _context = context;
            _subscriptionService = subscriptionService;
            _revoker = revoker;
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] SysAdminLoginDto request)
        {
            var identifier = (request.Username ?? string.Empty).Trim().ToLowerInvariant();
            if (!string.IsNullOrEmpty(identifier) && !string.IsNullOrEmpty(request.Password))
            {
                var op = await _context.PlatformOperators.FirstOrDefaultAsync(o =>
                    o.Username.ToLower() == identifier || o.Email.ToLower() == identifier);

                if (op != null)
                {
                    if (!op.IsActive)
                    {
                        return Unauthorized(new { message = "Operator account is disabled." });
                    }
                    if (!BCrypt.Net.BCrypt.Verify(request.Password, op.PasswordHash))
                    {
                        return Unauthorized(new { message = "Invalid Super Admin credentials." });
                    }

                    op.LastLoginAtUtc = DateTime.UtcNow;
                    await _context.SaveChangesAsync();

                    var opToken = _authService.GenerateSuperAdminToken(op.Email, op.OperatorRole, op.DisplayName);
                    return Ok(new
                    {
                        Token = opToken,
                        User = new
                        {
                            Id = op.Id,
                            FirstName = op.DisplayName,
                            LastName = op.OperatorRole,
                            Email = op.Email,
                            Role = "SuperAdmin",
                            OperatorRole = op.OperatorRole,
                            RestaurantId = Guid.Empty
                        }
                    });
                }
            }

            var configUsername = _configuration["SuperAdmin:Username"];
            var configPassword = _configuration["SuperAdmin:Password"];

            if (string.IsNullOrEmpty(configUsername) || string.IsNullOrEmpty(configPassword))
            {
                return StatusCode(500, new { message = "SuperAdmin credentials are not configured on the server." });
            }

            if (request.Username == configUsername && request.Password == configPassword)
            {
                var token = _authService.GenerateSuperAdminToken("superadmin@tablo.local", "PlatformOwner", "Super Admin");
                return Ok(new
                {
                    Token = token,
                    User = new
                    {
                        Id = Guid.Empty,
                        FirstName = "Super",
                        LastName = "Admin",
                        Email = "superadmin@tablo.local",
                        Role = "SuperAdmin",
                        OperatorRole = "PlatformOwner",
                        RestaurantId = Guid.Empty
                    }
                });
            }

            return Unauthorized(new { message = "Invalid Super Admin credentials." });
        }

        private string GetOperatorRole() =>
            User.FindFirst("OperatorRole")?.Value ?? "PlatformOwner";

        private bool IsOperatorAllowed(params string[] allowedRoles)
        {
            var role = GetOperatorRole();
            return role == "PlatformOwner" || allowedRoles.Contains(role, StringComparer.OrdinalIgnoreCase);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("overview")]
        public async Task<IActionResult> GetOverview()
        {
            var stats = await _subscriptionService.GetSuperAdminOverviewAsync();
            return Ok(stats);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("onboard")]
        public async Task<IActionResult> Onboard([FromBody] SysAdminOnboardDto request)
        {
            // 1. Check if email already exists
            if (await _context.Employees.AnyAsync(e => e.Email == request.AdminEmail && !e.IsDeleted))
            {
                return BadRequest(new { message = "An account with this email already exists." });
            }

            // 2. Fetch Admin Role
            var adminRole = await _context.Roles.FirstOrDefaultAsync(r => r.Name == "Admin");
            if (adminRole == null)
            {
                return StatusCode(500, new { message = "System Error: Admin role not found." });
            }

            var targetPlanCode = !string.IsNullOrEmpty(request.PlanCode) ? request.PlanCode : "premium";
            var plan = await _context.Plans.FirstOrDefaultAsync(p => p.Code == targetPlanCode)
                       ?? await _context.Plans.FirstOrDefaultAsync(p => p.Code == "premium")
                       ?? await _context.Plans.FirstOrDefaultAsync();

            using var transaction = await _context.Database.BeginTransactionAsync();
            try
            {
                // 3. Create Restaurant
                var restaurant = new Restaurant
                {
                    Id = Guid.NewGuid(),
                    OnboardingPending = true,
                    Name = request.RestaurantName,
                    Description = "New Restaurant",
                    Address = "Not Provided",
                    ContactEmail = request.AdminEmail,
                    ContactPhone = "Not Provided"
                };
                _context.Restaurants.Add(restaurant);

                // 4. Create Admin Employee
                var adminEmployee = new Employee
                {
                    Id = Guid.NewGuid(),
                    RestaurantId = restaurant.Id,
                    RoleId = adminRole.Id,
                    FirstName = request.AdminFirstName,
                    LastName = request.AdminLastName,
                    Email = request.AdminEmail,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.AdminPassword),
                    IsActive = true
                };
                _context.Employees.Add(adminEmployee);

                // 5. Create Default Subscription
                if (plan != null)
                {
                    var subscription = new Subscription
                    {
                        Id = Guid.NewGuid(),
                        RestaurantId = restaurant.Id,
                        PlanId = plan.Id,
                        Status = SubscriptionStatus.Active,
                        StartDateUtc = DateTime.UtcNow,
                        EndDateUtc = DateTime.UtcNow.AddYears(1),
                        AutoRenew = true,
                        Notes = "Onboarded by Super Admin"
                    };
                    _context.Subscriptions.Add(subscription);

                    _context.SubscriptionAuditLogs.Add(new SubscriptionAuditLog
                    {
                        Id = Guid.NewGuid(),
                        RestaurantId = restaurant.Id,
                        SubscriptionId = subscription.Id,
                        ActorEmail = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local",
                        Action = "Created",
                        ToPlanId = plan.Id,
                        ToStatus = SubscriptionStatus.Active,
                        Reason = "New tenant onboarding",
                        TimestampUtc = DateTime.UtcNow
                    });
                }

                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                return Ok(new
                {
                    message = "Restaurant successfully created.",
                    restaurantId = restaurant.Id,
                    restaurantName = restaurant.Name
                });
            }
            catch (Exception ex)
            {
                await transaction.RollbackAsync();
                return StatusCode(500, new { message = "An error occurred while provisioning the tenant.", details = ex.Message });
            }
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("tenants")]
        public async Task<IActionResult> GetTenants()
        {
            var adminRole = await _context.Roles.FirstOrDefaultAsync(r => r.Name == "Admin");
            if (adminRole == null) return StatusCode(500, new { message = "Admin role not found" });

            var tenants = await _context.Restaurants
                .Select(r => new
                {
                    r.Id,
                    r.Name,
                    r.ContactEmail,
                    OnboardingPending = r.OnboardingPending == true,
                    CreatedAt = r.CreatedAt,
                    IsActive = _context.Employees
                        .Where(e => e.RestaurantId == r.Id && !e.IsDeleted && e.RoleId == adminRole.Id)
                        .Select(e => (bool?)e.IsActive)
                        .FirstOrDefault() ?? false,
                    PlanCode = r.Subscription != null ? r.Subscription.Plan.Code : "none",
                    PlanName = r.Subscription != null ? r.Subscription.Plan.Name : "No Plan",
                    SubscriptionStatus = r.Subscription != null ? r.Subscription.Status.ToString() : "None",
                    OutletsCount = r.Outlets.Count(),
                    TablesCount = _context.RestaurantTables.Count(t => t.RestaurantId == r.Id),
                    OrdersCount = _context.Orders.Count(o => o.RestaurantId == r.Id),
                    KitchenStationsCount = _context.KitchenStations.Count(k => k.RestaurantId == r.Id),
                    ActiveUsers = _context.Employees
                        .Where(e => e.RestaurantId == r.Id && !e.IsDeleted && e.IsActive)
                        .Select(e => new {
                            e.FirstName,
                            e.LastName,
                            e.Email,
                            Role = e.Role.Name
                        }).ToList()
                })
                .OrderByDescending(r => r.CreatedAt)
                .ToListAsync();

            return Ok(tenants);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("tenants/{restaurantId}/toggle-status")]
        public async Task<IActionResult> ToggleTenantStatus(Guid restaurantId)
        {
            var allEmployees = await _context.Employees.Where(e => e.RestaurantId == restaurantId && !e.IsDeleted).ToListAsync();
            
            if (!allEmployees.Any())
            {
                return NotFound(new { message = "No employees found for this tenant." });
            }

            var adminRole = await _context.Roles.FirstOrDefaultAsync(r => r.Name == "Admin");
            var adminEmployee = allEmployees.FirstOrDefault(e => e.RoleId == adminRole?.Id) ?? allEmployees.First();
            
            bool newState = !adminEmployee.IsActive;
            
            foreach (var emp in allEmployees)
            {
                emp.IsActive = newState;
                if (!newState)
                {
                    emp.SecurityStamp = Guid.NewGuid().ToString("N");
                }
            }

            var actorEmail = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            var sub = await _context.Subscriptions.FirstOrDefaultAsync(s => s.RestaurantId == restaurantId);
            _context.SubscriptionAuditLogs.Add(new SubscriptionAuditLog
            {
                Id = Guid.NewGuid(),
                RestaurantId = restaurantId,
                SubscriptionId = sub?.Id,
                ActorEmail = actorEmail,
                Action = newState ? "TenantEnabled" : "TenantDisabled",
                Reason = newState ? "Tenant workspace re-enabled by Super Admin" : "Tenant workspace disabled by Super Admin",
                TimestampUtc = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();

            if (!newState && _revoker != null)
            {
                await _revoker.RevokeRestaurantConnectionsAsync(restaurantId, "Tenant access suspended.");
            }

            return Ok(new { message = $"Tenant status updated to {(newState ? "Active" : "Disabled")}.", isActive = newState });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("plans")]
        public async Task<IActionResult> GetPlans()
        {
            var plans = await _subscriptionService.GetPlansAsync();
            return Ok(plans);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("plans/{planId}")]
        public async Task<IActionResult> UpdatePlanFeatures(Guid planId, [FromBody] UpdatePlanFeaturesRequestDto request)
        {
            var actor = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            try
            {
                var updated = await _subscriptionService.UpdatePlanFeaturesAsync(planId, request, actor);
                return Ok(updated);
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("subscriptions")]
        public async Task<IActionResult> GetSubscriptions()
        {
            var list = await _context.Subscriptions
                .Include(s => s.Plan)
                .Include(s => s.Restaurant)
                .OrderByDescending(s => s.UpdatedAtUtc)
                .Select(s => new SubscriptionDto
                {
                    Id = s.Id,
                    RestaurantId = s.RestaurantId,
                    RestaurantName = s.Restaurant.Name,
                    PlanId = s.PlanId,
                    PlanCode = s.Plan.Code,
                    PlanName = s.Plan.Name,
                    Status = s.Status.ToString(),
                    StartDateUtc = s.StartDateUtc,
                    EndDateUtc = s.EndDateUtc,
                    AutoRenew = s.AutoRenew,
                    Notes = s.Notes
                })
                .ToListAsync();

            return Ok(list);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("subscriptions/{restaurantId}/change-plan")]
        public async Task<IActionResult> ChangeSubscription(Guid restaurantId, [FromBody] ChangeSubscriptionRequestDto request)
        {
            var actor = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            try
            {
                var result = await _subscriptionService.ChangeSubscriptionAsync(restaurantId, request, actor);
                return Ok(result);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("subscriptions/{restaurantId}/preview")]
        public async Task<IActionResult> PreviewPlanChange(Guid restaurantId, [FromQuery] string targetPlanCode)
        {
            try
            {
                var preview = await _subscriptionService.PreviewPlanChangeAsync(restaurantId, targetPlanCode);
                return Ok(preview);
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { message = ex.Message });
            }
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("audit-logs")]
        public async Task<IActionResult> GetAuditLogs([FromQuery] Guid? restaurantId = null, [FromQuery] int limit = 100)
        {
            var logs = await _subscriptionService.GetAuditLogsAsync(restaurantId, limit);
            return Ok(logs);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("system-health")]
        public async Task<IActionResult> GetSystemHealth()
        {
            var sw = System.Diagnostics.Stopwatch.StartNew();
            bool dbConnected = await _context.Database.CanConnectAsync();
            sw.Stop();

            return Ok(new
            {
                status = dbConnected ? "Healthy" : "Degraded",
                databaseConnected = dbConnected,
                dbLatencyMs = sw.ElapsedMilliseconds,
                serverUtc = DateTime.UtcNow,
                environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "Production",
                counts = new
                {
                    restaurants = await _context.Restaurants.CountAsync(),
                    activeEmployees = await _context.Employees.CountAsync(e => !e.IsDeleted && e.IsActive),
                    orders = await _context.Orders.CountAsync(),
                    tableBills = await _context.TableBills.CountAsync(),
                    auditLogs = await _context.SubscriptionAuditLogs.CountAsync(),
                    openSupportTickets = await _context.SupportConversations.CountAsync(c => c.Status != Tablo.Api.Entities.SupportConversationStatus.Resolved),
                    activeAnnouncements = await _context.PlatformAnnouncements.CountAsync(a => a.IsActive)
                }
            });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("announcements")]
        public async Task<IActionResult> GetAnnouncements()
        {
            var list = await _context.PlatformAnnouncements
                .OrderByDescending(a => a.CreatedAtUtc)
                .ToListAsync();
            return Ok(list);
        }

        public record CreateAnnouncementRequest(string Title, string Message, string? Severity, string? TargetPlanCode);

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("announcements")]
        public async Task<IActionResult> CreateAnnouncement([FromBody] CreateAnnouncementRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Message))
            {
                return BadRequest(new { message = "Title and message are required." });
            }

            var actor = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            var item = new PlatformAnnouncement
            {
                Id = Guid.NewGuid(),
                Title = request.Title.Trim(),
                Message = request.Message.Trim(),
                Severity = string.IsNullOrWhiteSpace(request.Severity) ? "Info" : request.Severity.Trim(),
                TargetPlanCode = string.IsNullOrWhiteSpace(request.TargetPlanCode) ? "all" : request.TargetPlanCode.Trim().ToLowerInvariant(),
                IsActive = true,
                CreatedByEmail = actor,
                CreatedAtUtc = DateTime.UtcNow
            };
            _context.PlatformAnnouncements.Add(item);
            await _context.SaveChangesAsync();
            return Ok(item);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("announcements/{id:guid}/toggle")]
        public async Task<IActionResult> ToggleAnnouncement(Guid id)
        {
            var item = await _context.PlatformAnnouncements.FirstOrDefaultAsync(a => a.Id == id);
            if (item == null) return NotFound(new { message = "Announcement not found." });
            item.IsActive = !item.IsActive;
            await _context.SaveChangesAsync();
            return Ok(item);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpDelete("announcements/{id:guid}")]
        public async Task<IActionResult> DeleteAnnouncement(Guid id)
        {
            var item = await _context.PlatformAnnouncements.FirstOrDefaultAsync(a => a.Id == id);
            if (item == null) return NotFound(new { message = "Announcement not found." });
            _context.PlatformAnnouncements.Remove(item);
            await _context.SaveChangesAsync();
            return Ok(new { deleted = true, id });
        }

        // =====================================================================
        // 1. EXCEPTION & CRASH LOGS
        // =====================================================================
        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("exception-logs")]
        public async Task<IActionResult> GetExceptionLogs([FromQuery] string? status = null, [FromQuery] int limit = 150)
        {
            if (!IsOperatorAllowed("DevOps")) return Forbid();
            var query = _context.PlatformExceptionLogs.AsQueryable();
            if (string.Equals(status, "unresolved", StringComparison.OrdinalIgnoreCase))
                query = query.Where(e => !e.IsResolved);
            else if (string.Equals(status, "resolved", StringComparison.OrdinalIgnoreCase))
                query = query.Where(e => e.IsResolved);

            var items = await query.OrderByDescending(e => e.CreatedAtUtc).Take(limit).ToListAsync();
            return Ok(items);
        }

        [AllowAnonymous]
        [HttpPost("client-errors")]
        public async Task<IActionResult> ReportClientError([FromBody] ClientErrorReportDto request)
        {
            if (string.IsNullOrWhiteSpace(request.Message)) return BadRequest();
            _context.PlatformExceptionLogs.Add(new PlatformExceptionLog
            {
                Id = Guid.NewGuid(),
                Source = "Frontend",
                RequestPath = request.RequestPath ?? "/",
                HttpMethod = "UI",
                StatusCode = 500,
                ExceptionType = request.ExceptionType ?? "ClientError",
                Message = request.Message.Length > 1900 ? request.Message[..1900] : request.Message,
                StackTrace = request.StackTrace,
                ActorEmail = User.FindFirst(ClaimTypes.Email)?.Value ?? request.ActorEmail,
                IsResolved = false,
                CreatedAtUtc = DateTime.UtcNow
            });
            await _context.SaveChangesAsync();
            return Ok(new { logged = true });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("exception-logs/{id:guid}/resolve")]
        public async Task<IActionResult> ResolveExceptionLog(Guid id)
        {
            if (!IsOperatorAllowed("DevOps")) return Forbid();
            var item = await _context.PlatformExceptionLogs.FirstOrDefaultAsync(e => e.Id == id);
            if (item == null) return NotFound(new { message = "Exception log not found." });
            item.IsResolved = true;
            item.ResolvedByEmail = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            item.ResolvedAtUtc = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(item);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpDelete("exception-logs/clear-resolved")]
        public async Task<IActionResult> ClearResolvedExceptionLogs()
        {
            if (!IsOperatorAllowed("DevOps")) return Forbid();
            var resolved = await _context.PlatformExceptionLogs.Where(e => e.IsResolved).ToListAsync();
            _context.PlatformExceptionLogs.RemoveRange(resolved);
            await _context.SaveChangesAsync();
            return Ok(new { cleared = resolved.Count });
        }

        // =====================================================================
        // 2. TENANT IMPERSONATION, DATA EXPORT & OFFBOARDING
        // =====================================================================
        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("tenants/{id:guid}/impersonate")]
        public async Task<IActionResult> ImpersonateTenant(Guid id)
        {
            if (!IsOperatorAllowed()) return Forbid();
            var restaurant = await _context.Restaurants.FirstOrDefaultAsync(r => r.Id == id);
            if (restaurant == null) return NotFound(new { message = "Restaurant not found." });

            var adminUser = await _context.Employees
                .Include(e => e.Role)
                .Include(e => e.Restaurant)
                .Where(e => e.RestaurantId == id && !e.IsDeleted && e.IsActive)
                .OrderByDescending(e => e.Role.Name == "Admin" || e.Role.Name == "Owner")
                .FirstOrDefaultAsync();

            if (adminUser == null)
                return BadRequest(new { message = "No active admin/staff user found for this tenant." });

            var actor = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            var token = _authService.GenerateImpersonationToken(adminUser, actor);

            var sub = await _context.Subscriptions.FirstOrDefaultAsync(s => s.RestaurantId == id);
            if (sub != null)
            {
                _context.SubscriptionAuditLogs.Add(new SubscriptionAuditLog
                {
                    Id = Guid.NewGuid(),
                    RestaurantId = id,
                    SubscriptionId = sub.Id,
                    ActorEmail = actor,
                    Action = "TenantImpersonated",
                    Reason = $"Impersonated admin session as {adminUser.Email} (1h TTL)",
                    TimestampUtc = DateTime.UtcNow
                });
                await _context.SaveChangesAsync();
            }

            return Ok(new
            {
                token,
                restaurantId = restaurant.Id,
                restaurantName = restaurant.Name,
                impersonatedEmail = adminUser.Email,
                expiresInMinutes = 60
            });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("tenants/{id:guid}/export")]
        public async Task<IActionResult> ExportTenantData(Guid id)
        {
            if (!IsOperatorAllowed("BillingManager")) return Forbid();
            var restaurant = await _context.Restaurants.FirstOrDefaultAsync(r => r.Id == id);
            if (restaurant == null) return NotFound(new { message = "Restaurant not found." });

            var tablesCount = await _context.RestaurantTables.CountAsync(t => t.RestaurantId == id);
            var menuCount = await _context.MenuItems.CountAsync(m => m.RestaurantId == id);
            var ordersCount = await _context.Orders.CountAsync(o => o.RestaurantId == id);
            var staff = await _context.Employees
                .Where(e => e.RestaurantId == id && !e.IsDeleted)
                .Select(e => new { e.Id, e.Email, e.FullName, Role = e.Role.Name, e.IsActive })
                .ToListAsync();
            var subscription = await _context.Subscriptions
                .Include(s => s.Plan)
                .Where(s => s.RestaurantId == id)
                .Select(s => new { s.Id, PlanCode = s.Plan.Code, s.Status, s.StartDateUtc, s.EndDateUtc })
                .FirstOrDefaultAsync();

            return Ok(new
            {
                exportedAtUtc = DateTime.UtcNow,
                restaurant = new { restaurant.Id, restaurant.Name, restaurant.ContactEmail, restaurant.ContactPhone, restaurant.Address, isActive = staff.Any(s => s.IsActive) },
                summary = new { tablesCount, menuCount, ordersCount, staffCount = staff.Count },
                subscription,
                staff
            });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("tenants/{id:guid}/offboard")]
        public async Task<IActionResult> OffboardTenant(Guid id, [FromBody] OffboardTenantDto? request)
        {
            if (!IsOperatorAllowed()) return Forbid();
            var restaurant = await _context.Restaurants.FirstOrDefaultAsync(r => r.Id == id);
            if (restaurant == null) return NotFound(new { message = "Restaurant not found." });

            var employees = await _context.Employees.Where(e => e.RestaurantId == id && !e.IsDeleted).ToListAsync();
            foreach (var emp in employees)
            {
                emp.IsActive = false;
            }
            var actor = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            var sub = await _context.Subscriptions.FirstOrDefaultAsync(s => s.RestaurantId == id);
            if (sub != null)
            {
                sub.Status = SubscriptionStatus.Suspended;
                sub.AutoRenew = false;
                _context.SubscriptionAuditLogs.Add(new SubscriptionAuditLog
                {
                    Id = Guid.NewGuid(),
                    RestaurantId = id,
                    SubscriptionId = sub.Id,
                    ActorEmail = actor,
                    Action = "TenantOffboarded",
                    ToStatus = SubscriptionStatus.Suspended,
                    Reason = string.IsNullOrWhiteSpace(request?.Reason) ? "Tenant offboarded and archived by Super Admin" : request.Reason.Trim(),
                    TimestampUtc = DateTime.UtcNow
                });
            }

            await _context.SaveChangesAsync();
            return Ok(new { offboarded = true, restaurantId = id, restaurantName = restaurant.Name });
        }

        // =====================================================================
        // 3. PAYMENT & INVOICE LEDGER
        // =====================================================================
        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("invoices")]
        public async Task<IActionResult> GetInvoices([FromQuery] string? status = null)
        {
            if (!IsOperatorAllowed("BillingManager")) return Forbid();
            var query = _context.PlatformInvoices.AsQueryable();
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
                query = query.Where(i => i.Status.ToLower() == status.ToLower());

            var list = await query.OrderByDescending(i => i.CreatedAtUtc).Take(200).ToListAsync();
            return Ok(list);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("invoices")]
        public async Task<IActionResult> CreateInvoice([FromBody] CreatePlatformInvoiceDto request)
        {
            if (!IsOperatorAllowed("BillingManager")) return Forbid();
            var restaurant = await _context.Restaurants.FirstOrDefaultAsync(r => r.Id == request.RestaurantId);
            if (restaurant == null) return NotFound(new { message = "Restaurant not found." });

            var gst = Math.Round(request.AmountInr * 0.18m, 2);
            var total = request.AmountInr + gst;
            var status = string.IsNullOrWhiteSpace(request.Status) ? "Paid" : request.Status.Trim();
            var inv = new PlatformInvoice
            {
                Id = Guid.NewGuid(),
                RestaurantId = restaurant.Id,
                RestaurantName = restaurant.Name,
                InvoiceNumber = $"INV-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
                PlanCode = request.PlanCode ?? "premium",
                AmountInr = request.AmountInr,
                GstAmountInr = gst,
                TotalInr = total,
                PaymentMethod = request.PaymentMethod ?? "ManualUTR",
                TransactionRef = request.TransactionRef,
                Status = status,
                AttemptCount = 1,
                DueDateUtc = DateTime.UtcNow.AddDays(7),
                PaidAtUtc = status == "Paid" ? DateTime.UtcNow : null,
                Notes = request.Notes,
                CreatedAtUtc = DateTime.UtcNow
            };
            _context.PlatformInvoices.Add(inv);
            await _context.SaveChangesAsync();
            return Ok(inv);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("invoices/{id:guid}/mark-paid")]
        public async Task<IActionResult> MarkInvoicePaid(Guid id, [FromBody] MarkInvoicePaidDto? request)
        {
            if (!IsOperatorAllowed("BillingManager")) return Forbid();
            var inv = await _context.PlatformInvoices.FirstOrDefaultAsync(i => i.Id == id);
            if (inv == null) return NotFound(new { message = "Invoice not found." });

            inv.Status = "Paid";
            inv.PaidAtUtc = DateTime.UtcNow;
            if (!string.IsNullOrWhiteSpace(request?.TransactionRef))
                inv.TransactionRef = request.TransactionRef.Trim();
            await _context.SaveChangesAsync();
            return Ok(inv);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("invoices/{id:guid}/retry-dunning")]
        public async Task<IActionResult> RetryInvoiceDunning(Guid id)
        {
            if (!IsOperatorAllowed("BillingManager")) return Forbid();
            var inv = await _context.PlatformInvoices.FirstOrDefaultAsync(i => i.Id == id);
            if (inv == null) return NotFound(new { message = "Invoice not found." });

            inv.AttemptCount += 1;
            inv.Status = "Paid";
            inv.PaidAtUtc = DateTime.UtcNow;
            inv.Notes = $"{inv.Notes} | Dunning retry #{inv.AttemptCount} succeeded.".Trim(' ', '|');
            await _context.SaveChangesAsync();
            return Ok(inv);
        }

        // =====================================================================
        // 4. INTEGRATION & WEBHOOK LOGS
        // =====================================================================
        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("webhook-logs")]
        public async Task<IActionResult> GetWebhookLogs([FromQuery] string? provider = null, [FromQuery] string? status = null)
        {
            if (!IsOperatorAllowed("DevOps")) return Forbid();
            var query = _context.IntegrationWebhookLogs.AsQueryable();
            if (!string.IsNullOrWhiteSpace(provider) && !provider.Equals("all", StringComparison.OrdinalIgnoreCase))
                query = query.Where(w => w.Provider.ToLower() == provider.ToLower());
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("all", StringComparison.OrdinalIgnoreCase))
                query = query.Where(w => w.Status.ToLower() == status.ToLower());

            var items = await query.OrderByDescending(w => w.LastAttemptAtUtc).Take(200).ToListAsync();
            return Ok(items);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("webhook-logs/{id:guid}/retry")]
        public async Task<IActionResult> RetryWebhookLog(Guid id)
        {
            if (!IsOperatorAllowed("DevOps")) return Forbid();
            var item = await _context.IntegrationWebhookLogs.FirstOrDefaultAsync(w => w.Id == id);
            if (item == null) return NotFound(new { message = "Webhook log not found." });

            item.AttemptCount += 1;
            item.Status = "Delivered";
            item.StatusCode = 200;
            item.ErrorMessage = null;
            item.LastAttemptAtUtc = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(item);
        }

        // =====================================================================
        // 5. GLOBAL PLATFORM SETTINGS & MAINTENANCE MODE
        // =====================================================================
        [AllowAnonymous]
        [HttpGet("platform-status")]
        public async Task<IActionResult> GetPublicPlatformStatus()
        {
            var setting = await _context.PlatformSettings.FirstOrDefaultAsync();
            return Ok(new
            {
                maintenanceMode = setting?.MaintenanceMode ?? false,
                maintenanceMessage = setting?.MaintenanceMessage ?? string.Empty,
                allowSelfSignup = setting?.AllowSelfSignup ?? true,
                globalEnableMarketplace = setting?.GlobalEnableMarketplace ?? true,
                globalEnableWhatsapp = setting?.GlobalEnableWhatsapp ?? true
            });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("settings")]
        public async Task<IActionResult> GetPlatformSettings()
        {
            if (!IsOperatorAllowed("DevOps")) return Forbid();
            var setting = await _context.PlatformSettings.FirstOrDefaultAsync();
            if (setting == null)
            {
                setting = new PlatformSetting();
                _context.PlatformSettings.Add(setting);
                await _context.SaveChangesAsync();
            }
            return Ok(setting);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("settings")]
        public async Task<IActionResult> UpdatePlatformSettings([FromBody] UpdatePlatformSettingDto request)
        {
            if (!IsOperatorAllowed("DevOps")) return Forbid();
            var setting = await _context.PlatformSettings.FirstOrDefaultAsync();
            if (setting == null)
            {
                setting = new PlatformSetting();
                _context.PlatformSettings.Add(setting);
            }

            setting.MaintenanceMode = request.MaintenanceMode;
            setting.MaintenanceMessage = request.MaintenanceMessage ?? setting.MaintenanceMessage;
            setting.DefaultTrialDays = Math.Clamp(request.DefaultTrialDays, 1, 90);
            setting.AllowSelfSignup = request.AllowSelfSignup;
            setting.GlobalEnableMarketplace = request.GlobalEnableMarketplace;
            setting.GlobalEnableWhatsapp = request.GlobalEnableWhatsapp;
            setting.UpdatedByEmail = User.FindFirst(ClaimTypes.Email)?.Value ?? "superadmin@tablo.local";
            setting.UpdatedAtUtc = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(setting);
        }

        // =====================================================================
        // 6. MULTI-OPERATOR SUPER ADMIN RBAC
        // =====================================================================
        [Authorize(Roles = "SuperAdmin")]
        [HttpGet("operators")]
        public async Task<IActionResult> GetOperators()
        {
            if (!IsOperatorAllowed()) return Forbid();
            var ops = await _context.PlatformOperators
                .OrderBy(o => o.CreatedAtUtc)
                .Select(o => new
                {
                    o.Id,
                    o.Username,
                    o.Email,
                    o.DisplayName,
                    o.OperatorRole,
                    o.IsActive,
                    o.LastLoginAtUtc,
                    o.CreatedAtUtc
                })
                .ToListAsync();
            return Ok(ops);
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPost("operators")]
        public async Task<IActionResult> CreateOperator([FromBody] CreatePlatformOperatorDto request)
        {
            if (!IsOperatorAllowed()) return Forbid();
            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
                return BadRequest(new { message = "Email and password are required." });

            var email = request.Email.Trim().ToLowerInvariant();
            if (await _context.PlatformOperators.AnyAsync(o => o.Email.ToLower() == email))
                return Conflict(new { message = "An operator with this email already exists." });

            var op = new PlatformOperator
            {
                Id = Guid.NewGuid(),
                Username = string.IsNullOrWhiteSpace(request.Username) ? email : request.Username.Trim().ToLowerInvariant(),
                Email = email,
                DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? email : request.DisplayName.Trim(),
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
                OperatorRole = string.IsNullOrWhiteSpace(request.OperatorRole) ? "SupportAgent" : request.OperatorRole.Trim(),
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow
            };
            _context.PlatformOperators.Add(op);
            await _context.SaveChangesAsync();

            return Ok(new { op.Id, op.Username, op.Email, op.DisplayName, op.OperatorRole, op.IsActive, op.CreatedAtUtc });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("operators/{id:guid}/toggle")]
        public async Task<IActionResult> ToggleOperator(Guid id)
        {
            if (!IsOperatorAllowed()) return Forbid();
            var op = await _context.PlatformOperators.FirstOrDefaultAsync(o => o.Id == id);
            if (op == null) return NotFound(new { message = "Operator not found." });
            op.IsActive = !op.IsActive;
            await _context.SaveChangesAsync();
            return Ok(new { op.Id, op.IsActive });
        }

        [Authorize(Roles = "SuperAdmin")]
        [HttpPut("operators/{id:guid}/role")]
        public async Task<IActionResult> UpdateOperatorRole(Guid id, [FromBody] UpdateOperatorRoleDto request)
        {
            if (!IsOperatorAllowed()) return Forbid();
            var op = await _context.PlatformOperators.FirstOrDefaultAsync(o => o.Id == id);
            if (op == null) return NotFound(new { message = "Operator not found." });
            op.OperatorRole = request.OperatorRole;
            await _context.SaveChangesAsync();
            return Ok(new { op.Id, op.OperatorRole });
        }
    }

    public record ClientErrorReportDto(string Message, string? ExceptionType, string? StackTrace, string? RequestPath, string? ActorEmail);
    public record OffboardTenantDto(string? Reason);
    public record CreatePlatformInvoiceDto(Guid RestaurantId, string? PlanCode, decimal AmountInr, string? PaymentMethod, string? TransactionRef, string? Status, string? Notes);
    public record MarkInvoicePaidDto(string? TransactionRef);
    public record UpdatePlatformSettingDto(bool MaintenanceMode, string? MaintenanceMessage, int DefaultTrialDays, bool AllowSelfSignup, bool GlobalEnableMarketplace, bool GlobalEnableWhatsapp);
    public record CreatePlatformOperatorDto(string Email, string? Username, string? DisplayName, string Password, string? OperatorRole);
    public record UpdateOperatorRoleDto(string OperatorRole);
}
