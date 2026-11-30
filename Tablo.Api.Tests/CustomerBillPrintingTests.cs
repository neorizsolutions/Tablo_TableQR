using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Tablo.Api.Attributes;
using Tablo.Api.Constants;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class CustomerBillPrintingTests : IDisposable
{
    private readonly ApplicationDbContext db = new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseInMemoryDatabase("CustomerBillPrint_" + Guid.NewGuid()).Options);
    private readonly Guid restaurantId = Guid.NewGuid();
    private readonly Guid adminId = Guid.NewGuid();
    private readonly Guid cashierId = Guid.NewGuid();
    private readonly Guid waiterId = Guid.NewGuid();
    private readonly RestaurantTable table;

    public CustomerBillPrintingTests()
    {
        var adminRole = new Role { Id = Guid.NewGuid(), Name = "Admin" };
        var cashierRole = new Role { Id = Guid.NewGuid(), Name = "Cashier" };
        var waiterRole = new Role { Id = Guid.NewGuid(), Name = "Waiter" };
        db.Roles.AddRange(adminRole, cashierRole, waiterRole);

        db.Restaurants.Add(new Restaurant
        {
            Id = restaurantId,
            Name = "Spice Garden Kitchen",
            Address = "14 MG Road, Bengaluru 560001",
            ContactPhone = "+91 80 4123 4567",
            ContactEmail = "accounts@spicegarden.in",
            Gstin = "29AABCS1429B1Z5"
        });

        table = new RestaurantTable
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableNumber = 4,
            QRToken = "table-4-qr"
        };
        db.RestaurantTables.Add(table);

        db.Employees.AddRange(
            new Employee { Id = adminId, RestaurantId = restaurantId, RoleId = adminRole.Id, IsActive = true, Email = "admin@spice.test" },
            new Employee { Id = cashierId, RestaurantId = restaurantId, RoleId = cashierRole.Id, IsActive = true, Email = "cashier@spice.test" },
            new Employee { Id = waiterId, RestaurantId = restaurantId, RoleId = waiterRole.Id, IsActive = true, Email = "waiter@spice.test" }
        );
        db.SaveChanges();
    }

    public void Dispose() => db.Dispose();

    [Fact]
    public async Task ViewAndGetBill_IncludeRestaurantDetailsGstinAndSanitizePlaceholder()
    {
        var restaurant = await db.Restaurants.SingleAsync(r => r.Id == restaurantId);
        restaurant.Address = "Not Provided";
        var group = new DiningGroup { Id = Guid.NewGuid(), RestaurantId = restaurantId, TableId = table.Id, Label = "1" };
        db.DiningGroups.Add(group);

        var bill = new TableBill
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableId = table.Id,
            TableNumberSnapshot = 4,
            DiningGroupId = group.Id,
            GroupLabelSnapshot = "1",
            CreatedAtUtc = new DateTime(2026, 11, 29, 13, 15, 0, DateTimeKind.Utc),
            LeftoverPackingCharge = 15m
        };
        db.TableBills.Add(bill);

        var order = new Order
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableId = table.Id,
            DiningGroupId = group.Id,
            GroupLabel = "1",
            TableBillId = bill.Id,
            OrderNumber = 104,
            Status = "Served",
            Subtotal = 900m,
            Tax = 45m,
            Discount = 50m,
            PackagingCharge = 25m,
            TotalAmount = 920m,
            OrderItems =
            [
                new OrderItem { Id = Guid.NewGuid(), ItemNameSnapshot = "Paneer Tikka", Quantity = 2, UnitPrice = 300m },
                new OrderItem { Id = Guid.NewGuid(), ItemNameSnapshot = "Butter Naan", Quantity = 3, UnitPrice = 100m }
            ]
        };
        db.Orders.Add(order);
        db.BillPayments.Add(new BillPayment
        {
            RestaurantId = restaurantId,
            TableBillId = bill.Id,
            ActorEmployeeId = cashierId,
            OperationId = Guid.NewGuid(),
            Method = "Cash",
            Amount = 168m,
            CollectedAtUtc = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        var loaded = await new BillingService(db).GetBillAsync(restaurantId, bill.Id);
        Assert.Equal(BillingService.FormatBillNumber(bill.Id), loaded.BillNumber);
        Assert.Equal("Spice Garden Kitchen", loaded.RestaurantName);
        Assert.Null(loaded.RestaurantAddress);
        Assert.Equal("+91 80 4123 4567", loaded.RestaurantContactPhone);
        Assert.Equal("accounts@spicegarden.in", loaded.RestaurantContactEmail);
        Assert.Equal("29AABCS1429B1Z5", loaded.RestaurantGstin);
        Assert.Equal(4, loaded.TableNumber);
        Assert.Equal("1", loaded.GroupLabel);
        Assert.Equal(new DateTime(2026, 11, 29, 13, 15, 0, DateTimeKind.Utc), loaded.CreatedAtUtc);
        Assert.Equal(900m, loaded.Subtotal);
        Assert.Equal(50m, loaded.Discount);
        Assert.Equal(45m, loaded.Tax);
        Assert.Equal(25m, loaded.PackagingCharge);
        Assert.Equal(15m, loaded.LeftoverPackingCharge);
        Assert.Equal(0m, loaded.RoundOff);
        Assert.Equal(935m, loaded.TotalAmount);
        Assert.Equal(168m, loaded.PaidAmount);
        Assert.Equal(767m, loaded.RemainingAmount);
    }

    [Fact]
    public async Task PartialThenFinalPayment_AndFullSettle_PersistRestaurantDetailsInReceiptSnapshot()
    {
        var bill = new TableBill
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableId = table.Id,
            TableNumberSnapshot = 4,
            GroupLabelSnapshot = "A"
        };
        db.TableBills.Add(bill);
        db.Orders.Add(new Order
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableId = table.Id,
            TableBillId = bill.Id,
            Status = "Served",
            Subtotal = 500m,
            Tax = 25m,
            TotalAmount = 525m,
            OrderItems = [new OrderItem { Id = Guid.NewGuid(), ItemNameSnapshot = "Biryani", Quantity = 2, UnitPrice = 250m }]
        });
        await db.SaveChangesAsync();

        var payService = new BillPaymentService(db);
        await payService.RecordAsync(restaurantId, cashierId, bill.Id, new RecordBillPayment(Guid.NewGuid(), "Cash", 200m, null, 525m));
        await payService.RecordAsync(restaurantId, cashierId, bill.Id, new RecordBillPayment(Guid.NewGuid(), "UPI", 325m, null, 325m));

        var receipt = await new BillingService(db).ReceiptAsync(restaurantId, bill.Id);
        Assert.Equal("Mixed", receipt.PaymentMethod);
        Assert.Equal("Spice Garden Kitchen", receipt.RestaurantName);
        Assert.Equal("14 MG Road, Bengaluru 560001", receipt.RestaurantAddress);
        Assert.Equal("+91 80 4123 4567", receipt.RestaurantContactPhone);
        Assert.Equal("accounts@spicegarden.in", receipt.RestaurantContactEmail);
        Assert.Equal("29AABCS1429B1Z5", receipt.RestaurantGstin);
        Assert.Equal(BillingService.FormatBillNumber(bill.Id), receipt.BillNumber);
        Assert.Equal(0m, receipt.RemainingAmount);
        Assert.Equal(525m, receipt.PaidAmount);

        var secondBill = new TableBill { Id = Guid.NewGuid(), RestaurantId = restaurantId, TableId = table.Id, TableNumberSnapshot = 4 };
        db.TableBills.Add(secondBill);
        db.Orders.Add(new Order
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableId = table.Id,
            TableBillId = secondBill.Id,
            Status = "Served",
            Subtotal = 200m,
            Tax = 10m,
            TotalAmount = 210m,
            OrderItems = [new OrderItem { Id = Guid.NewGuid(), ItemNameSnapshot = "Tea", Quantity = 2, UnitPrice = 100m }]
        });
        await db.SaveChangesAsync();

        var view2 = await new BillingService(db).GetBillAsync(restaurantId, secondBill.Id);
        var settled2 = await new BillingService(db).SettleAsync(restaurantId, secondBill.Id, adminId, new SettleBillRequestDto
        {
            OperationId = Guid.NewGuid(),
            ExpectedRevision = view2.Revision,
            ExpectedTotal = view2.TotalAmount,
            PaymentMethod = "Card"
        });
        Assert.Equal("29AABCS1429B1Z5", settled2.RestaurantGstin);
        Assert.Equal("14 MG Road, Bengaluru 560001", settled2.RestaurantAddress);
        Assert.Equal(BillingService.FormatBillNumber(secondBill.Id), settled2.BillNumber);
    }

    [Fact]
    public async Task HistoricalReceiptSnapshot_RemainsIntactAfterRestaurantProfileChanges()
    {
        var legacyDto = new BillDto
        {
            Id = Guid.NewGuid(),
            TableNumber = 4,
            Status = "Settled",
            RestaurantName = "Legacy Bistro",
            Subtotal = 400m,
            Tax = 20m,
            TotalAmount = 420m,
            PaymentMethod = "Cash",
            Orders = [new BillOrderDto { Id = Guid.NewGuid(), OrderNumber = 1, Status = "Served", Items = [new OrderItemDto { Id = Guid.NewGuid(), Name = "Soup", Quantity = 2, UnitPrice = 200m }] }]
        };
        var settledBill = new TableBill
        {
            Id = legacyDto.Id,
            RestaurantId = restaurantId,
            TableId = table.Id,
            TableNumberSnapshot = 4,
            SettledAtUtc = DateTime.UtcNow.AddDays(-1),
            TotalAmount = 420m,
            ReceiptJson = JsonSerializer.Serialize(legacyDto)
        };
        db.TableBills.Add(settledBill);
        await db.SaveChangesAsync();

        var restaurant = await db.Restaurants.SingleAsync(r => r.Id == restaurantId);
        restaurant.Name = "Renamed Bistro";
        restaurant.Gstin = "29NEWGSTIN00001";
        await db.SaveChangesAsync();

        var billing = new BillingService(db);
        var fromReceipt = await billing.ReceiptAsync(restaurantId, settledBill.Id);
        var fromGetBill = await billing.GetBillAsync(restaurantId, settledBill.Id);
        Assert.Equal("Legacy Bistro", fromReceipt.RestaurantName);
        Assert.Null(fromReceipt.RestaurantGstin);
        Assert.Null(fromReceipt.BillNumber);
        Assert.Equal("Legacy Bistro", fromGetBill.RestaurantName);
        Assert.Null(fromGetBill.RestaurantGstin);
        Assert.Equal(420m, fromGetBill.PaidAmount);
        Assert.Equal(0m, fromGetBill.RemainingAmount);
    }

    [Fact]
    public async Task RoundOffAndSplitBills_ReconcileAndCarryRestaurantDetails()
    {
        var bill = new TableBill { Id = Guid.NewGuid(), RestaurantId = restaurantId, TableId = table.Id, TableNumberSnapshot = 4 };
        db.TableBills.Add(bill);
        db.Orders.Add(new Order
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableId = table.Id,
            TableBillId = bill.Id,
            Status = "Served",
            Subtotal = 190m,
            Tax = 9.5m,
            Discount = 0m,
            PackagingCharge = 0m,
            TotalAmount = 200m,
            OrderItems = [new OrderItem { Id = Guid.NewGuid(), ItemNameSnapshot = "Curry", Quantity = 1, UnitPrice = 190m }]
        });
        await db.SaveChangesAsync();

        var billing = new BillingService(db);
        var open = await billing.GetBillAsync(restaurantId, bill.Id);
        Assert.Equal(0.50m, open.RoundOff);
        Assert.Equal(open.TotalAmount, open.Subtotal - open.Discount + open.Tax + open.PackagingCharge + open.RoundOff);

        var splitBill = new TableBill { Id = Guid.NewGuid(), RestaurantId = restaurantId, TableId = table.Id, TableNumberSnapshot = 4 };
        db.TableBills.Add(splitBill);
        db.Orders.Add(new Order
        {
            Id = Guid.NewGuid(),
            RestaurantId = restaurantId,
            TableId = table.Id,
            TableBillId = splitBill.Id,
            Status = "Served",
            Subtotal = 190m,
            Tax = 10m,
            Discount = 0m,
            PackagingCharge = 0m,
            TotalAmount = 200m,
            OrderItems = [new OrderItem { Id = Guid.NewGuid(), ItemNameSnapshot = "Curry", Quantity = 1, UnitPrice = 190m }]
        });
        await db.SaveChangesAsync();

        var openSplit = await billing.GetBillAsync(restaurantId, splitBill.Id);
        var split = await new FloorOperationsService(db).SplitAsync(restaurantId, cashierId, splitBill.Id,
            new SplitBillRequest(Guid.NewGuid(), openSplit.Revision, [100m, 100m], null));
        Assert.Equal(2, split.Count);
        Assert.All(split, share =>
        {
            Assert.StartsWith("BILL-", share.BillNumber);
            Assert.Equal("Spice Garden Kitchen", share.RestaurantName);
            Assert.Equal("29AABCS1429B1Z5", share.RestaurantGstin);
        });
    }

    [Fact]
    public async Task HttpEndpoints_GetBill_UpiQr_AndProfileUpdate_EnforceTenantAndRoles()
    {
        using var host = new ServiceDeskTestHost();
        await host.SeedAsync();
        Guid cashierActor = Guid.NewGuid();
        Guid kitchenActor = Guid.NewGuid();
        Guid foreignAdmin = Guid.NewGuid();
        Guid foreignRestaurant = Guid.NewGuid();
        Guid billId = Guid.NewGuid();

        using (var scope = host.Services.CreateScope())
        {
            var scopedDb = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var cashierRole = await scopedDb.Roles.SingleAsync(r => r.Name == "Cashier");
            var kitchenRole = await scopedDb.Roles.SingleAsync(r => r.Name == "Kitchen");
            var adminRole = await scopedDb.Roles.SingleAsync(r => r.Name == "Admin");
            var plan = await scopedDb.Plans.FirstAsync();
            plan.FeaturesJson = JsonSerializer.Serialize(new[]
            {
                Capabilities.QrOrdering, Capabilities.DynamicUpiQr, Capabilities.StandardBilling, Capabilities.DiningGroups
            });

            var restaurant = await scopedDb.Restaurants.SingleAsync(r => r.Id == host.Restaurant);
            restaurant.Name = "Hotel Royal Plaza";
            restaurant.Address = "Station Road, Pune";
            restaurant.ContactPhone = "+91 20 5555 0199";
            restaurant.Gstin = "27AABCH9999K1Z2";

            scopedDb.Restaurants.Add(new Restaurant { Id = foreignRestaurant, Name = "Other Hotel", ContactEmail = "other@example.test" });
            scopedDb.Employees.AddRange(
                new Employee { Id = cashierActor, RestaurantId = host.Restaurant, RoleId = cashierRole.Id, IsActive = true, Email = "cashier@auth.test" },
                new Employee { Id = kitchenActor, RestaurantId = host.Restaurant, RoleId = kitchenRole.Id, IsActive = true, Email = "kitchen@auth.test" },
                new Employee { Id = foreignAdmin, RestaurantId = foreignRestaurant, RoleId = adminRole.Id, IsActive = true, Email = "foreign@auth.test" });

            scopedDb.Subscriptions.Add(new Subscription
            {
                RestaurantId = host.Restaurant,
                PlanId = plan.Id,
                Status = SubscriptionStatus.Active,
                StartDateUtc = DateTime.UtcNow.AddDays(-1),
                EndDateUtc = DateTime.UtcNow.AddYears(1)
            });
            scopedDb.RestaurantSettings.Add(new RestaurantSettings
            {
                RestaurantId = host.Restaurant,
                UpiQrEnabled = true,
                UpiVpa = "royalplaza@okhdfcbank",
                UpiPayeeName = ""
            });

            var tableId = await scopedDb.RestaurantTables.Where(t => t.RestaurantId == host.Restaurant).Select(t => t.Id).FirstAsync();
            var group = new DiningGroup { Id = Guid.NewGuid(), RestaurantId = host.Restaurant, TableId = tableId, Label = "2" };
            scopedDb.DiningGroups.Add(group);
            scopedDb.TableBills.Add(new TableBill
            {
                Id = billId,
                RestaurantId = host.Restaurant,
                TableId = tableId,
                TableNumberSnapshot = 1,
                DiningGroupId = group.Id,
                GroupLabelSnapshot = "2"
            });
            scopedDb.Orders.Add(new Order
            {
                Id = Guid.NewGuid(),
                RestaurantId = host.Restaurant,
                TableId = tableId,
                DiningGroupId = group.Id,
                GroupLabel = "2",
                TableBillId = billId,
                Status = "Served",
                Subtotal = 1000m,
                Tax = 0m,
                TotalAmount = 1000m,
                OrderItems = [new OrderItem { Id = Guid.NewGuid(), ItemNameSnapshot = "Family Platter", Quantity = 2, UnitPrice = 500m }]
            });
            scopedDb.BillPayments.Add(new BillPayment
            {
                RestaurantId = host.Restaurant,
                TableBillId = billId,
                ActorEmployeeId = cashierActor,
                OperationId = Guid.NewGuid(),
                Method = "Cash",
                Amount = 233m,
                CollectedAtUtc = DateTime.UtcNow
            });
            await scopedDb.SaveChangesAsync();
        }

        using var client = host.CreateClient();

        // Cashier can fetch single authoritative bill and remaining-balance UPI QR
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Cashier", host.Restaurant, cashierActor));
        var billResp = await client.GetAsync($"/api/restaurants/{host.Restaurant}/service-desk/bills/{billId}");
        Assert.Equal(HttpStatusCode.OK, billResp.StatusCode);
        var billJson = await billResp.Content.ReadFromJsonAsync<BillDto>();
        Assert.NotNull(billJson);
        Assert.Equal(767m, billJson!.RemainingAmount);
        Assert.Equal("Hotel Royal Plaza", billJson.RestaurantName);
        Assert.Equal("27AABCH9999K1Z2", billJson.RestaurantGstin);
        Assert.Equal("2", billJson.GroupLabel);

        var qrResp = await client.GetAsync($"/api/restaurants/{host.Restaurant}/parcel/bills/{billId}/upi-qr");
        Assert.Equal(HttpStatusCode.OK, qrResp.StatusCode);
        var qrJson = await qrResp.Content.ReadFromJsonAsync<UpiQrResponseDto>();
        Assert.NotNull(qrJson);
        Assert.Equal(767m, qrJson!.Amount);
        Assert.Equal(767m, qrJson.RemainingBalance);
        Assert.Equal("royalplaza@okhdfcbank", qrJson.PayeeVpa);
        Assert.Equal("Hotel Royal Plaza", qrJson.PayeeName);
        Assert.Contains("am=767.00", qrJson.UpiUri);
        Assert.Matches(@"^BILL-\d{4,}$", qrJson.Reference);
        Assert.Matches(@"^BILL-\d{4,}$", BillingService.FormatBillNumber(billId));
        Assert.Matches(@"^BILL-\d{4,}$", billJson.BillNumber!);

        // Cashier cannot modify restaurant profile/GSTIN
        var cashierProfileResp = await client.PutAsJsonAsync($"/api/restaurants/{host.Restaurant}/settings/profile", new UpdateRestaurantProfileDto
        {
            RestaurantGstin = "27NEWVALUE1111A"
        });
        Assert.Equal(HttpStatusCode.Forbidden, cashierProfileResp.StatusCode);

        // Kitchen cannot fetch bill
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Kitchen", host.Restaurant, kitchenActor));
        var kitchenResp = await client.GetAsync($"/api/restaurants/{host.Restaurant}/service-desk/bills/{billId}");
        Assert.Equal(HttpStatusCode.Forbidden, kitchenResp.StatusCode);

        // Foreign tenant Admin cannot fetch bill or UPI QR
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Admin", foreignRestaurant, foreignAdmin));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync($"/api/restaurants/{host.Restaurant}/service-desk/bills/{billId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync($"/api/restaurants/{host.Restaurant}/parcel/bills/{billId}/upi-qr")).StatusCode);

        // Restaurant Admin can update profile & GSTIN and see updated values on bill
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", host.Token("Admin", host.Restaurant, host.AdminActor));
        var updateResp = await client.PutAsJsonAsync($"/api/restaurants/{host.Restaurant}/settings/profile", new UpdateRestaurantProfileDto
        {
            RestaurantName = "Hotel Royal Plaza Suites",
            RestaurantAddress = "22 FC Road, Pune",
            RestaurantContactPhone = "+91 20 6666 7777",
            RestaurantContactEmail = "desk@royalplaza.in",
            RestaurantGstin = "27AABCH8888L1Z9"
        });
        Assert.Equal(HttpStatusCode.OK, updateResp.StatusCode);

        var refreshedBill = await client.GetFromJsonAsync<BillDto>($"/api/restaurants/{host.Restaurant}/service-desk/bills/{billId}");
        Assert.Equal("Hotel Royal Plaza Suites", refreshedBill!.RestaurantName);
        Assert.Equal("22 FC Road, Pune", refreshedBill.RestaurantAddress);
        Assert.Equal("27AABCH8888L1Z9", refreshedBill.RestaurantGstin);
    }

    [SkippablePgFact]
    public async Task RealPostgres17_MigrateAndPrintFlow_PersistsGstinProfileAndBalance()
    {
        var adminConn = Environment.GetEnvironmentVariable("TABLO_LOCAL_PG_TEST_CONNECTION");
        if (string.IsNullOrWhiteSpace(adminConn)) return;

        var builder = new NpgsqlConnectionStringBuilder(adminConn) { Pooling = false };
        var dbName = "tablo_billprint_pg_" + Guid.NewGuid().ToString("N")[..12];

        await using (var admin = new NpgsqlConnection(builder.ConnectionString))
        {
            await admin.OpenAsync();
            await using var cmd = new NpgsqlCommand($"CREATE DATABASE \"{dbName}\"", admin);
            await cmd.ExecuteNonQueryAsync();
        }

        try
        {
            builder.Database = dbName;
            var pgOptions = new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(builder.ConnectionString).Options;
            await using var pgDb = new ApplicationDbContext(pgOptions);
            await pgDb.Database.MigrateAsync();

            var cashierRole = new Role { Id = Guid.NewGuid(), Name = "Cashier" };
            var adminRole = new Role { Id = Guid.NewGuid(), Name = "Admin" };
            var rId = Guid.NewGuid();
            var cId = Guid.NewGuid();
            var t = new RestaurantTable { Id = Guid.NewGuid(), RestaurantId = rId, TableNumber = 4, QRToken = "pg-qr-4" };
            var g = new DiningGroup { Id = Guid.NewGuid(), RestaurantId = rId, TableId = t.Id, Label = "1" };
            var plan = new Plan
            {
                Id = Guid.NewGuid(),
                Code = "premium-pg",
                Name = "Premium",
                FeaturesJson = JsonSerializer.Serialize(new[] { Capabilities.DynamicUpiQr, Capabilities.StandardBilling, Capabilities.DiningGroups })
            };
            pgDb.Roles.AddRange(cashierRole, adminRole);
            pgDb.Plans.Add(plan);
            var cat = new Category { Id = Guid.NewGuid(), RestaurantId = rId, Name = "South Indian" };
            var dosa = new MenuItem { Id = Guid.NewGuid(), RestaurantId = rId, CategoryId = cat.Id, Name = "Masala Dosa", Price = 210m, IsAvailable = true };
            pgDb.Categories.Add(cat);
            pgDb.MenuItems.Add(dosa);
            pgDb.Restaurants.Add(new Restaurant
            {
                Id = rId,
                Name = "Hotel City",
                Address = "Not Provided",
                ContactPhone = "Not Provided",
                ContactEmail = "city@hotel.test"
            });
            pgDb.Subscriptions.Add(new Subscription { RestaurantId = rId, PlanId = plan.Id, Status = SubscriptionStatus.Active });
            pgDb.RestaurantTables.Add(t);
            pgDb.DiningGroups.Add(g);
            pgDb.Employees.Add(new Employee { Id = cId, RestaurantId = rId, RoleId = cashierRole.Id, IsActive = true, Email = "cashier@pg.test" });
            await pgDb.SaveChangesAsync();

            var settingsSvc = new SettingsService(pgDb, new SubscriptionService(pgDb, Microsoft.Extensions.Logging.Abstractions.NullLogger<SubscriptionService>.Instance));
            await settingsSvc.UpdateRestaurantProfileAsync(rId, new UpdateRestaurantProfileDto
            {
                RestaurantName = "Hotel City Grand",
                RestaurantAddress = "42 MG Road, Pune",
                RestaurantContactPhone = "+91 20 9999 0000",
                RestaurantContactEmail = "accounts@hotelcity.in",
                RestaurantGstin = "27AABCH1234F1Z5"
            });

            var bill = new TableBill
            {
                Id = Guid.NewGuid(),
                RestaurantId = rId,
                TableId = t.Id,
                TableNumberSnapshot = 4,
                DiningGroupId = g.Id,
                GroupLabelSnapshot = "1"
            };
            pgDb.TableBills.Add(bill);
            pgDb.Orders.Add(new Order
            {
                Id = Guid.NewGuid(),
                RestaurantId = rId,
                TableId = t.Id,
                DiningGroupId = g.Id,
                GroupLabel = "1",
                TableBillId = bill.Id,
                OrderNumber = 1,
                Status = "Served",
                Subtotal = 840m,
                Tax = 42m,
                TotalAmount = 882m,
                OrderItems = [new OrderItem { Id = Guid.NewGuid(), MenuItemId = dosa.Id, ItemNameSnapshot = "Masala Dosa", Quantity = 4, UnitPrice = 210m }]
            });
            await pgDb.SaveChangesAsync();

            await new BillPaymentService(pgDb).RecordAsync(rId, cId, bill.Id, new RecordBillPayment(Guid.NewGuid(), "Cash", 115m, null, 882m));

            var loaded = await new BillingService(pgDb).GetBillAsync(rId, bill.Id);
            Assert.Equal("Hotel City Grand", loaded.RestaurantName);
            Assert.Equal("42 MG Road, Pune", loaded.RestaurantAddress);
            Assert.Equal("27AABCH1234F1Z5", loaded.RestaurantGstin);
            Assert.Equal("1", loaded.GroupLabel);
            Assert.Equal(767m, loaded.RemainingAmount);
        }
        finally
        {
            await using var admin = new NpgsqlConnection(new NpgsqlConnectionStringBuilder(adminConn) { Pooling = false }.ConnectionString);
            await admin.OpenAsync();
            await using (var term = new NpgsqlCommand($"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='{dbName}';", admin))
                await term.ExecuteNonQueryAsync();
            await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{dbName}\"", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }
}

public sealed class SkippablePgFactAttribute : FactAttribute
{
    public SkippablePgFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("TABLO_LOCAL_PG_TEST_CONNECTION")))
            Skip = "Set TABLO_LOCAL_PG_TEST_CONNECTION to run PostgreSQL 17 migration round-trip test.";
    }
}
