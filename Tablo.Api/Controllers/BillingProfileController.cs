using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Extensions;
using Tablo.Api.Services;

namespace Tablo.Api.Controllers;

[ApiController]
[Route("api/restaurants/{restaurantId:guid}/settings/billing")]
[Authorize(Roles = "Admin,Owner")]
public class BillingProfileController(ApplicationDbContext db) : ControllerBase
{
    private async Task<BillingProfile> Load(Guid restaurantId) =>
        BillingProfile.Read(await db.RestaurantSettings.AsNoTracking()
            .Where(s => s.RestaurantId == restaurantId).Select(s => s.BillingProfileJson).SingleOrDefaultAsync());

    [AllowAnonymous, HttpGet("pricing"), ResponseCache(NoStore = true)]
    public async Task<IActionResult> Pricing(Guid restaurantId)
    {
        var profile = await Load(restaurantId);
        // The storefront also accepts cart lines identified by public menu name.
        var ids = profile.ItemRates?.Keys.ToArray() ?? [];
        var itemNames = ids.Length == 0 ? null : await db.MenuItems.AsNoTracking()
            .Where(i => i.RestaurantId == restaurantId && i.IsAvailable && ids.Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, i => i.Name);
        return Ok(new { profile.Mode, profile.Rate, profile.ItemRates, itemNames });
    }

    [HttpGet]
    public async Task<IActionResult> Get(Guid restaurantId)
    {
        if (User.GetRestaurantId() != restaurantId) return Forbid();
        return Ok(await Load(restaurantId));
    }

    [HttpPut]
    public async Task<IActionResult> Save(Guid restaurantId, BillingProfile profile)
    {
        if (User.GetRestaurantId() != restaurantId) return Forbid();
        if (profile.ItemRates is { Count: > 0 })
        {
            var ids = profile.ItemRates.Keys.ToArray();
            if (await db.MenuItems.CountAsync(i => i.RestaurantId == restaurantId && ids.Contains(i.Id)) != ids.Length)
                return BadRequest(new { message = "Select menu items from this restaurant." });
        }
        var settings = await db.RestaurantSettings.SingleOrDefaultAsync(s => s.RestaurantId == restaurantId);
        if (settings == null)
        {
            settings = new RestaurantSettings { RestaurantId = restaurantId };
            db.RestaurantSettings.Add(settings);
        }
        settings.BillingProfileJson = JsonSerializer.Serialize(profile);
        await db.SaveChangesAsync();
        return Ok(profile);
    }
}
