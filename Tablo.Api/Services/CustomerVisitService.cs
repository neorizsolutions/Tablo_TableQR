using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public record StartCustomerVisit(Guid OperationId, bool WholeTable, int GuestCount, string? GroupLabel, string? ScanToken = null);
public record CustomerSessionResult(string SessionToken, string? PartyCode, DateTime ExpiresAtUtc);

public class CustomerVisitService(ApplicationDbContext db, TimeProvider clock)
{
    private DateTime Now => clock.GetUtcNow().UtcDateTime;
    private static string Hash(string value) => BillingService.Hash(value);
    private static string NewCode() => Convert.ToHexString(RandomNumberGenerator.GetBytes(5));

    private async Task<RestaurantTable> Table(string qr) =>
        await db.RestaurantTables.SingleOrDefaultAsync(t => t.QRToken == qr && t.IsActive)
            ?? throw new ArgumentException("This table QR is unavailable.");

    private CustomerSessionResult AddSession(CustomerVisit visit, string? code = null, DateTime? scanExpires = null)
    {
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var expires = scanExpires ?? Now.AddMinutes(3);
        db.CustomerVisitSessions.Add(new CustomerVisitSession {
            RestaurantId = visit.RestaurantId, VisitId = visit.Id, TokenHash = Hash(token), ExpiresAtUtc = expires
        });
        return new(token, code, expires);
    }

    public async Task<CustomerSessionResult> StartAsync(string qr, StartCustomerVisit request, DateTime? scanExpires = null)
    {
        if (request.OperationId == Guid.Empty || request.GuestCount is < 1 or > 100)
            throw new ArgumentException("Enter the number of guests in your party, from 1 to 100.");
        var table = await Table(qr);
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, table.RestaurantId, table.Id);
        await RetireExpiredAsync(table.RestaurantId, table.Id);
        var hash = Hash(JsonSerializer.Serialize(new { table.Id, request.WholeTable, request.GuestCount, request.GroupLabel }));
        var replay = await db.FloorOperations.SingleOrDefaultAsync(o =>
            o.RestaurantId == table.RestaurantId && o.OperationId == request.OperationId);
        if (replay != null)
        {
            if (replay.Hash != hash) throw new ServiceConflictException("This request was already used for another party.");
            return JsonSerializer.Deserialize<CustomerSessionResult>(replay.ResultJson)!;
        }
        var occupied = await db.CustomerVisits.AnyAsync(v => v.TableId == table.Id && v.RestaurantId == table.RestaurantId && v.ClosedAtUtc == null) ||
            await db.TableBills.AnyAsync(b => b.TableId == table.Id && b.RestaurantId == table.RestaurantId && b.SettledAtUtc == null && b.SplitAtUtc == null) ||
            await db.DiningGroups.AnyAsync(g => g.TableId == table.Id && g.RestaurantId == table.RestaurantId && g.ClosedAtUtc == null);
        if (request.WholeTable && occupied)
            throw new ServiceConflictException("This table already has a party. Enter its private party code to join, or start a separate party.");
        Guid? groupId = null;
        if (!request.WholeTable)
        {
            var subscription = new SubscriptionService(db, Microsoft.Extensions.Logging.Abstractions.NullLogger<SubscriptionService>.Instance);
            if (!await subscription.HasCapabilityAsync(table.RestaurantId, Tablo.Api.Constants.Capabilities.DiningGroups))
                throw new ServiceConflictException("Separate parties are unavailable for this restaurant. Ask your waiter for help.");
            var label = (request.GroupLabel ?? "").Trim().ToUpperInvariant();
            if (!System.Text.RegularExpressions.Regex.IsMatch(label, "^[1-9]$"))
                throw new ArgumentException("Choose a group number from 1 to 9.");
            if (await db.DiningGroups.AnyAsync(g => g.RestaurantId == table.RestaurantId && g.TableId == table.Id && g.ClosedAtUtc == null && g.Label == label))
                throw new ServiceConflictException("That group number is in use. Choose another number or ask your waiter.");
            var group = new DiningGroup { RestaurantId = table.RestaurantId, TableId = table.Id,
                Label = label, GuestCount = request.GuestCount, CreationOperationId = request.OperationId, CreationHash = hash };
            db.DiningGroups.Add(group);
            groupId = group.Id;
        }
        var code = NewCode();
        var visit = new CustomerVisit { RestaurantId = table.RestaurantId, TableId = table.Id,
            DiningGroupId = groupId, GuestCount = request.GuestCount, JoinCodeHash = Hash(code), CreatedAtUtc = Now };
        db.CustomerVisits.Add(visit);
        var result = AddSession(visit, code, scanExpires);
        db.FloorOperations.Add(new FloorOperation { RestaurantId = table.RestaurantId,
            OperationId = request.OperationId, Kind = "CustomerVisit", Hash = hash, ResultJson = JsonSerializer.Serialize(result) });
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return result;
    }

    public async Task<CustomerSessionResult> JoinAsync(string qr, string code, DateTime? scanExpires = null)
    {
        var table = await Table(qr);
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, table.RestaurantId, table.Id);
        await RetireExpiredAsync(table.RestaurantId, table.Id);
        var codeHash = Hash((code ?? "").Trim().ToUpperInvariant());
        var visit = await db.CustomerVisits.SingleOrDefaultAsync(v => v.RestaurantId == table.RestaurantId &&
            v.TableId == table.Id && v.JoinCodeHash == codeHash && v.ClosedAtUtc == null)
            ?? throw new ArgumentException("This party code is invalid or has expired. Ask your waiter for the current code.");
        if (visit.BillRequestedAtUtc != null) throw new ServiceConflictException("This party has already requested its bill.");
        var result = AddSession(visit, scanExpires: scanExpires);
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return result;
    }

    public async Task<string> StaffCodeAsync(Guid tenant, Guid actor, Guid tableId, Guid? groupId)
    {
        await BillingService.RequireActorAsync(db, tenant, actor);
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, tenant, tableId);
        if (!await db.RestaurantTables.AnyAsync(t => t.Id == tableId && t.RestaurantId == tenant && t.IsActive))
            throw new KeyNotFoundException("Table not found.");
        if (groupId != null) await DiningGroupService.ResolveAsync(db, tenant, tableId, groupId);
        var visit = await db.CustomerVisits.SingleOrDefaultAsync(v => v.RestaurantId == tenant && v.TableId == tableId &&
            v.DiningGroupId == groupId && v.ClosedAtUtc == null);
        if (visit == null)
        {
            var bill = await db.TableBills.Where(b => b.RestaurantId == tenant && b.TableId == tableId &&
                b.DiningGroupId == groupId && b.SettledAtUtc == null && b.SplitAtUtc == null)
                .OrderByDescending(b => b.CreatedAtUtc).FirstOrDefaultAsync();
            visit = new CustomerVisit { RestaurantId = tenant, TableId = tableId, DiningGroupId = groupId,
                BillId = bill?.Id, CreatedAtUtc = Now };
            db.CustomerVisits.Add(visit);
        }
        if (visit.BillRequestedAtUtc != null) throw new ServiceConflictException("This party has requested its bill.");
        var code = NewCode();
        visit.JoinCodeHash = Hash(code);
        if (visit.BillId == null) visit.CreatedAtUtc = Now;
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return code;
    }

    public async Task<(CustomerVisit Visit, CustomerVisitSession Session, bool Accepted)> RequireAsync(string qr, string? token, bool ordering)
    {
        if (string.IsNullOrWhiteSpace(token)) throw new UnauthorizedAccessException("Scan the table QR and start or join your party.");
        var table = await Table(qr);
        var tokenHash = Hash(token);
        var session = await db.CustomerVisitSessions.SingleOrDefaultAsync(s => s.TokenHash == tokenHash && s.RestaurantId == table.RestaurantId)
            ?? throw new UnauthorizedAccessException("This party session is invalid.");
        var visit = await db.CustomerVisits.SingleAsync(v => v.Id == session.VisitId && v.RestaurantId == table.RestaurantId);
        await db.Entry(visit).ReloadAsync();
        if (visit.BillId == null && visit.ClosedAtUtc == null)
        {
            visit.BillId = await db.TableBills.Where(b => b.RestaurantId == visit.RestaurantId &&
                b.TableId == visit.TableId && b.DiningGroupId == visit.DiningGroupId &&
                b.SettledAtUtc == null && b.SplitAtUtc == null).OrderByDescending(b => b.CreatedAtUtc)
                .Select(b => (Guid?)b.Id).FirstOrDefaultAsync();
        }
        if (visit.TableId != table.Id) throw new UnauthorizedAccessException("This session belongs to another table.");
        var accepted = visit.AcceptedAtUtc != null || visit.BillId != null && await db.Orders.AnyAsync(o => o.RestaurantId == visit.RestaurantId &&
            o.TableBillId == visit.BillId && (o.Status == "Accepted" || o.Status == "Preparing" || o.Status == "Ready" || o.Status == "Served"));
        if (accepted && visit.AcceptedAtUtc == null) visit.AcceptedAtUtc = Now;
        await db.SaveChangesAsync();
        if (ordering)
        {
            var subscription = new SubscriptionService(db, Microsoft.Extensions.Logging.Abstractions.NullLogger<SubscriptionService>.Instance);
            if (!await subscription.HasCapabilityAsync(visit.RestaurantId, Tablo.Api.Constants.Capabilities.QrOrdering))
                throw new ServiceConflictException("QR ordering is currently unavailable. Ask your waiter for help.");
            if (visit.ClosedAtUtc != null || visit.BillRequestedAtUtc != null)
                throw new ServiceConflictException("Ordering is closed for this party. You can still view your bill.");
            if (!accepted && Now >= session.ExpiresAtUtc)
                throw new ServiceConflictException("The three-minute ordering window has ended. Ask your waiter for a new party code.");
            if (visit.BillId != null && await db.TableBills.AnyAsync(b => b.Id == visit.BillId && b.RestaurantId == visit.RestaurantId &&
                (b.SettledAtUtc != null || b.SplitAtUtc != null || b.PaymentRevision != null)))
                throw new ServiceConflictException("Ordering is closed because billing has started.");
        }
        return (visit, session, accepted);
    }

    public async Task<object> ReviewAsync(string qr, string token)
    {
        var (visit, session, accepted) = await RequireAsync(qr, token, false);
        var billing = new BillingService(db);
        var family = await db.TableBills.AsNoTracking().Include(b => b.Orders).ThenInclude(o => o.OrderItems)
            .Where(b => b.RestaurantId == visit.RestaurantId && visit.BillId != null &&
                (b.Id == visit.BillId || b.ParentBillId == visit.BillId) && b.SplitAtUtc == null).ToListAsync();
        var bills = new List<BillDto>();
        foreach (var bill in family)
        {
            var view = bill.SettledAtUtc == null ? await billing.ViewAsync(bill) :
                await billing.ReceiptAsync(visit.RestaurantId, bill.Id);
            if (view.Status == "Settled") { view.PaidAmount = view.TotalAmount; view.RemainingAmount = 0; }
            bills.Add(view);
        }
        // Once a bill exists, even a null (legacy) snapshot takes precedence over current settings.
        var profile = BillingProfile.Read(family.Count > 0 ? family[0].BillingProfileSnapshot :
            await db.RestaurantSettings.AsNoTracking().Where(s => s.RestaurantId == visit.RestaurantId)
                .Select(s => s.BillingProfileJson).SingleOrDefaultAsync());
        var googleReviewUrl = await db.Restaurants.AsNoTracking().Where(r => r.Id == visit.RestaurantId)
            .Select(r => r.GoogleReviewUrl).SingleOrDefaultAsync();
        return new { visit.GuestCount, visit.DiningGroupId, session.ExpiresAtUtc, accepted, googleReviewUrl,
            restaurantFeedback = await new RestaurantFeedback(db, clock).Prompt(visit),
            pricing = new { profile.Mode, profile.Rate, profile.ItemRates },
            orderingClosed = visit.ClosedAtUtc != null || visit.BillRequestedAtUtc != null ||
                family.Any(b => b.SettledAtUtc != null || b.PaymentRevision != null || b.ParentBillId != null),
            bills };
    }

    public async Task RequestBillAsync(string qr, string token)
    {
        var (visit, _, _) = await RequireAsync(qr, token, false);
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, visit.RestaurantId, visit.TableId);
        await db.Entry(visit).ReloadAsync();
        if (visit.BillId == null) throw new ServiceConflictException("Place an order before requesting a bill.");
        if (visit.ClosedAtUtc == null)
        {
            visit.BillRequestedAtUtc ??= Now;
            if (!await db.ServiceRequests.AnyAsync(r => r.RestaurantId == visit.RestaurantId && r.TableId == visit.TableId &&
                r.DiningGroupId == visit.DiningGroupId && r.Type == "RequestBill" && (r.Status == "Pending" || r.Status == "Acknowledged")))
                db.ServiceRequests.Add(new ServiceRequest { Id = Guid.NewGuid(), RestaurantId = visit.RestaurantId,
                    TableId = visit.TableId, DiningGroupId = visit.DiningGroupId, Type = "RequestBill", CreatedAt = Now, UpdatedAt = Now });
            await db.SaveChangesAsync();
        }
        if (tx != null) await tx.CommitAsync();
    }

    private async Task RetireExpiredAsync(Guid tenant, Guid table)
    {
        var cutoff = Now.AddMinutes(-3);
        var expired = await db.CustomerVisits.Where(v => v.RestaurantId == tenant && v.TableId == table &&
            v.BillId == null && v.ClosedAtUtc == null && v.CreatedAtUtc <= cutoff &&
            !db.CustomerVisitSessions.Any(s => s.VisitId == v.Id && s.ExpiresAtUtc > Now)).ToListAsync();
        foreach (var visit in expired)
        {
            var hasOrders = await db.Orders.AnyAsync(o => o.RestaurantId == tenant && o.TableId == table &&
                o.DiningGroupId == visit.DiningGroupId && o.TableBillId != null);
            if (hasOrders) continue;
            visit.ClosedAtUtc = Now;
            if (visit.DiningGroupId != null)
            {
                var group = await db.DiningGroups.SingleAsync(g => g.Id == visit.DiningGroupId && g.RestaurantId == tenant);
                if (group.CreatedByEmployeeId == null) group.ClosedAtUtc = Now;
            }
        }
        await db.SaveChangesAsync();
    }

    public static async Task RetireSettledAsync(ApplicationDbContext db, TableBill bill)
    {
        if (bill.TableId == null) return;
        if (await db.TableBills.AnyAsync(b => b.RestaurantId == bill.RestaurantId && b.TableId == bill.TableId &&
            b.DiningGroupId == bill.DiningGroupId && b.Id != bill.Id && b.SettledAtUtc == null && b.SplitAtUtc == null)) return;
        if (await db.Orders.AnyAsync(o => o.RestaurantId == bill.RestaurantId && o.TableId == bill.TableId &&
            o.DiningGroupId == bill.DiningGroupId && o.Status != "Served" && o.Status != "Cancelled" && o.Status != "Rejected")) return;
        var visits = await db.CustomerVisits.Where(v => v.RestaurantId == bill.RestaurantId &&
            v.TableId == bill.TableId && v.DiningGroupId == bill.DiningGroupId && v.ClosedAtUtc == null).ToListAsync();
        foreach (var visit in visits) visit.ClosedAtUtc = DateTime.UtcNow;
        if (bill.DiningGroupId != null)
        {
            var group = await db.DiningGroups.SingleOrDefaultAsync(g => g.Id == bill.DiningGroupId && g.RestaurantId == bill.RestaurantId);
            if (group != null) group.ClosedAtUtc = DateTime.UtcNow;
        }
    }
}
