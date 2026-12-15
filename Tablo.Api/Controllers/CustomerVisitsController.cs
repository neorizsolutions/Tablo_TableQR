using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using System.Security.Cryptography;
using System.Text;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Extensions;
using Tablo.Api.Hubs;
using Tablo.Api.Interfaces;
using Tablo.Api.Services;

namespace Tablo.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/customer-visits/{qrToken}")]
public class CustomerVisitsController(ApplicationDbContext db, IOrderService orders, IHubContext<OrderHub> hub,
    TimeProvider clock, IConfiguration configuration) : ControllerBase
{
    private CustomerVisitService Visits => new(db, clock);
    public record JoinRequest(string Code, string ScanToken);
    public record TokenRequest(string SessionToken);

    private byte[] Sign(string qr, string payload) =>
        HMACSHA256.HashData(Encoding.UTF8.GetBytes(configuration["Jwt:Key"] ?? throw new InvalidOperationException("Signing unavailable.")),
            Encoding.UTF8.GetBytes(qr + ":" + payload));

    [HttpGet("scan")]
    [EnableRateLimiting("PublicApi")]
    public IActionResult Scan(string qrToken)
    {
        var expires = clock.GetUtcNow().AddMinutes(3);
        var payload = expires.ToUnixTimeSeconds() + "." + Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        return Ok(new { scanToken = payload + "." + Convert.ToHexString(Sign(qrToken, payload)), expiresAtUtc = expires });
    }

    private DateTime ScanExpiry(string qr, string? token)
    {
        var parts = (token ?? "").Split('.');
        if (parts.Length != 3 || !long.TryParse(parts[0], out var seconds))
            throw new ArgumentException("Scan the table QR to start your three-minute ordering window.");
        byte[] signature;
        try { signature = Convert.FromHexString(parts[2]); }
        catch (FormatException) { throw new ArgumentException("Scan the table QR again."); }
        if (!CryptographicOperations.FixedTimeEquals(signature, Sign(qr, parts[0] + "." + parts[1])))
            throw new ArgumentException("Scan the table QR again.");
        var expiry = DateTimeOffset.FromUnixTimeSeconds(seconds);
        if (expiry <= clock.GetUtcNow()) throw new ServiceConflictException("The three-minute window has ended. Scan the table QR again.");
        return expiry.UtcDateTime;
    }

    [HttpPost("start")]
    [EnableRateLimiting("PublicApi")]
    public Task<IActionResult> Start(string qrToken, StartCustomerVisit request) =>
        Execute(async () => await Visits.StartAsync(qrToken, request, ScanExpiry(qrToken, request.ScanToken)));

    [HttpPost("join")]
    [EnableRateLimiting("PublicApi")]
    public Task<IActionResult> Join(string qrToken, JoinRequest request) =>
        Execute(async () => await Visits.JoinAsync(qrToken, request.Code, ScanExpiry(qrToken, request.ScanToken)));

    [HttpGet]
    public Task<IActionResult> Review(string qrToken) =>
        Execute(async () => await Visits.ReviewAsync(qrToken, Request.Headers["X-Customer-Session"].ToString()));

    [HttpGet("order")]
    public Task<IActionResult> Order(string qrToken) => Execute(async () =>
    {
        var (visit, _, _) = await Visits.RequireAsync(qrToken, Request.Headers["X-Customer-Session"], false);
        var id = await db.Orders.Where(o => o.RestaurantId == visit.RestaurantId && o.TableBillId == visit.BillId && visit.BillId != null)
            .OrderByDescending(o => o.CreatedAt).Select(o => (Guid?)o.Id).FirstOrDefaultAsync();
        if (id == null) return null!;
        var order = await orders.GetOrderByIdAsync(visit.RestaurantId, id.Value);
        order.CancellationReason = null;
        if (order.CancellationReview == true && order.Status == "Accepted" && order.CancellationRequestId == null &&
            await db.OrderStatusAuditLogs.AnyAsync(a => a.RestaurantId == visit.RestaurantId &&
                a.OrderId == order.Id && (a.NewStatus == "Preparing" || a.NewStatus == "Ready")))
            order.CancellationReview = false;
        return order;
    });

    [HttpPost("orders")]
    [EnableRateLimiting("PublicApi")]
    public Task<IActionResult> Submit(string qrToken, CreateOrderRequestDto request) => Execute(async () =>
    {
        request.QRToken = qrToken;
        request.CustomerSession = Request.Headers["X-Customer-Session"].ToString();
        if (request.OperationId == null || request.OperationId == Guid.Empty) throw new ArgumentException("A submission ID is required.");
        var (visit, _, _) = await Visits.RequireAsync(qrToken, request.CustomerSession, false);
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, visit.RestaurantId, visit.TableId);
        var hash = BillingService.Hash(JsonSerializer.Serialize(new { visit.Id, request.Items }));
        var old = await db.FloorOperations.SingleOrDefaultAsync(o => o.RestaurantId == visit.RestaurantId && o.OperationId == request.OperationId);
        if (old != null)
        {
            if (old.Hash != hash) throw new ServiceConflictException("This submission has different items.");
            return JsonSerializer.Deserialize<OrderResponseDto>(old.ResultJson)!;
        }
        var result = await orders.CreateOrderAsync(request);
        db.FloorOperations.Add(new() { RestaurantId = visit.RestaurantId, OperationId = request.OperationId.Value,
            Kind = "CustomerOrder", Hash = hash, ResultJson = JsonSerializer.Serialize(result) });
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        await Notify(visit.RestaurantId);
        return result;
    });

    [HttpPost("request-bill")]
    [EnableRateLimiting("PublicApi")]
    public Task<IActionResult> RequestBill(string qrToken) => Execute(async () =>
    {
        var token = Request.Headers["X-Customer-Session"].ToString();
        await Visits.RequestBillAsync(qrToken, token);
        var (visit, _, _) = await Visits.RequireAsync(qrToken, token, false);
        await Notify(visit.RestaurantId);
        return await Visits.ReviewAsync(qrToken, token);
    });

    [HttpPost("call-waiter")]
    [EnableRateLimiting("PublicApi")]
    public Task<IActionResult> CallWaiter(string qrToken) => Execute(async () =>
    {
        var (visit, _, _) = await Visits.RequireAsync(qrToken, Request.Headers["X-Customer-Session"], false);
        if (visit.ClosedAtUtc != null) throw new ServiceConflictException("This visit is closed.");
        if (!await db.ServiceRequests.AnyAsync(r => r.RestaurantId == visit.RestaurantId && r.TableId == visit.TableId &&
            r.DiningGroupId == visit.DiningGroupId && r.Type == "CallWaiter" && (r.Status == "Pending" || r.Status == "Acknowledged")))
        {
            db.ServiceRequests.Add(new() { Id = Guid.NewGuid(), RestaurantId = visit.RestaurantId, TableId = visit.TableId,
                DiningGroupId = visit.DiningGroupId, Type = "CallWaiter", CreatedAt = clock.GetUtcNow().UtcDateTime, UpdatedAt = clock.GetUtcNow().UtcDateTime });
            await db.SaveChangesAsync();
            await Notify(visit.RestaurantId);
        }
        return new { sent = true };
    });

    [HttpPost("cancel-order")]
    [EnableRateLimiting("PublicApi")]
    public Task<IActionResult> CancelOrder(string qrToken, CustomerCancellationRequest request) => Execute(async () =>
    {
        var (visit, _, _) = await Visits.RequireAsync(qrToken, Request.Headers["X-Customer-Session"], false);
        await CancellationReview.RequestByCustomer(db, visit, request);
        await Notify(visit.RestaurantId);
        return new { pending = true };
    });

    [HttpPost("waiter-rating")]
    [EnableRateLimiting("PublicApi")]
    public IActionResult RateWaiter(string qrToken, SubmitWaiterRating request) =>
        StatusCode(StatusCodes.Status410Gone, new { message = "Individual waiter ratings have been retired. Please rate your restaurant visit instead." });

    [HttpPost("restaurant-feedback")]
    [EnableRateLimiting("PublicApi")]
    public Task<IActionResult> RateRestaurant(string qrToken, SubmitRestaurantFeedback request) => Execute(async () =>
    {
        var (visit, _, _) = await Visits.RequireAsync(qrToken, Request.Headers["X-Customer-Session"], false);
        return await new RestaurantFeedback(db, clock).Submit(visit, request);
    });

    private async Task Notify(Guid tenant)
    {
        try
        {
            await hub.Clients.Group($"restaurant_{tenant}").SendAsync("NewOrder", Guid.Empty);
            await hub.Clients.Group($"restaurant_{tenant}").SendAsync("BillUpdated", Guid.Empty);
        }
        catch (Exception) { /* Polling recovers committed changes when real-time delivery is interrupted. */ }
    }

    private async Task<IActionResult> Execute(Func<Task<object>> action)
    {
        try { return Ok(await action()); }
        catch (UnauthorizedAccessException) { return Unauthorized(new { message = "Start or join your party to continue." }); }
        catch (KeyNotFoundException) { return NotFound(new { message = "This visit is unavailable." }); }
        catch (ServiceConflictException e) { return Conflict(new { message = e.Message }); }
        catch (ArgumentException e) { return BadRequest(new { message = e.Message }); }
    }
}
