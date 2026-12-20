using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Extensions;

namespace Tablo.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Owner")]
[Route("api/restaurants/{restaurantId:guid}/crm/feedback")]
public class RestaurantFeedbackController(ApplicationDbContext db) : ControllerBase
{
    public record ReviewFeedback(string Status, string? StaffNotes);

    [HttpPatch("{feedbackId:guid}")]
    public async Task<IActionResult> Review(Guid restaurantId, Guid feedbackId, ReviewFeedback request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        if (request.Status is not ("New" or "Reviewed" or "Resolved") || request.StaffNotes?.Length > 1000 ||
            request.StaffNotes?.Contains('\0') == true)
            return BadRequest(new { message = "Choose a valid review status and use up to 1000 characters for notes." });
        var feedback = await db.CustomerFeedbacks.SingleOrDefaultAsync(f => f.RestaurantId == restaurantId && f.Id == feedbackId);
        if (feedback == null) return NotFound();
        feedback.Status = request.Status;
        feedback.StaffNotes = string.IsNullOrWhiteSpace(request.StaffNotes) ? null : request.StaffNotes.Trim();
        await db.SaveChangesAsync();
        return Ok(new { feedback.Id, feedback.Status, feedback.StaffNotes });
    }

    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> List(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        return Ok(await db.CustomerFeedbacks.AsNoTracking().Where(f => f.RestaurantId == restaurantId)
            .OrderByDescending(f => f.CreatedAtUtc).Take(200).Select(f => new {
                f.Id, f.RestaurantId, f.BillId, f.OrderId, f.CustomerId, f.CustomerName, f.CustomerPhone,
                f.Channel, f.TableNumber, f.OverallRating, f.FoodRating, f.ServiceRating, f.AmbianceRating,
                f.Comments, f.Status, f.StaffNotes, f.CreatedAtUtc
            }).ToListAsync());
    }
}
