using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Extensions;
using Tablo.Api.Interfaces;
namespace Tablo.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Owner")]
[Route("api/restaurants/{restaurantId:guid}/settings/logo")]
public class RestaurantLogoController(ApplicationDbContext db, IImageStorageService images) : ControllerBase
{
    [HttpPost, RequestSizeLimit(2_200_000)]
    public async Task<IActionResult> Upload(Guid restaurantId, IFormFile file, CancellationToken cancellationToken)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        if (file.Length is < 12 or > 2_000_000) return BadRequest(new { message = "Choose a PNG, JPEG or WebP image up to 2 MB." });
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        byte[] header = new byte[12];
        await using (var stream = file.OpenReadStream()) await stream.ReadExactlyAsync(header, cancellationToken);
        var valid = ext switch {
            ".png" => header.AsSpan(0, 8).SequenceEqual(new byte[] {137,80,78,71,13,10,26,10}) && file.ContentType == "image/png",
            ".jpg" or ".jpeg" => header[0] == 255 && header[1] == 216 && header[2] == 255 && file.ContentType == "image/jpeg",
            ".webp" => System.Text.Encoding.ASCII.GetString(header,0,4) == "RIFF" && System.Text.Encoding.ASCII.GetString(header,8,4) == "WEBP" && file.ContentType == "image/webp",
            _ => false
        };
        if (!valid) return BadRequest(new { message = "Image type does not match its contents." });
        var restaurant = await db.Restaurants.SingleOrDefaultAsync(r => r.Id == restaurantId, cancellationToken);
        if (restaurant == null) return NotFound();
        restaurant.LogoUrl = await images.UploadImageAsync(file, cancellationToken);
        restaurant.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { restaurant.LogoUrl });
    }
    [HttpDelete]
    public async Task<IActionResult> Remove(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var restaurant = await db.Restaurants.SingleOrDefaultAsync(r => r.Id == restaurantId);
        if (restaurant == null) return NotFound();
        restaurant.LogoUrl = null;
        restaurant.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        return NoContent();
    }
}
