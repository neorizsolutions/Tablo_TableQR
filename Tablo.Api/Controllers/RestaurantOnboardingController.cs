using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Extensions;
using Tablo.Api.Services;

namespace Tablo.Api.Controllers;

public sealed class RestaurantSetup
{
    [Required, MaxLength(255)] public string Name { get; init; } = "";
    [Required, MaxLength(500)] public string Address { get; init; } = "";
    [Required, MaxLength(255), EmailAddress] public string Email { get; init; } = "";
    [Required, MaxLength(50), Phone] public string Phone { get; init; } = "";
    [RegularExpression("^[A-Za-z0-9]{15}$")] public string? Gstin { get; init; }
    [Required] public BillingProfile Billing { get; init; } = null!;
    public bool CancellationReviewEnabled { get; init; }
    public bool WaiterAssignmentsEnabled { get; init; }
    [Required] public bool? AcceptOrders { get; init; }
}

[ApiController, Authorize]
[Route("api/restaurant-onboarding")]
public class RestaurantOnboardingController(ApplicationDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Status()
    {
        var id = User.GetRestaurantId();
        var restaurant = await db.Restaurants.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id);
        if (restaurant == null) return NotFound();
        if (restaurant.OnboardingPending != true || !(User.IsInRole("Admin") || User.IsInRole("Owner")))
            return Ok(new { pending = restaurant.OnboardingPending == true, restaurant.Name });

        var subscription = await db.Subscriptions.AsNoTracking().SingleOrDefaultAsync(s => s.RestaurantId == id);
        return Ok(new { pending = true, restaurant.Name, email = restaurant.ContactEmail,
            trialEndDateUtc = subscription?.Status == SubscriptionStatus.Trial ? subscription.EndDateUtc : (DateTime?)null });
    }

    [HttpPost, Authorize(Roles = "Admin,Owner")]
    public async Task<IActionResult> Complete(RestaurantSetup request)
    {
        var id = User.GetRestaurantId();
        var restaurant = await db.Restaurants.Include(r => r.Settings).SingleOrDefaultAsync(r => r.Id == id);
        if (restaurant == null) return NotFound();
        if (restaurant.OnboardingPending != true)
            return Conflict(new { message = "Setup is already complete. Use Restaurant Settings for changes." });
        if (request.Billing.ItemRates is { Count: > 0 })
            return BadRequest(new { message = "Configure item rates after adding menu items." });

        restaurant.Name = request.Name.Trim();
        restaurant.Address = request.Address.Trim();
        restaurant.ContactPhone = request.Phone.Trim();
        restaurant.ContactEmail = request.Email.Trim();
        restaurant.Gstin = string.IsNullOrWhiteSpace(request.Gstin) ? null : request.Gstin.ToUpperInvariant();
        restaurant.UpdatedAt = DateTime.UtcNow;
        if (restaurant.Settings == null)
        {
            restaurant.Settings = new RestaurantSettings { RestaurantId = restaurant.Id };
            db.RestaurantSettings.Add(restaurant.Settings);
        }
        restaurant.Settings.CancellationReviewEnabled = request.CancellationReviewEnabled;
        restaurant.Settings.WaiterAssignmentsEnabled = request.WaiterAssignmentsEnabled;
        restaurant.Settings.IsAcceptingOrders = request.AcceptOrders!.Value;
        restaurant.Settings.BillingProfileJson = JsonSerializer.Serialize(request.Billing);
        restaurant.OnboardingPending = false;
        try
        {
            // One atomic save. The pending flag is a concurrency token for racing submissions.
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException ||
            ex.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation })
        {
            return Conflict(new { message = "Setup changed in another session. Refresh to continue." });
        }
        return Ok(new { pending = false, restaurant.Name });
    }
}
