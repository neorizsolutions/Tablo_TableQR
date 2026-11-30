using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class PaymentReportTests : IDisposable
{
    private readonly ApplicationDbContext db = new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private readonly Guid tenant = Guid.NewGuid();
    private readonly Guid table = Guid.NewGuid();
    private TableBill Add(decimal total, string method, string? at, Guid? restaurant = null)
    {
        var b = new TableBill { RestaurantId = restaurant ?? tenant, TableId = table,
            TableNumberSnapshot = 4, TotalAmount = total, PaymentMethod = method,
            SettledAtUtc = at == null ? null : DateTime.Parse(at).ToUniversalTime() };
        b.ReceiptJson = JsonSerializer.Serialize(new BillDto { Id = b.Id, Status = "Settled", TotalAmount = total,
            TableNumber = 4, SettledAtUtc = b.SettledAtUtc, PaymentMethod = method });
        db.TableBills.Add(b); db.SaveChanges(); return b;
    }

    [Fact]
    public async Task SummaryAndHistory_UseSettlementDayInIndiaAndExcludeOpenAndForeignBills()
    {
        Add(100, "Cash", "2026-11-02T18:30:00Z");
        Add(20, "UPI", "2026-11-03T18:29:59Z");
        Add(0, "Card", "2026-11-03T10:00:00Z");
        Add(999, "Cash", "2026-11-02T18:29:59Z");
        Add(999, "Cash", "2026-11-03T18:30:00Z");
        Add(999, "Cash", null);
        Add(999, "Cash", "2026-11-03T10:00:00Z", Guid.NewGuid());
        var report = await new PaymentReportService(db).GetAsync(tenant, new PaymentReportFilter {
            StartDate = new(2026,11,3), EndDate = new(2026,11,3), PageSize = 2 });
        Assert.Equal(120, report.TotalCollected);
        Assert.Equal(100, report.Cash); Assert.Equal(20, report.UPI); Assert.Equal(0, report.Card);
        Assert.Equal(3, report.TotalCount); Assert.Equal(2, report.Items.Count); Assert.Equal(2, report.TotalPages);
        Assert.True(report.Items[0].SettledAtUtc >= report.Items[1].SettledAtUtc);
    }

    [Fact]
    public async Task FiltersAndExport_ReconcileAndKeepStablePagination()
    {
        for(var i=0;i<3;i++) Add(10+i, "UPI", "2026-11-03T10:00:00Z");
        Add(50,"Cash","2026-11-03T10:00:00Z");
        var service = new PaymentReportService(db);
        var filter = new PaymentReportFilter { TableId=table, PaymentMethod="UPI", PageSize=2 };
        var first = await service.GetAsync(tenant, filter);
        filter.Page=2;
        var second = await service.GetAsync(tenant, filter);
        Assert.Equal(33, first.TotalCollected); Assert.Equal(33, second.TotalCollected);
        Assert.Empty(first.Items.Select(x=>x.Id).Intersect(second.Items.Select(x=>x.Id)));
        using var stream = new MemoryStream(await service.ExportAsync(tenant, filter));
        using var workbook = new XLWorkbook(stream);
        Assert.Equal(4, workbook.Worksheet("Payments").LastRowUsed()!.RowNumber());
        Assert.Equal(33, workbook.Worksheet("Payments").RowsUsed().Skip(1).Sum(r => r.Cell(6).GetValue<decimal>()));
        filter.TableId=Guid.NewGuid();
        Assert.Equal(0, (await service.GetAsync(tenant, filter)).TotalCount);
    }

    [Fact]
    public async Task RejectsInvalidFiltersAndOversizedExport()
    {
        var service = new PaymentReportService(db);
        await Assert.ThrowsAsync<ArgumentException>(()=>service.GetAsync(tenant,new() { StartDate=new(2026,11,4), EndDate=new(2026,11,3) }));
        await Assert.ThrowsAsync<ArgumentException>(()=>service.GetAsync(tenant,new() { PaymentMethod="Crypto" }));
        await Assert.ThrowsAsync<ArgumentException>(()=>service.GetAsync(Guid.Empty,new()));
        await Assert.ThrowsAsync<ArgumentException>(()=>service.GetAsync(tenant,new() { Page=0 }));
        db.TableBills.AddRange(Enumerable.Range(0, PaymentReportService.ExportLimit+1).Select(_=>new TableBill {
            RestaurantId=tenant, TableId=table, SettledAtUtc=DateTime.UtcNow, PaymentMethod="Cash" }));
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ArgumentException>(()=>service.ExportAsync(tenant,new()));
    }

    [Fact]
    public async Task ReceiptLookup_IsTenantScopedAndUsesSnapshotRatherThanCurrentBillValues()
    {
        var bill=Add(42,"Card","2026-11-03T10:00:00Z");
        bill.TotalAmount=999; await db.SaveChangesAsync();
        var service=new BillingService(db);
        Assert.Equal(42,(await service.ReceiptAsync(tenant,bill.Id)).TotalAmount);
        await Assert.ThrowsAsync<KeyNotFoundException>(()=>service.ReceiptAsync(Guid.NewGuid(),bill.Id));
        var open=Add(1,"Cash",null);
        await Assert.ThrowsAsync<KeyNotFoundException>(()=>service.ReceiptAsync(tenant,open.Id));
    }

    [Fact]
    public async Task TopItemAmounts_ArePreTaxWithoutInventedFivePercent()
    {
        db.Orders.Add(new Order { RestaurantId=tenant, TableId=table, Status="Served", TotalAmount=3,
            OrderItems=[new OrderItem { ItemNameSnapshot="Coffee", Quantity=1, UnitPrice=3 }] });
        await db.SaveChangesAsync();
        Assert.Equal(3,(await new ReportService(db).GetTopItemsAsync(tenant,null,null,null,null)).Single().Revenue);
    }
    public void Dispose()=>db.Dispose();

    [Fact]
    public async Task LedgerCollections_IncludePartialPaymentsAndNeverDoubleCountFinalSettlement()
    {
        var bill=Add(105,"Mixed","2026-11-04T10:00:00Z");
        db.BillPayments.AddRange(new BillPayment{RestaurantId=tenant,TableBillId=bill.Id,TableIdSnapshot=table,TableNumberSnapshot=4,Method="Cash",Amount=40,CollectedAtUtc=DateTime.Parse("2026-11-03T10:00:00Z").ToUniversalTime()},
            new BillPayment{RestaurantId=tenant,TableBillId=bill.Id,TableIdSnapshot=table,TableNumberSnapshot=4,Method="UPI",Amount=65,CollectedAtUtc=DateTime.Parse("2026-11-04T10:00:00Z").ToUniversalTime()});
        await db.SaveChangesAsync();var service=new PaymentReportService(db);
        var first=await service.GetAsync(tenant,new(){StartDate=new(2026,11,3),EndDate=new(2026,11,3)});
        Assert.Equal(40,first.TotalCollected);Assert.Equal(40,first.Cash);Assert.Equal(0,first.UPI);
        var all=await service.GetAsync(tenant,new());Assert.Equal(105,all.TotalCollected);Assert.Equal(2,all.TotalCount);Assert.Equal(1,all.SettledBillCount);
        Assert.All(all.Items,p=>Assert.Equal(bill.Id,p.BillId));
    }

    [Fact]
    public async Task PaymentReports_AndExcelExport_UseNormalReceiptNumbersAndEmployeeNames_WithoutRawGuids()
    {
        var role = new Role { Id = Guid.NewGuid(), Name = "Cashier" };
        var cashierId = Guid.NewGuid();
        db.Restaurants.Add(new Restaurant { Id = tenant, Name = "City Hotel", ContactEmail = "city@example.test" });
        db.Roles.Add(role);
        db.Employees.Add(new Employee
        {
            Id = cashierId,
            RestaurantId = tenant,
            RoleId = role.Id,
            FirstName = "Asha",
            LastName = "Menon",
            Email = "asha@city.test",
            IsActive = true
        });
        var bill = new TableBill
        {
            Id = Guid.NewGuid(),
            RestaurantId = tenant,
            TableId = table,
            TableNumberSnapshot = 4,
            BillSequenceNumber = 1,
            BillNumber = "BILL-0001",
            TotalAmount = 441m,
            PaymentMethod = "Mixed",
            SettledByEmployeeId = cashierId,
            SettledAtUtc = DateTime.Parse("2026-11-29T10:56:29Z").ToUniversalTime()
        };
        bill.ReceiptJson = JsonSerializer.Serialize(new BillDto
        {
            Id = bill.Id,
            Status = "Settled",
            TotalAmount = 441m,
            TableNumber = 4,
            SettledAtUtc = bill.SettledAtUtc,
            SettledByEmployeeId = cashierId,
            PaymentMethod = "Mixed"
        });
        db.TableBills.Add(bill);
        db.BillPayments.AddRange(
            new BillPayment
            {
                RestaurantId = tenant,
                TableBillId = bill.Id,
                TableIdSnapshot = table,
                TableNumberSnapshot = 4,
                ReceiptSequenceNumber = 5,
                ReceiptNumber = "RCPT-0005",
                ActorEmployeeId = cashierId,
                OperationId = Guid.NewGuid(),
                Method = "Cash",
                Amount = 400m,
                CollectedAtUtc = DateTime.Parse("2026-11-29T10:56:29Z").ToUniversalTime()
            },
            new BillPayment
            {
                RestaurantId = tenant,
                TableBillId = bill.Id,
                TableIdSnapshot = table,
                TableNumberSnapshot = 4,
                ReceiptSequenceNumber = 6,
                ReceiptNumber = "RCPT-0006",
                ActorEmployeeId = cashierId,
                OperationId = Guid.NewGuid(),
                Method = "UPI",
                Amount = 41m,
                CollectedAtUtc = DateTime.Parse("2026-11-29T10:56:30Z").ToUniversalTime()
            });
        await db.SaveChangesAsync();

        var service = new PaymentReportService(db);
        var report = await service.GetAsync(tenant, new PaymentReportFilter());
        Assert.Equal(2, report.Items.Count);
        Assert.All(report.Items, row =>
        {
            Assert.Matches(@"^RCPT-\d{4,}$", row.ReceiptNumber);
            Assert.Equal("BILL-0001", row.BillNumber);
            Assert.Equal("Asha Menon", row.SettledByEmployeeName);
        });

        using var stream = new MemoryStream(await service.ExportAsync(tenant, new PaymentReportFilter()));
        using var workbook = new XLWorkbook(stream);
        var sheet = workbook.Worksheet("Payments");
        Assert.Equal("Receipt", sheet.Cell(1, 1).GetString());
        Assert.Equal("Recorded employee", sheet.Cell(1, 4).GetString());
        Assert.Equal("RCPT-0006", sheet.Cell(2, 1).GetString());
        Assert.Equal("Asha Menon", sheet.Cell(2, 4).GetString());
        Assert.Equal(441m, sheet.RowsUsed().Skip(1).Sum(r => r.Cell(6).GetValue<decimal>()));

        var hydratedReceipt = await new BillingService(db).ReceiptAsync(tenant, bill.Id);
        Assert.Equal("BILL-0001", hydratedReceipt.BillNumber);
        Assert.Equal("Asha Menon", hydratedReceipt.SettledByEmployeeName);
    }
}
