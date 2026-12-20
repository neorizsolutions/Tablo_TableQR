using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Npgsql;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Hubs;
using Tablo.Api.Repositories;
using Tablo.Api.Services;
using Xunit;

namespace Tablo.Api.Tests;

public class OrderWorkflowTests
{
    [BillingPostgresFact]
    public Task SeparateCookingNotesReachQrAndStaffOrderLines() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var orders = Orders(db);
        List<OrderItemRequestDto> Portions() => [
            new() { MenuItemId = s.Item1, Quantity = 1, SpecialInstructions = " Mild " },
            new() { MenuItemId = s.Item1, Quantity = 1, SpecialInstructions = "Spicy, no onion" }
        ];
        var qr = await orders.CreateOrderAsync(new() { QRToken = s.QRToken, Items = Portions() });
        var staff = await new StaffOrderingService(db, orders).SubmitAsync(s.Restaurant, s.Actor,
            new() { OperationId = Guid.NewGuid(), TableId = s.Table, Items = Portions() });
        db.ChangeTracker.Clear();
        foreach (var id in new[] { qr.OrderId, staff.OrderId })
        {
            var view = await orders.GetOrderByIdAsync(s.Restaurant, id);
            Assert.Equal(210m, view.TotalAmount);
            Assert.Equal(new[] { "Mild", "Spicy, no onion" }, view.Items.Select(i => i.SpecialInstructions).OrderBy(n => n));
        }
    });

    [BillingPostgresFact]
    public Task WaiterOptInOnlyAppliesToNewOrders() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var orders = Orders(db);
        var waiter = await db.Employees.SingleAsync(e => e.Id == s.Actor);
        waiter.FirstName = "Maya";
        waiter.LastName = "Roy";
        Task<OrderResponseDto> Submit(string token) => orders.CreateOrderAsync(new() {
            QRToken = token, Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        });
        var legacy = await Submit(s.QRToken);
        var settings = await db.RestaurantSettings.SingleAsync(x => x.RestaurantId == s.Restaurant);
        settings.WaiterAssignmentsEnabled = true;
        var table = new RestaurantTable { RestaurantId = s.Restaurant, TableNumber = 6, QRToken = Guid.NewGuid().ToString("N"), IsActive = true };
        db.RestaurantTables.Add(table);
        await db.SaveChangesAsync();
        Assert.Equal(legacy.OrderId, (await Submit(s.QRToken)).OrderId);
        Assert.Null((await db.Orders.FindAsync(legacy.OrderId))!.TrackWaiter);
        var qr = await Submit(table.QRToken);
        var counter = new RestaurantTable { RestaurantId = s.Restaurant, TableNumber = 7, QRToken = Guid.NewGuid().ToString("N"), IsActive = true };
        db.RestaurantTables.Add(counter);
        await db.SaveChangesAsync();
        var staff = await new StaffOrderingService(db, orders).SubmitAsync(s.Restaurant, s.Actor, new StaffOrderRequestDto {
            OperationId = Guid.NewGuid(), TableId = counter.Id,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        });
        Assert.Equal(s.Actor, (await db.Orders.FindAsync(staff.OrderId))!.AssignedWaiterId);
        settings.WaiterAssignmentsEnabled = false;
        await db.SaveChangesAsync();
        var accept = new UpdateOrderStatusRequestDto { RestaurantId = s.Restaurant, Status = "Accepted", ExpectedCurrentStatus = "Placed" };
        await orders.UpdateOrderStatusAsync(s.Restaurant, qr.OrderId, accept, new(s.Actor, "Maya"));
        await Assert.ThrowsAsync<ServiceConflictException>(() =>
            orders.UpdateOrderStatusAsync(s.Restaurant, qr.OrderId, accept, new(Guid.NewGuid(), "Other")));
        db.ChangeTracker.Clear();
        var assigned = await db.Orders.SingleAsync(o => o.Id == qr.OrderId);
        Assert.Equal(s.Actor, assigned.AssignedWaiterId);
        Assert.Equal("Maya Roy", assigned.AssignedWaiterName);
        Assert.NotNull(assigned.AssignedAtUtc);
    });

    [BillingPostgresFact]
    public Task SettingsChangesOnlyAffectNewBills() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var settings = await db.RestaurantSettings.SingleAsync(x => x.RestaurantId == s.Restaurant);
        var orders = Orders(db);
        Task<OrderResponseDto> Submit(string token) => orders.CreateOrderAsync(new() {
            QRToken = token, Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        });
        Assert.Equal(105m, (await Submit(s.QRToken)).TotalAmount);
        var other = new RestaurantTable { RestaurantId = s.Restaurant, TableNumber = 6, QRToken = Guid.NewGuid().ToString("N") };
        db.RestaurantTables.Add(other);
        settings.BillingProfileJson = System.Text.Json.JsonSerializer.Serialize(new BillingProfile {
            Mode = "Inclusive", Rate = 12m, BillPrefix = "HC", ReceiptFooter = "Thank you"
        });
        await db.SaveChangesAsync();
        Assert.Equal(210m, (await Submit(s.QRToken)).TotalAmount);
        Assert.Equal(100m, (await Submit(other.QRToken)).TotalAmount);
        settings.BillingProfileJson = null;
        await db.SaveChangesAsync();
        Assert.Equal(200m, (await Submit(other.QRToken)).TotalAmount);
        var original = await db.TableBills.SingleAsync(b => b.TableId == s.Table);
        Assert.Null(original.BillingProfileSnapshot);
        var second = await db.TableBills.SingleAsync(b => b.TableId == other.Id);
        Assert.StartsWith("HC-", second.BillNumber);
        var view = await new BillingService(db).ViewAsync(second);
        Assert.Equal(21.43m, view.Tax);
        Assert.Equal("Thank you", view.ReceiptFooter);
    });

    private sealed class VisitClock : TimeProvider
    {
        public DateTimeOffset Current { get; set; } = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Current;
    }

    [BillingPostgresFact]
    public Task EachCustomerRound_PrintsOnlyAfterStaffAcceptance() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var routing = new Mock<Tablo.Api.Services.Printing.IKotRoutingService>();
        routing.Setup(service => service.ProcessAcceptedOrderItemsAsync(It.IsAny<Order>(), It.IsAny<List<OrderItem>>(),
            It.IsAny<string>(), It.IsAny<string>())).ReturnsAsync(new List<KotTicket>());
        var orders = new OrderService(new OrderRepository(db), Mock.Of<IHubContext<OrderHub>>(), db,
            NullLogger<OrderService>.Instance, routing.Object);
        var session = await new CustomerVisitService(db, TimeProvider.System).StartAsync(s.QRToken,
            new StartCustomerVisit(Guid.NewGuid(), false, 2, "1"));
        async Task<OrderResponseDto> Submit(Guid item) => await orders.CreateOrderAsync(new() {
            QRToken = s.QRToken, CustomerSession = session.SessionToken,
            Items = [new OrderItemRequestDto { MenuItemId = item, Quantity = 1 }]
        });
        var first = await Submit(s.Item1);
        Assert.Equal("Placed", first.Status);
        routing.Verify(service => service.ProcessAcceptedOrderItemsAsync(It.IsAny<Order>(), It.IsAny<List<OrderItem>>(),
            It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        await orders.UpdateOrderStatusAsync(s.Restaurant, first.OrderId, new() { Status = "Accepted", RestaurantId = s.Restaurant });
        var second = await Submit(s.Item2);
        Assert.Equal("Placed", second.Status);
        routing.Verify(service => service.ProcessAcceptedOrderItemsAsync(It.IsAny<Order>(), It.IsAny<List<OrderItem>>(),
            It.IsAny<string>(), It.IsAny<string>()), Times.Once);
        await orders.UpdateOrderStatusAsync(s.Restaurant, second.OrderId, new() { Status = "Accepted", RestaurantId = s.Restaurant });
        routing.Verify(service => service.ProcessAcceptedOrderItemsAsync(It.Is<Order>(o => o.Id == second.OrderId),
            It.Is<List<OrderItem>>(items => items.Count == 1 && items[0].MenuItemId == s.Item2),
            It.IsAny<string>(), It.IsAny<string>()), Times.Once);
    });

    [BillingPostgresFact]
    public Task CustomerVisit_KeepsOrdersOnItsBill_AndRetiresAfterPayment() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var clock = new VisitClock();
        var visits = new CustomerVisitService(db, clock);
        var session = await visits.StartAsync(s.QRToken, new StartCustomerVisit(Guid.NewGuid(), false, 2, "1"));
        var firstState = await visits.RequireAsync(s.QRToken, session.SessionToken, true);
        Assert.Equal(2, firstState.Visit.GuestCount);
        var orders = Orders(db);
        var first = await orders.CreateOrderAsync(new CreateOrderRequestDto {
            QRToken = s.QRToken, CustomerSession = session.SessionToken,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        });
        await orders.UpdateOrderStatusAsync(s.Restaurant, first.OrderId, new() { Status = "Accepted", RestaurantId = s.Restaurant });
        clock.Current = clock.Current.AddHours(2);
        Assert.True((await visits.RequireAsync(s.QRToken, session.SessionToken, true)).Accepted);
        var added = await orders.CreateOrderAsync(new CreateOrderRequestDto {
            QRToken = s.QRToken, CustomerSession = session.SessionToken,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item2, Quantity = 1 }]
        });
        Assert.NotEqual(first.OrderId, added.OrderId);
        Assert.Equal("Placed", added.Status);
        var group = firstState.Visit.DiningGroupId;
        var review = await new BillingService(db).ReviewAsync(s.Restaurant, s.Table, group);
        Assert.Single(review.OpenBills);
        Assert.Equal(2, review.OpenBill!.Orders.Count);
        Assert.Equal(2, review.OpenBill.Orders.Sum(order => order.Items.Count));
        await orders.UpdateOrderStatusAsync(s.Restaurant, added.OrderId, new() { Status = "Accepted", RestaurantId = s.Restaurant });
        await orders.UpdateOrderStatusAsync(s.Restaurant, added.OrderId, new() { Status = "Preparing", RestaurantId = s.Restaurant });
        await orders.UpdateOrderStatusAsync(s.Restaurant, added.OrderId, new() { Status = "Ready", RestaurantId = s.Restaurant });
        await orders.UpdateOrderStatusAsync(s.Restaurant, added.OrderId, new() { Status = "Served", RestaurantId = s.Restaurant });
        await visits.RequestBillAsync(s.QRToken, session.SessionToken);
        await Assert.ThrowsAsync<ServiceConflictException>(() => visits.RequireAsync(s.QRToken, session.SessionToken, true));
        await orders.UpdateOrderStatusAsync(s.Restaurant, first.OrderId, new() { Status = "Preparing", RestaurantId = s.Restaurant });
        await orders.UpdateOrderStatusAsync(s.Restaurant, first.OrderId, new() { Status = "Ready", RestaurantId = s.Restaurant });
        await orders.UpdateOrderStatusAsync(s.Restaurant, first.OrderId, new() { Status = "Served", RestaurantId = s.Restaurant });
        review = await new BillingService(db).ReviewAsync(s.Restaurant, s.Table, group);
        await new BillPaymentService(db).RecordMixedAsync(s.Restaurant, s.Actor, review.OpenBill!.Id,
            new(Guid.NewGuid(), [new("Cash", 100), new("UPI", review.OpenBill.TotalAmount - 100)],
                review.OpenBill.Revision, review.OpenBill.TotalAmount));
        Assert.NotNull((await db.DiningGroups.SingleAsync(g => g.Id == group)).ClosedAtUtc);
        Assert.NotNull((await db.CustomerVisits.SingleAsync()).ClosedAtUtc);
        var next = await visits.StartAsync(s.QRToken, new StartCustomerVisit(Guid.NewGuid(), false, 2, "1"));
        Assert.NotEqual(session.SessionToken, next.SessionToken);
    });

    [BillingPostgresFact]
    public Task CustomerVisit_RequiresPrivateCode_AndExpiresBeforeAcceptance() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var clock = new VisitClock();
        var visits = new CustomerVisitService(db, clock);
        var group = await new DiningGroupService(db).CreateAsync(s.Restaurant, s.Actor, s.Table, "B", Guid.NewGuid());
        var code = await visits.StaffCodeAsync(s.Restaurant, s.Actor, s.Table, group.Id);
        await Assert.ThrowsAsync<ServiceConflictException>(() => visits.StartAsync(s.QRToken,
            new StartCustomerVisit(Guid.NewGuid(), true, 6, null)));
        await Assert.ThrowsAsync<ArgumentException>(() => visits.JoinAsync(s.QRToken, "WRONGCODE"));
        var joined = await visits.JoinAsync(s.QRToken, code);
        Assert.Equal(group.Id, (await visits.RequireAsync(s.QRToken, joined.SessionToken, true)).Visit.DiningGroupId);
        var otherTable = new RestaurantTable { Id = Guid.NewGuid(), RestaurantId = s.Restaurant, TableNumber = 9, IsActive = true, QRToken = "other-table" };
        db.RestaurantTables.Add(otherTable);
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => visits.RequireAsync(otherTable.QRToken, joined.SessionToken, true));
        clock.Current = clock.Current.AddMinutes(3);
        await Assert.ThrowsAsync<ServiceConflictException>(() => visits.RequireAsync(s.QRToken, joined.SessionToken, true));
        var qr = await new QRService(new TableRepository(db), db).ResolveQRTokenAsync(s.QRToken);
        Assert.Empty(qr!.DiningGroups);
    });

    private record Scenario(Guid Restaurant, Guid Table, string QRToken, Guid Actor, Guid Item1, Guid Item2);

    private static ApplicationDbContext Context(string connection) =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);

    private static OrderService Orders(ApplicationDbContext db) =>
        new(new OrderRepository(db), Mock.Of<IHubContext<OrderHub>>(), db, NullLogger<OrderService>.Instance);

    private static async Task WithDatabase(Func<string, Scenario, Task> test)
    {
        var builder = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("TABLO_BILLING_TEST_CONNECTION"));
        if (builder.Host != "127.0.0.1" || builder.Port != 55439 || builder.Username != "tablo_test" || builder.Database != "postgres")
            throw new InvalidOperationException("Billing tests require the isolated loopback test cluster on port 55439.");
        builder.Pooling = false;
        await using var admin = new NpgsqlConnection(builder.ConnectionString);
        await admin.OpenAsync();
        var name = "tablo_workflow_test_" + Guid.NewGuid().ToString("N");
        await using (var create = new NpgsqlCommand($"CREATE DATABASE \"{name}\"", admin)) await create.ExecuteNonQueryAsync();
        builder.Database = name;
        try
        {
            Scenario scenario;
            await using (var db = Context(builder.ConnectionString))
            {
                await db.Database.MigrateAsync();
                var restaurant = new Restaurant { Id = Guid.NewGuid(), Name = "Workflow Test Bistro", ContactEmail = "test@example.test" };
                var settings = new RestaurantSettings { RestaurantId = restaurant.Id, IsAcceptingOrders = true };
                var table = new RestaurantTable { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, TableNumber = 5, IsActive = true, QRToken = Guid.NewGuid().ToString("N") };
                var role = new Role { Id = Guid.NewGuid(), Name = "Waiter" };
                var actor = new Employee { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, Role = role, IsActive = true, Email = "waiter@example.test" };
                var category = new Category { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, Name = "Mains" };
                var item1 = new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = category.Id, Name = "Paneer Tikka", Price = 100m, IsAvailable = true };
                var item2 = new MenuItem { Id = Guid.NewGuid(), RestaurantId = restaurant.Id, CategoryId = category.Id, Name = "Butter Naan", Price = 50m, IsAvailable = true };
                db.AddRange(restaurant, settings, table, actor, category, item1, item2);
                await db.SaveChangesAsync();
                scenario = new(restaurant.Id, table.Id, table.QRToken, actor.Id, item1.Id, item2.Id);
            }
            await test(builder.ConnectionString, scenario);
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP DATABASE \"{name}\" WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }

    [BillingPostgresFact]
    public Task StaffOrder_StartsAsAccepted_AndAllowsAdvanceToPreparing() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var staffOrdering = new StaffOrderingService(db, Orders(db));

        var request = new StaffOrderRequestDto
        {
            OperationId = Guid.NewGuid(),
            TableId = s.Table,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 2 }]
        };

        var response = await staffOrdering.SubmitAsync(s.Restaurant, s.Actor, request);

        // 1. Staff order starts as Accepted
        Assert.Equal("Accepted", response.Status);

        var savedOrder = await db.Orders.Include(o => o.OrderItems).SingleAsync(o => o.Id == response.OrderId);
        Assert.Equal("Accepted", savedOrder.Status);
        Assert.Equal(200m, savedOrder.Subtotal);
        Assert.Equal(10m, savedOrder.Tax); // 5% of 200
        Assert.Equal(210m, savedOrder.TotalAmount);

        // 2. Next action is Mark as Preparing (valid transition Accepted -> Preparing)
        var updated = await Orders(db).UpdateOrderStatusAsync(s.Restaurant, savedOrder.Id, new UpdateOrderStatusRequestDto
        {
            RestaurantId = s.Restaurant,
            Status = "Preparing"
        });
        Assert.Equal("Preparing", updated.Status);

        // 3. Attempting invalid jump from Preparing to Placed throws ArgumentException, while Preparing -> Accepted is allowed
        await Assert.ThrowsAsync<ArgumentException>(() => Orders(db).UpdateOrderStatusAsync(s.Restaurant, savedOrder.Id, new UpdateOrderStatusRequestDto
        {
            RestaurantId = s.Restaurant,
            Status = "Placed"
        }));

        var reverted = await Orders(db).UpdateOrderStatusAsync(s.Restaurant, savedOrder.Id, new UpdateOrderStatusRequestDto
        {
            RestaurantId = s.Restaurant,
            Status = "Accepted"
        });
        Assert.Equal("Accepted", reverted.Status);
    });

    [BillingPostgresFact]
    public Task CustomerTableQrOrder_StartsAsPlaced_RequiresStaffAcceptance() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);

        var qrRequest = new CreateOrderRequestDto
        {
            QRToken = s.QRToken,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        };

        // When customer places an order from table QR, isStaff defaults to false
        var response = await Orders(db).CreateOrderAsync(qrRequest, isStaff: false);

        // 1. Starts as Placed (shown as New)
        Assert.Equal("Placed", response.Status);

        var savedOrder = await db.Orders.SingleAsync(o => o.Id == response.OrderId);
        Assert.Equal("Placed", savedOrder.Status);

        // 2. Kitchen cannot jump directly from Placed to Preparing
        await Assert.ThrowsAsync<ArgumentException>(() => Orders(db).UpdateOrderStatusAsync(s.Restaurant, savedOrder.Id, new UpdateOrderStatusRequestDto
        {
            RestaurantId = s.Restaurant,
            Status = "Preparing"
        }));

        // 3. Staff must click "Mark as Accepted" first
        var accepted = await Orders(db).UpdateOrderStatusAsync(s.Restaurant, savedOrder.Id, new UpdateOrderStatusRequestDto
        {
            RestaurantId = s.Restaurant,
            Status = "Accepted"
        });
        Assert.Equal("Accepted", accepted.Status);

        // 4. Now preparation can begin (next action: Mark as Preparing)
        var preparing = await Orders(db).UpdateOrderStatusAsync(s.Restaurant, savedOrder.Id, new UpdateOrderStatusRequestDto
        {
            RestaurantId = s.Restaurant,
            Status = "Preparing"
        });
        Assert.Equal("Preparing", preparing.Status);
    });

    [BillingPostgresFact]
    public Task StaffAddItems_ToExistingAcceptedOrder_PreservesAcceptedStatus() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var staffOrdering = new StaffOrderingService(db, Orders(db));

        // Initial staff order
        var first = await staffOrdering.SubmitAsync(s.Restaurant, s.Actor, new StaffOrderRequestDto
        {
            OperationId = Guid.NewGuid(),
            TableId = s.Table,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        });
        Assert.Equal("Accepted", first.Status);

        // Staff adds more items
        var second = await staffOrdering.SubmitAsync(s.Restaurant, s.Actor, new StaffOrderRequestDto
        {
            OperationId = Guid.NewGuid(),
            TableId = s.Table,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item2, Quantity = 2 }]
        });

        // Appended to existing order, status preserved as Accepted
        Assert.Equal(first.OrderId, second.OrderId);
        Assert.Equal("Accepted", second.Status);

        await using var check = Context(connection);
        var savedOrder = await check.Orders.Include(o => o.OrderItems).SingleAsync(o => o.Id == first.OrderId);
        Assert.Equal("Accepted", savedOrder.Status);
        Assert.Equal(2, savedOrder.OrderItems.Count); // 1 paneer + 2 naan
        Assert.Equal(200m, savedOrder.Subtotal); // 100 + 100
        Assert.Equal(10m, savedOrder.Tax);
        Assert.Equal(210m, savedOrder.TotalAmount);
    });

    [BillingPostgresFact]
    public Task StaffCanKeepWholeTableBillAfterAnotherPartyIsSeated() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var orders = Orders(db);
        var staff = new StaffOrderingService(db, orders);

        Task<OrderResponseDto> Submit(Guid? groupId, Guid itemId) => staff.SubmitAsync(s.Restaurant, s.Actor,
            new StaffOrderRequestDto
            {
                OperationId = Guid.NewGuid(), TableId = s.Table, DiningGroupId = groupId,
                Items = [new OrderItemRequestDto { MenuItemId = itemId, Quantity = 1 }]
            });

        var firstParty = await Submit(null, s.Item1);
        var group = await new DiningGroupService(db).CreateAsync(s.Restaurant, s.Actor, s.Table, "A", Guid.NewGuid());
        var secondParty = await Submit(group.Id, s.Item2);
        var addedToFirstParty = await Submit(null, s.Item2);
        Assert.Equal(firstParty.OrderId, addedToFirstParty.OrderId);
        Assert.NotEqual(firstParty.OrderId, secondParty.OrderId);

        await using var check = Context(connection);
        var firstBill = await new BillingService(check).ReviewAsync(s.Restaurant, s.Table);
        var secondBill = await new BillingService(check).ReviewAsync(s.Restaurant, s.Table, group.Id);
        Assert.Equal(2, Assert.Single(Assert.Single(firstBill.OpenBills).Orders).Items.Count);
        Assert.Single(Assert.Single(Assert.Single(secondBill.OpenBills).Orders).Items);
        Assert.NotEqual(firstBill.OpenBill!.Id, secondBill.OpenBill!.Id);

        await Assert.ThrowsAsync<ArgumentException>(() => orders.CreateOrderAsync(new CreateOrderRequestDto
        {
            QRToken = s.QRToken,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        }));
    });

    [BillingPostgresFact]
    public Task StaffAddItems_ToExistingPreparingOrder_PreservesPreparingStatus() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var staffOrdering = new StaffOrderingService(db, Orders(db));

        var first = await staffOrdering.SubmitAsync(s.Restaurant, s.Actor, new StaffOrderRequestDto
        {
            OperationId = Guid.NewGuid(),
            TableId = s.Table,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        });

        // Kitchen advances to Preparing
        await Orders(db).UpdateOrderStatusAsync(s.Restaurant, first.OrderId, new UpdateOrderStatusRequestDto
        {
            RestaurantId = s.Restaurant,
            Status = "Preparing"
        });

        // Staff adds items while order is Preparing
        var second = await staffOrdering.SubmitAsync(s.Restaurant, s.Actor, new StaffOrderRequestDto
        {
            OperationId = Guid.NewGuid(),
            TableId = s.Table,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item2, Quantity = 1 }]
        });

        Assert.Equal(first.OrderId, second.OrderId);
        Assert.Equal("Preparing", second.Status);

        await using var check = Context(connection);
        var order = await check.Orders.Include(o => o.OrderItems).SingleAsync(o => o.Id == first.OrderId);
        Assert.Equal("Preparing", order.Status);
        Assert.Equal(2, order.OrderItems.Count);
        Assert.Equal(150m, order.Subtotal); // 100 + 50
    });

    [BillingPostgresFact]
    public Task PendingQrOrder_PlusStaffAddition_KeepsQrPending_AndCreatesSeparateAcceptedTicketOnSameBill() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var staffOrdering = new StaffOrderingService(db, Orders(db));

        // 1. Customer places order from Table QR -> starts as Placed
        var qrResponse = await Orders(db).CreateOrderAsync(new CreateOrderRequestDto
        {
            QRToken = s.QRToken,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }] // Paneer Tikka (100)
        }, isStaff: false);

        Assert.Equal("Placed", qrResponse.Status);
        var qrOrderId = qrResponse.OrderId;

        // Verify initial bill created
        var qrOrder = await db.Orders.SingleAsync(o => o.Id == qrOrderId);
        Assert.NotNull(qrOrder.TableBillId);
        var initialBillId = qrOrder.TableBillId.Value;

        // 2. While QR order is still pending/unaccepted (Placed), staff adds items via Orders & billing
        var staffResponse = await staffOrdering.SubmitAsync(s.Restaurant, s.Actor, new StaffOrderRequestDto
        {
            OperationId = Guid.NewGuid(),
            TableId = s.Table,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item2, Quantity = 2 }] // 2x Butter Naan (100)
        });

        // 3. Staff items are on a separate accepted ticket
        Assert.NotEqual(qrOrderId, staffResponse.OrderId);
        Assert.Equal("Accepted", staffResponse.Status);

        await using var check = Context(connection);

        // 4. Verify QR order remains pending (Placed)
        var refreshedQrOrder = await check.Orders.Include(o => o.OrderItems).SingleAsync(o => o.Id == qrOrderId);
        Assert.Equal("Placed", refreshedQrOrder.Status);
        Assert.Single(refreshedQrOrder.OrderItems);
        Assert.Equal(s.Item1, refreshedQrOrder.OrderItems.First().MenuItemId);

        // 5. Verify staff order is Accepted
        var staffOrder = await check.Orders.Include(o => o.OrderItems).SingleAsync(o => o.Id == staffResponse.OrderId);
        Assert.Equal("Accepted", staffOrder.Status);
        Assert.Single(staffOrder.OrderItems);
        Assert.Equal(s.Item2, staffOrder.OrderItems.First().MenuItemId);

        // 6. Verify BOTH orders are attached to the same open TableBill
        Assert.Equal(initialBillId, staffOrder.TableBillId);
        Assert.Equal(refreshedQrOrder.TableBillId, staffOrder.TableBillId);

        // 7. Verify bill review includes both tickets and bills each item exactly once
        var billing = new BillingService(check);
        var review = await billing.ReviewAsync(s.Restaurant, s.Table);
        Assert.NotNull(review.OpenBill);
        Assert.Equal(initialBillId, review.OpenBill.Id);

        // Subtotal: 100 (Paneer) + 100 (2x Naan) = 200
        // Tax: 5% of 200 = 10
        // Total: 210
        Assert.Equal(200m, review.OpenBill.Subtotal);
        Assert.Equal(10m, review.OpenBill.Tax);
        Assert.Equal(210m, review.OpenBill.TotalAmount);
        Assert.Equal(2, review.OpenBill.Orders.Count);

        var billOrders = review.OpenBill.Orders;
        var billQrOrder = billOrders.Single(o => o.Id == qrOrderId);
        Assert.Equal("Placed", billQrOrder.Status);
        Assert.Single(billQrOrder.Items);
        Assert.Equal("Paneer Tikka", billQrOrder.Items[0].Name);
        Assert.Equal(1, billQrOrder.Items[0].Quantity);

        var billStaffOrder = billOrders.Single(o => o.Id == staffResponse.OrderId);
        Assert.Equal("Accepted", billStaffOrder.Status);
        Assert.Single(billStaffOrder.Items);
        Assert.Equal("Butter Naan", billStaffOrder.Items[0].Name);
        Assert.Equal(2, billStaffOrder.Items[0].Quantity);

        // Total items across both orders: 3 items (1 paneer + 2 naan)
        Assert.Equal(3, billOrders.SelectMany(o => o.Items).Sum(i => i.Quantity));
    });

    [BillingPostgresFact]
    public Task CustomerOrder_WhenTableHasAcceptedOrder_CreatesSeparatePlacedOrder() => WithDatabase(async (connection, s) =>
    {
        await using var db = Context(connection);
        var staffOrdering = new StaffOrderingService(db, Orders(db));

        // Staff creates an Accepted order
        var staffResult = await staffOrdering.SubmitAsync(s.Restaurant, s.Actor, new StaffOrderRequestDto
        {
            OperationId = Guid.NewGuid(),
            TableId = s.Table,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item1, Quantity = 1 }]
        });
        Assert.Equal("Accepted", staffResult.Status);

        // Customer subsequently places an order via table QR
        var customerResult = await Orders(db).CreateOrderAsync(new CreateOrderRequestDto
        {
            QRToken = s.QRToken,
            Items = [new OrderItemRequestDto { MenuItemId = s.Item2, Quantity = 1 }]
        }, isStaff: false);

        // Customer order cannot bypass acceptance into the Accepted order; it starts as Placed on a separate ticket
        Assert.NotEqual(staffResult.OrderId, customerResult.OrderId);
        Assert.Equal("Placed", customerResult.Status);

        await using var check = Context(connection);
        var customerOrder = await check.Orders.SingleAsync(o => o.Id == customerResult.OrderId);
        Assert.Equal("Placed", customerOrder.Status);

        var staffOrder = await check.Orders.SingleAsync(o => o.Id == staffResult.OrderId);
        Assert.Equal("Accepted", staffOrder.Status);

        // Both attached to the same bill
        Assert.Equal(staffOrder.TableBillId, customerOrder.TableBillId);
    });
}
