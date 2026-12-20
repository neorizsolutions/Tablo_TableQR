using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Services;
namespace Tablo.Api.Controllers;
[ApiController]
[Route("api/website")]
public class WebsiteController(ApplicationDbContext db, IConfiguration? configuration = null) : ControllerBase
{
 private bool CanManage()
 {
  var restaurant = User.FindFirst("RestaurantId")?.Value;
  var role = User.FindFirst("OperatorRole")?.Value ?? "PlatformOwner";
  return User.IsInRole("SuperAdmin") && (role is "PlatformOwner" or "SupportAgent")
   && (string.IsNullOrWhiteSpace(restaurant) || (Guid.TryParse(restaurant, out var id) && id == Guid.Empty));
 }
 [HttpPost("enquiries"), AllowAnonymous, EnableRateLimiting("WebsiteEnquiries"), RequestSizeLimit(16384)]
 public async Task<IActionResult> Create(WebsiteEnquiryRequest request, CancellationToken cancellationToken)
 {
  if (!string.IsNullOrWhiteSpace(request.Website)) return BadRequest(new { message = "Unable to accept this enquiry." });
  if (request.Consent != "true") return BadRequest(new { message = "Consent is required." });
  if (request.Kind is not ("demo" or "contact")) return BadRequest(new { message = "Invalid enquiry type." });
  if (request.Plan is not ("" or "starter" or "standard" or "business" or "premium")) return BadRequest(new { message = "Invalid plan." });
  if (request.Kind == "contact" && string.IsNullOrWhiteSpace(request.Message)) return BadRequest(new { message = "A message is required." });
  var enquiry = new WebsiteEnquiry { Name = request.Name.Trim(), Restaurant = request.Restaurant.Trim(), Email = request.Email.Trim(), Phone = request.Phone.Trim(), City = request.City.Trim(), Plan = request.Plan, PreferredTime = request.PreferredTime.Trim(), Message = request.Message.Trim(), Kind = request.Kind, Consent = true };
  enquiry.NotificationEmail = WebsiteEnquiryEmailDispatcher.ConfiguredRecipient(configuration);
  db.WebsiteEnquiries.Add(enquiry);
  await db.SaveChangesAsync(cancellationToken);
  return StatusCode(201, new { reference = enquiry.Id.ToString(), message = "Enquiry received. A demo time is not yet confirmed." });
 }
 [HttpGet("enquiries"), Authorize(Roles = "SuperAdmin")]
 public async Task<IActionResult> List([FromQuery] int page = 1, CancellationToken cancellationToken = default,
  [FromQuery] string? status = null, [FromQuery] string? kind = null, [FromQuery] string? search = null)
 {
  if (!CanManage()) return Forbid();
  if (status != null && status is not ("New" or "Contacted" or "Closed")) return BadRequest(new { message = "Invalid status." });
  if (kind != null && kind is not ("demo" or "contact")) return BadRequest(new { message = "Invalid type." });
  if (search?.Length > 160) return BadRequest(new { message = "Search is too long." });
  page = Math.Clamp(page, 1, 100000);
  var query = db.WebsiteEnquiries.AsNoTracking();
  if (status != null) query = query.Where(e => e.Status == status);
  if (kind != null) query = query.Where(e => e.Kind == kind);
  if (!string.IsNullOrWhiteSpace(search)) { var value = search.Trim().ToLowerInvariant(); query = query.Where(e => e.Name.ToLower().Contains(value) || e.Restaurant.ToLower().Contains(value) || e.Email.ToLower().Contains(value) || e.City.ToLower().Contains(value)); }
  var total = await query.CountAsync(cancellationToken);
  var newCount = await db.WebsiteEnquiries.CountAsync(e => e.Status == "New", cancellationToken);
  var items = await query.OrderByDescending(e => e.CreatedAtUtc).ThenBy(e => e.Id).Skip((page - 1) * 50).Take(50)
   .Select(e => new { e.Id, e.Name, e.Restaurant, e.Email, e.Phone, e.City, e.Plan, e.Message, e.Kind, e.Status,
    e.CreatedAtUtc, e.UpdatedAtUtc, e.EmailStatus, e.EmailAttempts, e.EmailSentAtUtc, e.EmailLastError })
   .ToListAsync(cancellationToken);
  return Ok(new { items, page, pageSize = 50, total, newCount,
   emailConfigured = WebsiteEnquiryEmailDispatcher.IsConfigured(configuration),
   notificationEmail = WebsiteEnquiryEmailDispatcher.ConfiguredRecipient(configuration),
   emailMode = string.IsNullOrWhiteSpace(configuration?["Email:LocalSinkDirectory"]) ? "Email" : "Local capture" });
 }
 [HttpPatch("enquiries/{id:guid}/status"), Authorize(Roles = "SuperAdmin")]
 public async Task<IActionResult> UpdateStatus(Guid id, WebsiteEnquiryStatusRequest request, CancellationToken cancellationToken)
 {
  if (!CanManage()) return Forbid();
  if (request.Status is not ("New" or "Contacted" or "Closed")) return BadRequest(new { message = "Invalid status." });
  var item = await db.WebsiteEnquiries.FindAsync([id], cancellationToken);
  if (item == null) return NotFound();
  item.Status = request.Status; item.UpdatedAtUtc = DateTime.UtcNow;
  try { await db.SaveChangesAsync(cancellationToken); }
  catch (DbUpdateConcurrencyException) { return Conflict(new { message = "The enquiry changed. Refresh and try again." }); }
  return Ok(new { item.Id, item.Status, item.UpdatedAtUtc });
 }
 [HttpPost("enquiries/{id:guid}/retry-email"), Authorize(Roles = "SuperAdmin")]
 public async Task<IActionResult> RetryEmail(Guid id, CancellationToken cancellationToken)
 {
  if (!CanManage()) return Forbid();
  if (!WebsiteEnquiryEmailDispatcher.IsConfigured(configuration)) return Conflict(new { message = "Configure the notification recipient and mail service first." });
  var item = await db.WebsiteEnquiries.FindAsync([id], cancellationToken);
  if (item == null) return NotFound();
  if (item.EmailStatus is not ("Failed" or "NotQueued")) return Conflict(new { message = "This notification is already sent or queued." });
  item.EmailStatus = "Pending"; item.EmailAttempts = 0; item.EmailNextAttemptAtUtc = null;
  item.EmailLeaseUntilUtc = null; item.EmailLeaseId = Guid.NewGuid(); item.EmailLastError = "";
  if (item.NotificationEmail.Length == 0) item.NotificationEmail = WebsiteEnquiryEmailDispatcher.ConfiguredRecipient(configuration);
  try { await db.SaveChangesAsync(cancellationToken); }
  catch (DbUpdateConcurrencyException) { return Conflict(new { message = "The enquiry changed. Refresh and try again." }); }
  return Ok(new { item.Id, item.EmailStatus });
 }
}
public class WebsiteEnquiryStatusRequest { [Required] public string Status { get; set; } = ""; }
public class WebsiteEnquiryRequest
{
 [Required, StringLength(120)] public string Name { get; set; } = "";
 [Required, StringLength(160)] public string Restaurant { get; set; } = "";
 [Required, EmailAddress, StringLength(200)] public string Email { get; set; } = "";
 [Required, RegularExpression(@"^[+0-9() .-]{7,25}$")] public string Phone { get; set; } = "";
 [Required, StringLength(100)] public string City { get; set; } = "";
 [Required(AllowEmptyStrings = true), StringLength(20)] public string Plan { get; set; } = "";
 [Required(AllowEmptyStrings = true), StringLength(160)] public string PreferredTime { get; set; } = "";
 [Required(AllowEmptyStrings = true), StringLength(2000)] public string Message { get; set; } = "";
 [Required, StringLength(10)] public string Kind { get; set; } = "demo";
 public string Consent { get; set; } = "";
 [Required(AllowEmptyStrings = true), StringLength(200)] public string Website { get; set; } = "";
}
