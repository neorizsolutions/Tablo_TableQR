using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Microsoft.AspNetCore.SignalR;
using Tablo.Api.Hubs;

namespace Tablo.Api.Services;

public class BillingService(ApplicationDbContext db, IHubContext<OrderHub>? hub = null, ILogger<BillingService>? logger = null)
{
    public async Task<BillDto> ReceiptAsync(Guid restaurantId, Guid billId)
    {
        var row = await db.TableBills.AsNoTracking()
            .Where(b => b.RestaurantId == restaurantId && b.Id == billId && b.SettledAtUtc != null)
            .Select(b => new { b.ReceiptJson, b.BillNumber, b.BillSequenceNumber, b.SettledByEmployeeId })
            .SingleOrDefaultAsync();
        if (row?.ReceiptJson == null) throw new KeyNotFoundException("Receipt not found.");
        var dto = JsonSerializer.Deserialize<BillDto>(row.ReceiptJson)
            ?? throw new InvalidOperationException("Receipt snapshot is invalid.");
        await HydrateSettledBillMetadataAsync(db, restaurantId, dto, row.BillNumber, row.BillSequenceNumber, row.SettledByEmployeeId);
        return dto;
    }
    internal static bool Chargeable(Order o) => o.Status is not ("Cancelled" or "Rejected");

    internal static async Task RequireActorAsync(ApplicationDbContext db, Guid restaurantId, Guid actorId)
    {
        if (restaurantId == Guid.Empty || actorId == Guid.Empty || !await db.Employees.AnyAsync(e =>
            e.Id == actorId && e.RestaurantId == restaurantId && !e.IsDeleted && e.IsActive &&
            (e.Role.Name == "Admin" || e.Role.Name == "Owner" || e.Role.Name == "Cashier" || e.Role.Name == "Waiter" || e.Role.Name == "Kitchen")))
            throw new UnauthorizedAccessException("An active restaurant billing account is required.");
    }

    internal static async Task<TableBill> AttachAsync(ApplicationDbContext db, RestaurantTable table, Order order, string? newProfile = null)
    {
        if (order.TableBillId.HasValue)
        {
            var attached = await db.TableBills.SingleAsync(b => b.Id == order.TableBillId && b.RestaurantId == table.RestaurantId && b.TableId == table.Id);
            if (attached.SettledAtUtc.HasValue) throw new ServiceConflictException("A settled order cannot accept more items.");
            if (attached.SplitAtUtc != null) throw new ServiceConflictException("This bill has been split. Start a new order.");
            if (attached.PaymentRevision != null) throw new ServiceConflictException("This bill is frozen because payments have started.");
            return attached;
        }
        var bill = db.TableBills.Local.FirstOrDefault(b => b.TableId == table.Id && b.RestaurantId == table.RestaurantId && b.DiningGroupId == order.DiningGroupId && b.SettledAtUtc == null && b.SplitAtUtc == null && b.PaymentRevision == null && b.ParentBillId == null)
            ?? await db.TableBills.SingleOrDefaultAsync(b => b.TableId == table.Id && b.RestaurantId == table.RestaurantId && b.DiningGroupId == order.DiningGroupId && b.SettledAtUtc == null && b.SplitAtUtc == null && b.PaymentRevision == null && b.ParentBillId == null);
        if (bill == null)
        {
            var (billSeq, billNum) = await AllocateBillNumberAsync(db, table.RestaurantId);
            bill = new TableBill
            {
                RestaurantId = table.RestaurantId,
                TableId = table.Id,
                TableNumberSnapshot = table.TableNumber,
                DiningGroupId = order.DiningGroupId,
                GroupLabelSnapshot = order.GroupLabel,
                BillSequenceNumber = billSeq,
                BillingProfileSnapshot = newProfile,
                BillNumber = newProfile == null ? billNum : BillingProfile.Read(newProfile).Number(billSeq)
            };
            db.TableBills.Add(bill);
        }
        order.TableBill = bill;
        order.TableBillId = bill.Id;
        return bill;
    }

    public async Task<IReadOnlyList<ServiceTableDto>> ListServiceTablesAsync(Guid restaurantId)
    {
        var tables = await db.RestaurantTables.AsNoTracking().Where(t => t.RestaurantId == restaurantId)
            .OrderBy(t => t.TableNumber).Select(t => new { t.Id, t.TableNumber, t.IsActive }).ToListAsync();
        var activeOrders = await db.Orders.AsNoTracking()
            .Where(o => o.RestaurantId == restaurantId && o.TableId != null && o.OrderChannel == "DineIn"
                && o.Status != "Served" && o.Status != "Cancelled" && o.Status != "Rejected")
            .GroupBy(o => o.TableId!.Value).Select(g => new { TableId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.TableId, g => g.Count);
        var openBills = await db.TableBills.AsNoTracking().Include(b => b.Orders).ThenInclude(o => o.OrderItems)
            .AsSplitQuery()
            .Where(b => b.RestaurantId == restaurantId && b.TableId != null && b.OrderChannel == "DineIn"
                && b.SettledAtUtc == null && b.SplitAtUtc == null).ToListAsync();
        var billGroups = openBills.Select(b => new { TableId = b.TableId!.Value, Bill = Project(b) })
            .Where(b => b.Bill.TotalAmount > 0).ToLookup(b => b.TableId, b => b.Bill);

        return tables.Select(t =>
        {
            var activeCount = activeOrders.GetValueOrDefault(t.Id);
            var bills = billGroups[t.Id];
            var readyBills = bills.Where(b => b.CanSettle).ToList();
            var readyGroups = readyBills
                .Select(b => new BillReadyGroupDto(b.DiningGroupId, b.GroupLabel))
                .Distinct().OrderBy(g => g.GroupLabel).ToList();
            var readyDetails = readyBills
                .GroupBy(b => new { b.DiningGroupId, b.GroupLabel })
                .Select(grp =>
                {
                    var first = grp.First();
                    var totalAmount = grp.Sum(b => b.TotalAmount);
                    var remainingAmount = grp.Sum(b => b.RemainingAmount);
                    var orderCount = grp.Sum(b => b.Orders.Count(o => !string.Equals(o.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) && !string.Equals(o.Status, "Rejected", StringComparison.OrdinalIgnoreCase)));
                    var itemCount = grp.Sum(b => b.Orders.Where(o => !string.Equals(o.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) && !string.Equals(o.Status, "Rejected", StringComparison.OrdinalIgnoreCase)).SelectMany(o => o.Items).Where(i => !i.IsCancelled).Sum(i => Math.Max(0, i.Quantity - i.CancelledQuantity)));
                    return new BillReadyDetailDto(
                        grp.Key.DiningGroupId,
                        grp.Key.GroupLabel,
                        first.BillNumber ?? string.Empty,
                        totalAmount,
                        remainingAmount,
                        orderCount,
                        itemCount,
                        grp.Key.DiningGroupId.HasValue || !string.IsNullOrWhiteSpace(grp.Key.GroupLabel));
                })
                .OrderBy(d => d.GroupLabel)
                .ToList();
            var status = readyGroups.Count > 0 ? "Bill Ready" : activeCount > 0 || bills.Any() ? "Occupied" : "Available";
            return new ServiceTableDto(t.Id, t.TableNumber, t.IsActive, status, activeCount, readyGroups, readyDetails);
        }).ToList();
    }

    public async Task<IReadOnlyList<RecentSettledBillDto>> ListRecentSettledBillsAsync(Guid restaurantId, int limit = 6)
    {
        var bills = await db.TableBills.AsNoTracking()
            .Where(b => b.RestaurantId == restaurantId && b.SettledAtUtc != null && b.TableId != null && b.OrderChannel == "DineIn")
            .OrderByDescending(b => b.SettledAtUtc)
            .Take(Math.Clamp(limit, 1, 20))
            .Select(b => new RecentSettledBillDto(
                b.Id,
                b.BillNumber ?? $"BILL-{b.BillSequenceNumber:D4}",
                b.TableId,
                b.TableNumberSnapshot,
                b.GroupLabelSnapshot,
                b.TotalAmount,
                b.PaymentMethod ?? "Cash",
                b.SettledAtUtc!.Value))
            .ToListAsync();

        return bills;
    }

    public async Task<TableBillReviewDto> ReviewAsync(Guid restaurantId, Guid tableId, Guid? groupId=null)
    {
        var table = await db.RestaurantTables.AsNoTracking().SingleOrDefaultAsync(t => t.Id == tableId && t.RestaurantId == restaurantId)
            ?? throw new KeyNotFoundException("Table not found.");
        var open = await db.TableBills.AsNoTracking().Include(b => b.Orders).ThenInclude(o => o.OrderItems)
            .Where(b => b.RestaurantId == restaurantId && b.TableId == tableId && b.DiningGroupId == groupId && b.SettledAtUtc == null && b.SplitAtUtc == null).OrderBy(b=>b.CreatedAtUtc).ThenBy(b=>b.Id).ToListAsync();
        var projected = new List<BillDto>();
        foreach(var b in open) projected.Add(await ViewAsync(b));
        var receipts = await db.TableBills.AsNoTracking().Where(b => b.RestaurantId == restaurantId && b.TableId == tableId && b.DiningGroupId == groupId && b.SettledAtUtc != null)
            .OrderByDescending(b => b.SettledAtUtc).Take(10).ToListAsync();
        return new TableBillReviewDto
        {
            TableId = tableId, TableNumber = table.TableNumber, OpenBill = projected.FirstOrDefault(), OpenBills=projected,
            UnbilledActiveOrderCount = await db.Orders.CountAsync(o => o.RestaurantId == restaurantId && o.TableId == tableId && o.DiningGroupId == groupId && o.TableBillId == null
                && o.Status != "Served" && o.Status != "Cancelled" && o.Status != "Rejected"),
            RecentSettlements = receipts.Select(b => JsonSerializer.Deserialize<BillDto>(b.ReceiptJson!)!).ToList()
        };
    }

    public async Task<BillDto> GetBillAsync(Guid restaurantId, Guid billId)
    {
        var bill = await db.TableBills.AsNoTracking()
            .Include(b => b.Orders).ThenInclude(o => o.OrderItems)
            .SingleOrDefaultAsync(b => b.RestaurantId == restaurantId && b.Id == billId && b.SplitAtUtc == null)
            ?? throw new KeyNotFoundException("Bill not found.");

        if (bill.SettledAtUtc.HasValue && !string.IsNullOrWhiteSpace(bill.ReceiptJson))
        {
            var settled = JsonSerializer.Deserialize<BillDto>(bill.ReceiptJson)
                ?? throw new InvalidOperationException("Receipt snapshot is invalid.");
            if (settled.Status == "Settled")
            {
                settled.PaidAmount = settled.TotalAmount;
                settled.RemainingAmount = 0;
            }
            await HydrateSettledBillMetadataAsync(db, restaurantId, settled, bill.BillNumber, bill.BillSequenceNumber, bill.SettledByEmployeeId);
            return settled;
        }

        return await ViewAsync(bill);
    }

    public async Task<BillDto> OpenAsync(Guid restaurantId, Guid tableId, Guid actorId, Guid? groupId=null)
    {
        await RequireActorAsync(db, restaurantId, actorId);
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        await TableOrderTransaction.LockAsync(db, restaurantId, tableId);
        var table = await db.RestaurantTables.SingleOrDefaultAsync(t => t.Id == tableId && t.RestaurantId == restaurantId)
            ?? throw new KeyNotFoundException("Table not found.");
        var active = await db.Orders.Where(o => o.RestaurantId == restaurantId && o.TableId == tableId && o.DiningGroupId==groupId && o.TableBillId == null
            && o.Status != "Served" && o.Status != "Cancelled" && o.Status != "Rejected").ToListAsync();
        foreach (var order in active) await AttachAsync(db, table, order);
        await db.SaveChangesAsync();
        var bill = await db.TableBills.Include(b => b.Orders).ThenInclude(o => o.OrderItems)
            .SingleOrDefaultAsync(b => b.RestaurantId == restaurantId && b.TableId == tableId && b.DiningGroupId==groupId && b.SettledAtUtc == null && b.SplitAtUtc==null && b.PaymentRevision==null && b.ParentBillId==null)
            ?? throw new ServiceConflictException("There are no active orders to start a bill for.");
        if (tx != null) await tx.CommitAsync();
        var dto = Project(bill);
        await PopulateRestaurantAsync(db, restaurantId, dto);
        return dto;
    }

    public async Task<BillDto> SettleAsync(Guid restaurantId, Guid billId, Guid actorId, SettleBillRequestDto request)
    {
        var billMeta = await db.TableBills.Where(b => b.Id == billId && b.RestaurantId == restaurantId)
            .Select(b => new { b.TableId, b.OrderChannel }).SingleOrDefaultAsync() ?? throw new KeyNotFoundException("Bill not found.");
        await RequireActorAsync(db, restaurantId, actorId);
        if (request.OperationId == Guid.Empty || string.IsNullOrWhiteSpace(request.ExpectedRevision) || request.PaymentMethod is not ("Cash" or "UPI" or "Card" or "MarketplaceCollected" or "Marketplace"))
            throw new ArgumentException("A valid operation ID, reviewed bill and payment method are required.");
        await using var tx = await TableOrderTransaction.BeginAsync(db);
        if (billMeta.TableId.HasValue)
        {
            await TableOrderTransaction.LockAsync(db, restaurantId, billMeta.TableId.Value);
        }
        await TableOrderTransaction.LockBillAsync(db, restaurantId, billId);
        var bill = await db.TableBills.Include(b => b.Orders).ThenInclude(o => o.OrderItems)
            .SingleAsync(b => b.Id == billId && b.RestaurantId == restaurantId);
        if(bill.TableId != billMeta.TableId) throw new ServiceConflictException("This bill moved. Refresh before paying.");
        var hash = Hash(JsonSerializer.Serialize(new { billId, actorId, request.ExpectedRevision, ExpectedTotal = Amount(request.ExpectedTotal), request.PaymentMethod }));
        if (bill.SettledAtUtc.HasValue)
        {
            if (bill.SettlementOperationId != request.OperationId || bill.SettlementHash != hash)
                throw new ServiceConflictException("This bill is already settled. Refresh its receipt.");
            return JsonSerializer.Deserialize<BillDto>(bill.ReceiptJson!)!;
        }
        BillingProfile.Read(bill.BillingProfileSnapshot).RequirePayment(request.PaymentMethod);
        if (await db.TableBills.AnyAsync(b => b.RestaurantId == restaurantId && b.SettlementOperationId == request.OperationId))
            throw new ServiceConflictException("This operation ID has already been used for another bill.");
        if (bill.PaymentRevision != null || await db.BillPayments.AnyAsync(p=>p.RestaurantId==restaurantId && p.TableBillId==billId))
            throw new ServiceConflictException("This bill has recorded payments. Use its remaining balance instead of full settlement.");
        // Do not settle an incomplete legacy attachment or food still being prepared.
        if (bill.TableId.HasValue && await db.Orders.AnyAsync(o => o.RestaurantId == restaurantId && o.TableId == bill.TableId.Value && o.DiningGroupId == bill.DiningGroupId && o.TableBillId == null
            && o.Status != "Served" && o.Status != "Cancelled" && o.Status != "Rejected"))
            throw new ServiceConflictException("Attach the table's active orders before settling.");
        if(bill.SplitAtUtc!=null) throw new ServiceConflictException("This bill has been split.");
        var reviewed = Project(bill);
        if (!reviewed.CanSettle)
        {
            bool hasHeld = bill.Orders.Where(Chargeable).Any(o => o.OrderItems.Any(i => !i.IsCancelled && (i.Quantity - i.CancelledQuantity) > 0 && i.ReleaseState == "Held"));
            bool isParcelLike = bill.OrderChannel is "ParcelTakeaway" or "CarParking" or "Delivery" || bill.Orders.Any(o => o.OrderChannel is "ParcelTakeaway" or "CarParking" or "Delivery" || o.IsScheduled);
            throw new ServiceConflictException(hasHeld ? "Cannot settle bill with unresolved held food items." : (isParcelLike ? "Parcel order cannot be settled in its current state." : "All chargeable orders must be ready or served before settlement."));
        }
        if (reviewed.Revision != request.ExpectedRevision || reviewed.TotalAmount != request.ExpectedTotal)
            throw new ServiceConflictException("The bill changed. Review the latest items and total before settling.");
        bill.SettledAtUtc = DateTime.UtcNow;
        bill.SettledByEmployeeId = actorId;
        bill.SettlementOperationId = request.OperationId;
        bill.SettlementHash = hash;
        bill.PaymentMethod = request.PaymentMethod;
        bill.PackagingCharge = reviewed.PackagingCharge;
        bill.Subtotal = reviewed.Subtotal;
        bill.Tax = reviewed.Tax;
        bill.Discount = reviewed.Discount;
        bill.TotalAmount = reviewed.TotalAmount;
        reviewed.Status = "Settled";
        reviewed.SettledAtUtc = bill.SettledAtUtc;
        reviewed.PaymentMethod = bill.PaymentMethod;
        reviewed.CanSettle = false;
        await PopulateRestaurantAsync(db, restaurantId, reviewed);
        reviewed.SettledByEmployeeId = actorId;
        reviewed.SettledByEmployeeName = await ResolveEmployeeNameAsync(db, restaurantId, actorId);
        bill.ReceiptJson = JsonSerializer.Serialize(reviewed);
        // Complete bill requests only; never mark a kitchen order served here.
        var requests = await OutstandingBillRequestsAsync(db,bill);
        foreach (var sr in requests) { sr.Status = "Completed"; sr.UpdatedAt = bill.SettledAtUtc.Value; }
        await new InventoryService(db).DeductForSettlementAsync(db, restaurantId, billId, actorId, request.OperationId);
        await CustomerVisitService.RetireSettledAsync(db, bill);
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        if (hub != null && (tx != null || !db.Database.IsRelational()))
        {
            foreach (var sr in requests)
            {
                var dto = new ServiceRequestDto { Id = sr.Id, RestaurantId = sr.RestaurantId, TableId = sr.TableId,
                    TableName = $"Table {bill.TableNumberSnapshot}", Type = sr.Type, Status = sr.Status,
                    CreatedAt = sr.CreatedAt, UpdatedAt = sr.UpdatedAt };
                try { await hub.Clients.Group($"restaurant_{restaurantId}").SendAsync("ServiceRequestUpdated", dto); }
                catch (Exception ex) { logger?.LogWarning(ex, "Settlement committed but request notification failed for {RequestId}", sr.Id); }
            }
        }
        return reviewed;
    }

    internal static async Task<List<ServiceRequest>> OutstandingBillRequestsAsync(ApplicationDbContext db, TableBill settling)
    {
        // The current settlement has not been saved yet. Ignore it explicitly and
        // retain the visit's request until every other payable bill is closed.
        if (await db.TableBills.AnyAsync(b => b.RestaurantId == settling.RestaurantId
            && b.TableId == settling.TableId && b.DiningGroupId == settling.DiningGroupId
            && b.Id != settling.Id && b.SettledAtUtc == null && b.SplitAtUtc == null)) return [];
        return await db.ServiceRequests.Where(s => s.RestaurantId == settling.RestaurantId
            && s.TableId == settling.TableId && s.DiningGroupId == settling.DiningGroupId
            && s.Type == "RequestBill" && (s.Status == "Pending" || s.Status == "Acknowledged")).ToListAsync();
    }

    public async Task<BillDto> ViewAsync(TableBill bill)
    {
        var view = Project(bill);
        var rawPayments = await db.BillPayments.AsNoTracking()
            .Where(p => p.RestaurantId == bill.RestaurantId && p.TableBillId == bill.Id)
            .OrderBy(p => p.CollectedAtUtc)
            .ThenBy(p => p.Id)
            .ToListAsync();
        var employeeIds = rawPayments.Select(p => p.ActorEmployeeId)
            .Concat(bill.SettledByEmployeeId.HasValue ? new[] { bill.SettledByEmployeeId.Value } : Array.Empty<Guid>())
            .Where(id => id != Guid.Empty)
            .Distinct()
            .ToList();
        var employeeNames = await ResolveEmployeeNamesAsync(db, bill.RestaurantId, employeeIds);
        view.Payments = rawPayments.Select(p => new BillPaymentDto(
            p.Id,
            p.Method,
            p.Amount,
            p.CollectedAtUtc,
            p.ActorEmployeeId,
            ResolveReceiptNumber(p.Id, p.ReceiptSequenceNumber, p.ReceiptNumber),
            employeeNames.GetValueOrDefault(p.ActorEmployeeId)
        )).ToList();
        if (bill.SettledByEmployeeId.HasValue && employeeNames.TryGetValue(bill.SettledByEmployeeId.Value, out var settledName))
        {
            view.SettledByEmployeeName = settledName;
        }
        view.PaidAmount = view.Payments.Sum(p => p.Amount);
        view.RemainingAmount = view.TotalAmount - view.PaidAmount;
        await PopulateRestaurantAsync(db, bill.RestaurantId, view);
        return view;
    }

    internal static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static string Amount(decimal value) => value.ToString("G29", CultureInfo.InvariantCulture);

    internal static int NumericCodeFromGuid(Guid id)
    {
        var hash = SHA256.HashData(id.ToByteArray());
        uint val = BitConverter.ToUInt32(hash, 0);
        return (int)(val % 900000u) + 100000;
    }

    internal static bool HasNumericSuffix(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return false;
        var trimmed = value.Trim();
        int dash = trimmed.LastIndexOf('-');
        if (dash >= 0 && dash < trimmed.Length - 1)
        {
            var suffix = trimmed[(dash + 1)..];
            return suffix.Length > 0 && suffix.All(char.IsDigit);
        }
        return trimmed.All(char.IsDigit);
    }

    public static string FormatBillNumber(int sequenceNumber) => $"BILL-{sequenceNumber:D4}";
    public static string FormatBillNumber(Guid billId) => $"BILL-{NumericCodeFromGuid(billId)}";
    public static string FormatReceiptNumber(int sequenceNumber) => $"RCPT-{sequenceNumber:D4}";
    public static string FormatReceiptNumber(Guid paymentOrBillId) => $"RCPT-{NumericCodeFromGuid(paymentOrBillId)}";

    public static string ResolveBillNumber(TableBill bill) =>
        HasNumericSuffix(bill.BillNumber)
            ? bill.BillNumber!
            : (bill.BillSequenceNumber > 0 ? FormatBillNumber(bill.BillSequenceNumber) : FormatBillNumber(bill.Id));

    internal static string ResolveReceiptNumber(Guid paymentOrBillId, int receiptSequenceNumber, string? receiptNumber) =>
        HasNumericSuffix(receiptNumber)
            ? receiptNumber!
            : (receiptSequenceNumber > 0 ? FormatReceiptNumber(receiptSequenceNumber) : FormatReceiptNumber(paymentOrBillId));

    internal static async Task<(int SequenceNumber, string FormattedNumber)> AllocateBillNumberAsync(ApplicationDbContext db, Guid restaurantId)
    {
        int seq;
        if (db.Database.IsRelational())
        {
            var result = await db.Database.SqlQueryRaw<int>(
                """
                INSERT INTO "RestaurantOrderSequences" ("RestaurantId", "NextOrderNumber", "NextBillNumber", "NextReceiptNumber")
                VALUES ({0}, 1, 2, 1)
                ON CONFLICT ("RestaurantId")
                DO UPDATE SET "NextBillNumber" = "RestaurantOrderSequences"."NextBillNumber" + 1
                RETURNING "NextBillNumber"
                """, restaurantId).ToListAsync();
            seq = result.Single() - 1;
        }
        else
        {
            var dbMax = await db.TableBills.Where(b => b.RestaurantId == restaurantId)
                .Select(b => (int?)b.BillSequenceNumber).MaxAsync() ?? 0;
            var localMax = db.TableBills.Local.Where(b => b.RestaurantId == restaurantId)
                .Select(b => b.BillSequenceNumber).DefaultIfEmpty(0).Max();
            seq = Math.Max(dbMax, localMax) + 1;
        }
        return (seq, FormatBillNumber(seq));
    }

    internal static async Task<(int SequenceNumber, string FormattedNumber)> AllocateReceiptNumberAsync(ApplicationDbContext db, Guid restaurantId)
    {
        int seq;
        if (db.Database.IsRelational())
        {
            var result = await db.Database.SqlQueryRaw<int>(
                """
                INSERT INTO "RestaurantOrderSequences" ("RestaurantId", "NextOrderNumber", "NextBillNumber", "NextReceiptNumber")
                VALUES ({0}, 1, 1, 2)
                ON CONFLICT ("RestaurantId")
                DO UPDATE SET "NextReceiptNumber" = "RestaurantOrderSequences"."NextReceiptNumber" + 1
                RETURNING "NextReceiptNumber"
                """, restaurantId).ToListAsync();
            seq = result.Single() - 1;
        }
        else
        {
            var dbMax = await db.BillPayments.Where(p => p.RestaurantId == restaurantId)
                .Select(p => (int?)p.ReceiptSequenceNumber).MaxAsync() ?? 0;
            var localMax = db.BillPayments.Local.Where(p => p.RestaurantId == restaurantId)
                .Select(p => p.ReceiptSequenceNumber).DefaultIfEmpty(0).Max();
            seq = Math.Max(dbMax, localMax) + 1;
        }
        return (seq, FormatReceiptNumber(seq));
    }

    internal static string FormatEmployeeName(string? firstName, string? lastName, string? email)
    {
        var full = $"{firstName} {lastName}".Trim();
        if (!string.IsNullOrWhiteSpace(full)) return full;
        return SanitizeOptionalDetail(email) ?? "Staff";
    }

    internal static async Task<Dictionary<Guid, string>> ResolveEmployeeNamesAsync(ApplicationDbContext db, Guid restaurantId, IEnumerable<Guid> employeeIds)
    {
        var ids = employeeIds.Where(id => id != Guid.Empty).Distinct().ToList();
        if (ids.Count == 0) return new();

        var dbRows = await db.Employees.AsNoTracking()
            .Where(e => e.RestaurantId == restaurantId && ids.Contains(e.Id))
            .Select(e => new { e.Id, e.FirstName, e.LastName, e.Email })
            .ToListAsync();
        var map = dbRows.ToDictionary(e => e.Id, e => FormatEmployeeName(e.FirstName, e.LastName, e.Email));
        foreach (var e in db.Employees.Local.Where(e => e.RestaurantId == restaurantId && ids.Contains(e.Id)))
        {
            map.TryAdd(e.Id, FormatEmployeeName(e.FirstName, e.LastName, e.Email));
        }
        return map;
    }

    internal static async Task<string?> ResolveEmployeeNameAsync(ApplicationDbContext db, Guid restaurantId, Guid? employeeId)
    {
        if (!employeeId.HasValue || employeeId.Value == Guid.Empty) return null;
        var map = await ResolveEmployeeNamesAsync(db, restaurantId, [employeeId.Value]);
        return map.GetValueOrDefault(employeeId.Value);
    }

    internal static async Task HydrateSettledBillMetadataAsync(
        ApplicationDbContext db,
        Guid restaurantId,
        BillDto dto,
        string? entityBillNumber,
        int entityBillSequenceNumber,
        Guid? entitySettledById)
    {
        if (HasNumericSuffix(entityBillNumber))
        {
            if (string.IsNullOrWhiteSpace(dto.BillNumber) || !HasNumericSuffix(dto.BillNumber))
                dto.BillNumber = entityBillNumber;
        }
        else if (entityBillSequenceNumber > 0)
        {
            if (string.IsNullOrWhiteSpace(dto.BillNumber) || !HasNumericSuffix(dto.BillNumber))
                dto.BillNumber = FormatBillNumber(entityBillSequenceNumber);
        }
        else if (!string.IsNullOrWhiteSpace(dto.BillNumber) && !HasNumericSuffix(dto.BillNumber))
        {
            dto.BillNumber = FormatBillNumber(dto.Id);
        }

        var settledEmpId = dto.SettledByEmployeeId ?? entitySettledById;
        var actorIds = (dto.Payments ?? []).Select(p => p.ActorEmployeeId).Where(id => id != Guid.Empty).ToList();
        if (settledEmpId.HasValue && settledEmpId.Value != Guid.Empty) actorIds.Add(settledEmpId.Value);
        var employeeNames = await ResolveEmployeeNamesAsync(db, restaurantId, actorIds);

        if (string.IsNullOrWhiteSpace(dto.SettledByEmployeeName) && settledEmpId.HasValue && employeeNames.TryGetValue(settledEmpId.Value, out var name))
        {
            dto.SettledByEmployeeName = name;
        }

        if (dto.Payments != null && dto.Payments.Count > 0)
        {
            var paymentEntities = await db.BillPayments.AsNoTracking()
                .Where(p => p.RestaurantId == restaurantId && p.TableBillId == dto.Id)
                .Select(p => new { p.Id, p.ReceiptSequenceNumber, p.ReceiptNumber })
                .ToDictionaryAsync(p => p.Id);

            dto.Payments = dto.Payments.Select(p =>
            {
                var rcpt = p.ReceiptNumber;
                if (!HasNumericSuffix(rcpt))
                {
                    rcpt = paymentEntities.TryGetValue(p.Id, out var pe)
                        ? ResolveReceiptNumber(p.Id, pe.ReceiptSequenceNumber, pe.ReceiptNumber)
                        : FormatReceiptNumber(p.Id);
                }
                var empName = !string.IsNullOrWhiteSpace(p.ActorEmployeeName)
                    ? p.ActorEmployeeName
                    : employeeNames.GetValueOrDefault(p.ActorEmployeeId);
                return p with { ReceiptNumber = rcpt, ActorEmployeeName = empName };
            }).ToList();
        }
    }

    internal static string? SanitizeOptionalDetail(string? value)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed) || string.Equals(trimmed, "Not Provided", StringComparison.OrdinalIgnoreCase))
            return null;
        return trimmed;
    }

    internal static decimal CalculateRoundOff(BillDto bill) => Math.Round(
        bill.TotalAmount - (bill.Subtotal - bill.Discount + bill.Tax + bill.PackagingCharge + (bill.LeftoverPackingCharge ?? 0m)),
        2,
        MidpointRounding.AwayFromZero);

    internal static void ApplyRestaurantDetails(BillDto dto, Restaurant? restaurant)
    {
        if (string.IsNullOrWhiteSpace(dto.BillNumber)) dto.BillNumber = FormatBillNumber(dto.Id);
        dto.RoundOff = CalculateRoundOff(dto);
        if (restaurant == null) return;
        dto.RestaurantName = SanitizeOptionalDetail(restaurant.Name) ?? restaurant.Name;
        dto.RestaurantAddress = SanitizeOptionalDetail(restaurant.Address);
        dto.RestaurantContactPhone = dto.HideContact ? null : SanitizeOptionalDetail(restaurant.ContactPhone);
        dto.RestaurantContactEmail = dto.HideContact ? null : SanitizeOptionalDetail(restaurant.ContactEmail);
        dto.RestaurantGstin = SanitizeOptionalDetail(restaurant.Gstin);
    }

    internal static async Task PopulateRestaurantAsync(ApplicationDbContext db, Guid restaurantId, BillDto dto)
    {
        var restaurant = await db.Restaurants.AsNoTracking().SingleOrDefaultAsync(r => r.Id == restaurantId);
        ApplyRestaurantDetails(dto, restaurant);
    }

    internal static BillDto Project(TableBill bill)
    {
        var profile = BillingProfile.Read(bill.BillingProfileSnapshot);
        var billNumber = ResolveBillNumber(bill);
        if(bill.AllocationJson!=null)
        {
            var allocation=JsonSerializer.Deserialize<BillDto>(bill.AllocationJson)!;
            allocation.Id=bill.Id;allocation.TableNumber=bill.TableNumberSnapshot;allocation.DiningGroupId=bill.DiningGroupId;allocation.GroupLabel=bill.GroupLabelSnapshot;allocation.ParentBillId=bill.ParentBillId;
            allocation.Status=bill.SettledAtUtc==null?"Open":"Settled";allocation.SettledAtUtc=bill.SettledAtUtc;allocation.PaymentMethod=bill.PaymentMethod;
            allocation.BillNumber = HasNumericSuffix(bill.BillNumber) || bill.BillSequenceNumber > 0 || !HasNumericSuffix(allocation.BillNumber)
                ? billNumber
                : allocation.BillNumber;
            allocation.RoundOff = CalculateRoundOff(allocation);
            return allocation;
        }
        var orders = bill.Orders.OrderBy(o => o.CreatedAt).ThenBy(o => o.Id).ToList();
        var chargeable = orders.Where(Chargeable).ToList();
        bool isParcel = bill.OrderChannel == "ParcelTakeaway" || bill.OrderChannel == "CarParking" || bill.Orders.Any(o => o.OrderChannel == "ParcelTakeaway" || o.OrderChannel == "CarParking" || o.IsScheduled);
        bool hasUnresolvedHeldFood = chargeable.Any(o => o.OrderItems.Any(i => !i.IsCancelled && (i.Quantity - i.CancelledQuantity) > 0 && i.ReleaseState == "Held"));
        bool canSettle = orders.Count > 0 && !hasUnresolvedHeldFood && (isParcel 
            ? chargeable.All(o => o.Status != "Cancelled" && o.Status != "Rejected")
            : chargeable.All(o => o.Status == "Served"));

        decimal subtotal = chargeable.Sum(o => o.Subtotal);
        decimal tax = chargeable.Sum(o => o.Tax);
        decimal discount = chargeable.Sum(o => o.Discount);
        decimal packagingCharge = bill.OrderChannel is "ParcelTakeaway" or "CarParking" or "Delivery"
            ? bill.PackagingCharge
            : (bill.PackagingCharge > 0m ? bill.PackagingCharge : chargeable.Sum(o => o.PackagingCharge));
        decimal totalAmount = chargeable.Sum(o => o.TotalAmount) + bill.LeftoverPackingCharge;
        decimal roundOff = Math.Round(totalAmount - (subtotal - discount + tax + packagingCharge + bill.LeftoverPackingCharge), 2, MidpointRounding.AwayFromZero);

        var result = new BillDto
        {
            Id = bill.Id, BillNumber = billNumber, DiningGroupId=bill.DiningGroupId, GroupLabel=bill.GroupLabelSnapshot, ParentBillId=bill.ParentBillId, TableNumber = bill.TableNumberSnapshot, CreatedAtUtc = bill.CreatedAtUtc,
            Status = bill.SettledAtUtc == null ? "Open" : "Settled", SettledAtUtc = bill.SettledAtUtc, PaymentMethod = bill.PaymentMethod,
            OrderChannel = bill.OrderChannel ?? "DineIn",
            DailyTokenNumber = bill.DailyTokenNumber,
            BusinessDate = bill.BusinessDate,
            PackagingCharge = packagingCharge,
            LeftoverPackingCharge = bill.LeftoverPackingCharge,
            VehiclePlate = bill.VehiclePlate,
            ParkingBay = bill.ParkingBay,
            PackagingChargeModeSnapshot = bill.PackagingChargeModeSnapshot,
            PackagingRateSnapshot = bill.PackagingRateSnapshot,
            PackagingWaiverReason = bill.PackagingWaiverReason,
            PackagingWaivedBy = bill.PackagingWaivedBy,
            IsPackagingWaived = bill.IsPackagingWaived,
            // PostgreSQL stores microseconds/numeric scale; canonicalize so tracked and reloaded values agree.
            Revision = Hash(JsonSerializer.Serialize(orders.Select(o => new { o.Id, o.Status, UpdatedAtMicroseconds = o.UpdatedAt.Ticks / 10,
                Subtotal = Amount(o.Subtotal), PackagingCharge = Amount(o.PackagingCharge), Tax = Amount(o.Tax), Discount = Amount(o.Discount), Total = Amount(o.TotalAmount),
                Items = o.OrderItems.OrderBy(i => i.Id).Select(i => new { i.Id, i.Quantity, UnitPrice = Amount(i.UnitPrice), i.ItemNameSnapshot, i.ReleaseState, i.CancelledQuantity, i.IsCancelled, i.PackingIntent }) }))),
            Subtotal = subtotal,
            Tax = tax,
            Discount = discount,
            RoundOff = roundOff,
            TotalAmount = totalAmount,
            CanSettle = canSettle,
            Orders = orders.Select(o => new BillOrderDto { Id = o.Id, OrderNumber = o.OrderNumber, Status = o.Status, TotalAmount = o.TotalAmount,
                Items = o.OrderItems.OrderBy(i => i.Id).Select(i => new OrderItemDto {
                    Id = i.Id,
                    MenuItemId = i.MenuItemId,
                    Name = i.ItemNameSnapshot,
                    ItemNameSnapshot = i.ItemNameSnapshot,
                    Quantity = i.Quantity,
                    UnitPrice = i.UnitPrice,
                    SpecialInstructions = i.SpecialInstructions,
                    ReleaseState = i.ReleaseState,
                    CourseName = i.CourseName,
                    FiredAtUtc = i.FiredAtUtc,
                    ModifiersJson = i.ModifiersJson,
                    IsRefill = i.IsRefill,
                    OriginalOrderItemId = i.OriginalOrderItemId,
                    RefillCount = i.RefillCount,
                    CancelledQuantity = i.CancelledQuantity,
                    IsCancelled = i.IsCancelled
                }).ToList() }).ToList()
        };
        profile.ApplyTo(result);
        return result;
    }
}
