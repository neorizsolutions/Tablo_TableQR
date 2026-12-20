using System.Net.Mail;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Extensions;

namespace Tablo.Api.Controllers;

[ApiController, Authorize(Roles = "Admin,Owner")]
[Route("api/restaurants/{restaurantId:guid}/crm/customers")]
public class CustomersController(ApplicationDbContext db) : ControllerBase
{
    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> List(Guid restaurantId, string? search)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        if (search?.Length > 100 || search?.Contains('\0') == true) return BadRequest(new { message = "Search must be at most 100 characters." });
        var query = db.Customers.AsNoTracking().Where(c => c.RestaurantId == restaurantId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(c => c.Name.ToLower().Contains(term) || c.Phone.Contains(term) ||
                (c.Tags != null && c.Tags.ToLower().Contains(term)));
        }
        return Ok((await query.OrderBy(c => c.Name).ThenBy(c => c.Id).Take(200).ToListAsync()).Select(ToDto));
    }

    [HttpGet("{customerId:guid}"), ResponseCache(NoStore = true)]
    public async Task<IActionResult> Detail(Guid restaurantId, Guid customerId)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var customer = await db.Customers.AsNoTracking().SingleOrDefaultAsync(c => c.RestaurantId == restaurantId && c.Id == customerId);
        if (customer == null) return NotFound();
        var ledger = await db.LoyaltyLedgerEntries.AsNoTracking()
            .Where(l => l.RestaurantId == restaurantId && l.CustomerId == customerId)
            .OrderByDescending(l => l.CreatedAtUtc).Take(200).Select(l => new LoyaltyLedgerEntryDto {
                Id = l.Id, CustomerId = l.CustomerId, BillId = l.BillId, OrderId = l.OrderId,
                TransactionType = l.TransactionType, Points = l.Points, BalanceAfter = l.BalanceAfter,
                EligibleSalesAmount = l.EligibleSalesAmount, IdempotencyKey = l.IdempotencyKey,
                Description = l.Description, CreatedAtUtc = l.CreatedAtUtc
            }).ToListAsync();
        return Ok(new { customer = ToDto(customer), ledger });
    }

    [HttpPost]
    public async Task<IActionResult> Create(Guid restaurantId, CreateCustomerRequestDto request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var phone = Regex.Replace(request.Phone ?? "", @"[\s()+-]", "");
        if (phone.Length == 12 && phone.StartsWith("91")) phone = phone[2..];
        if (!Regex.IsMatch(phone, @"^[6-9][0-9]{9}$"))
            return BadRequest(new { message = "Enter a valid 10-digit Indian mobile number." });
        var error = Validate(request.Name, request.Email, request.Notes, request.Tags);
        if (error != null) return BadRequest(new { message = error });
        if (await db.Customers.AnyAsync(c => c.RestaurantId == restaurantId && c.Phone == phone))
            return Conflict(new { message = "A customer with this mobile number already exists." });
        var customer = new CustomerProfile { RestaurantId = restaurantId, Phone = phone,
            Name = request.Name.Trim(), Email = Clean(request.Email), Notes = Clean(request.Notes),
            Tags = Tags(request.Tags), ConsentGiven = request.ConsentGiven };
        db.Customers.Add(customer);
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: "23505" })
        { return Conflict(new { message = "A customer with this mobile number already exists." }); }
        return CreatedAtAction(nameof(Detail), new { restaurantId, customerId = customer.Id }, ToDto(customer));
    }

    [HttpPut("{customerId:guid}")]
    public async Task<IActionResult> Update(Guid restaurantId, Guid customerId, UpdateCustomerRequestDto request)
    {
        if (restaurantId != User.GetRestaurantId()) return Forbid();
        var customer = await db.Customers.SingleOrDefaultAsync(c => c.RestaurantId == restaurantId && c.Id == customerId);
        if (customer == null) return NotFound();
        var error = Validate(request.Name ?? customer.Name, request.Email, request.Notes, request.Tags);
        if (error != null) return BadRequest(new { message = error });
        if (request.Name != null) customer.Name = request.Name.Trim();
        if (request.Email != null) customer.Email = Clean(request.Email);
        if (request.Notes != null) customer.Notes = Clean(request.Notes);
        if (request.Tags != null) customer.Tags = Tags(request.Tags);
        if (request.ConsentGiven.HasValue) customer.ConsentGiven = request.ConsentGiven.Value;
        customer.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();
        return Ok(ToDto(customer));
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static string Tags(List<string>? tags) => string.Join(",", (tags ?? []).Select(t => t.Trim()).Where(t => t.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase));
    private static string? Validate(string? name, string? email, string? notes, List<string>? tags)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > 120 || name.Contains('\0')) return "Enter a name of up to 120 characters.";
        if (email?.Contains('\0') == true || email?.Length > 254 ||
            (!string.IsNullOrWhiteSpace(email) && (!MailAddress.TryCreate(email.Trim(), out var address) || address.Address != email.Trim()))) return "Enter a valid email address.";
        if (notes?.Length > 2000 || notes?.Contains('\0') == true) return "Notes must be at most 2000 characters.";
        if (tags?.Count > 20 || tags?.Any(t => t == null || t.Length > 40 || t.Contains(',') || t.Contains('\0')) == true) return "Use up to 20 tags, each at most 40 characters without commas.";
        return null;
    }
    private static CustomerProfileDto ToDto(CustomerProfile c) => new() {
        Id = c.Id, RestaurantId = c.RestaurantId, Phone = c.Phone, Name = c.Name, Email = c.Email,
        Notes = c.Notes, Tags = (c.Tags ?? "").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).ToList(),
        LoyaltyPointsBalance = c.LoyaltyPointsBalance, TotalSpend = c.TotalSpend, TotalVisits = c.TotalVisits,
        FirstVisitUtc = c.FirstVisitUtc, LastVisitUtc = c.LastVisitUtc, ConsentGiven = c.ConsentGiven
    };
}
