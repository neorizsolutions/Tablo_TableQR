using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Tablo.Api.Interfaces;

namespace Tablo.Api.Controllers;

[ApiController, AllowAnonymous]
[Route("api/website/plans")]
public class WebsitePlansController(ISubscriptionService subscriptions) : ControllerBase
{
    [HttpGet, ResponseCache(Duration = 60, Location = ResponseCacheLocation.Any)]
    public async Task<IActionResult> Get()
    {
        var plans = await subscriptions.GetPlansAsync();
        return Ok(plans.Where(p => p.IsActive && p.Code is "basic" or "plus" or "premium")
            .Select(p => new { p.Code, AnnualPriceInr = p.Code == "basic" ? 2999m : p.Code == "plus" ? 4999m : 7999m, MaxOutlets = 1, p.MaxTables, p.MaxKitchenStations, p.Features }));
    }
}
