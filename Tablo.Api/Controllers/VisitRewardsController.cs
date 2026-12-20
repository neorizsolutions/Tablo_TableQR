using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Extensions;
using Tablo.Api.Services;

namespace Tablo.Api.Controllers;

public record ConfigureVisitRewardsRequest(bool Enabled, Guid? MenuItemId);

[ApiController, Authorize(Roles = "Admin,Owner")]
[Route("api/restaurants/{restaurantId:guid}/visit-rewards")]
public class VisitRewardsController(ApplicationDbContext db, VisitRewardsService rewards) : ControllerBase
{
    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> Get(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var program = await db.VisitRewardPrograms.AsNoTracking().SingleOrDefaultAsync(p => p.RestaurantId == restaurantId);
        var visits = await db.VerifiedRewardVisits.AsNoTracking().Where(v => v.RestaurantId == restaurantId).GroupBy(v => v.CustomerId).Select(g => new { CustomerId = g.Key, Count = g.Count() }).ToDictionaryAsync(v => v.CustomerId, v => v.Count);
        var issued = await db.VisitRewards.AsNoTracking().Where(r => r.RestaurantId == restaurantId).OrderByDescending(r => r.CreatedAtUtc).ToListAsync();
        var costs = await db.SettledBillItemCosts.AsNoTracking().Where(c => c.RestaurantId == restaurantId && c.VisitRewardId != null).ToListAsync();
        var customers = await db.Customers.AsNoTracking().Where(c => c.RestaurantId == restaurantId).OrderBy(c => c.Name).Take(200).Select(c => new { c.Id, c.Name, c.Phone, c.ConsentGiven }).ToListAsync();
        var menu = await db.MenuItems.AsNoTracking().Where(m => m.RestaurantId == restaurantId && !m.IsDeleted && m.IsAvailable).OrderBy(m => m.Name).Select(m => new { m.Id, m.Name }).ToListAsync();
        return Ok(new {
            program = new { enabled = program?.Enabled ?? false, menuItemId = program?.MenuItemId, requiredStamps = 5 }, menu,
            customers = customers.Select(c => new { c.Id, c.Name, c.Phone, c.ConsentGiven, visits = visits.GetValueOrDefault(c.Id), stamps = visits.GetValueOrDefault(c.Id) % 5 }),
            rewards = issued.Select(r => { var cost = costs.SingleOrDefault(c => c.VisitRewardId == r.Id); return new {
                r.Id, r.CustomerId, r.MenuItemId, r.ItemName, r.CreatedAtUtc, r.RedemptionBillId, r.RedemptionOrderItemId,
                state = r.RedemptionBillId == null ? "Available" : cost == null ? "Applied - pending settlement" : "Redeemed",
                rewardCost = cost?.TotalIngredientCost, costComplete = cost?.IsCostComplete,
            }; }),
            totalRecordedRewardCost = costs.Sum(c => c.TotalIngredientCost),
            incompleteCosts = costs.Count(c => !c.IsCostComplete),
        });
    }

    [HttpGet("bills"), ResponseCache(NoStore = true)]
    public async Task<IActionResult> Bills(Guid restaurantId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var cutoff = DateTime.UtcNow.AddHours(-24);
        return Ok(await db.TableBills.AsNoTracking().Where(b => b.RestaurantId == restaurantId && b.OrderChannel == "DineIn" && b.ParentBillId == null && b.SplitAtUtc == null &&
            (b.SettledAtUtc == null || (b.SettledAtUtc >= cutoff && b.TotalAmount > 0)))
            .OrderByDescending(b => b.CreatedAtUtc).Take(100).Select(b => new { b.Id, b.BillNumber, b.TableNumberSnapshot, b.SettledAtUtc, b.TotalAmount }).ToListAsync());
    }

    [HttpGet("bills/{billId:guid}"), ResponseCache(NoStore = true)]
    public async Task<IActionResult> Bill(Guid restaurantId, Guid billId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        return await Execute(async () => await new BillingService(db).GetBillAsync(restaurantId, billId));
    }

    [HttpPut("program")]
    public async Task<IActionResult> Configure(Guid restaurantId, ConfigureVisitRewardsRequest request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        return await Execute(async () => { await rewards.Configure(restaurantId, User.GetUserId(), request.Enabled, request.MenuItemId); return new { saved = true }; });
    }

    [HttpPost("visits")]
    public async Task<IActionResult> Verify(Guid restaurantId, VerifyRewardVisitRequest request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        return await Execute(() => rewards.Verify(restaurantId, User.GetUserId(), request));
    }

    [HttpPost("{rewardId:guid}/redeem")]
    public async Task<IActionResult> Redeem(Guid restaurantId, Guid rewardId, RedeemVisitRewardRequest request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        return await Execute(() => rewards.Redeem(restaurantId, User.GetUserId(), rewardId, request));
    }

    private async Task<IActionResult> Execute<T>(Func<Task<T>> action)
    {
        try { return Ok(await action()); }
        catch (ServiceConflictException e) { return Conflict(new { message = e.Message }); }
        catch (ArgumentException e) { return BadRequest(new { message = e.Message }); }
        catch (KeyNotFoundException e) { return NotFound(new { message = e.Message }); }
        catch (UnauthorizedAccessException) { return Forbid(); }
    }
}
