using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.Text.Json;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class WaiterRatingTests
{
    private static ApplicationDbContext Database() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    [Fact]
    public async Task RatingRequiresServedTrackedOrderOnSameVisitAndCanOnlyBeSubmittedOnce()
    {
        await using var db = Database();
        var visit = new CustomerVisit { RestaurantId = Guid.NewGuid(), TableId = Guid.NewGuid(), BillId = Guid.NewGuid() };
        var waiter = new Employee { Id = Guid.NewGuid(), RestaurantId = visit.RestaurantId,
            FirstName = "Maya", Role = new Role { Id = Guid.NewGuid(), Name = "Waiter" } };
        var order = new Order { Id = Guid.NewGuid(), RestaurantId = visit.RestaurantId, TableId = visit.TableId,
            TableBillId = visit.BillId, AssignedWaiterId = waiter.Id, AssignedWaiterName = "Maya",
            AssignedAtUtc = DateTime.UtcNow.AddMinutes(-40), Status = "Ready" };
        db.AddRange(waiter, order);
        await db.SaveChangesAsync();
        var service = new WaiterRatings(db, TimeProvider.System);
        var request = new SubmitWaiterRating(order.Id, order.AssignedAtUtc.Value, 5, "  Helpful  ");
        Task Reject() => Assert.ThrowsAsync<ServiceConflictException>(() => service.Submit(visit, request));
        await Reject();
        order.TrackWaiter = true;
        await db.SaveChangesAsync();
        await Reject();
        order.Status = "Served";
        order.DeliveredAtUtc = DateTime.UtcNow.AddDays(-2);
        await db.SaveChangesAsync();
        await Reject();
        order.DeliveredAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();
        var original = visit.BillId;
        visit.BillId = Guid.NewGuid();
        await Reject();
        visit.BillId = original;
        visit.DiningGroupId = Guid.NewGuid();
        await Reject();
        visit.DiningGroupId = null;
        await Assert.ThrowsAsync<ArgumentException>(() => service.Submit(visit, request with { Stars = 0 }));
        await Assert.ThrowsAsync<ServiceConflictException>(() => service.Submit(visit, request with { AssignedAtUtc = DateTime.UtcNow }));
        await service.Submit(visit, request);
        await Reject();
        var saved = await db.WaiterRatings.SingleAsync();
        Assert.Equal(waiter.Id, saved.WaiterId);
        Assert.Equal("Helpful", saved.Comment);
        Assert.Equal(5, saved.Stars);
    }

    [Fact]
    public async Task RankingsUseIndianMonthAndShareTiesOnlyAmongQualifyingWaiters()
    {
        await using var db = Database();
        var tenant = Guid.NewGuid();
        var controller = new WaiterPerformanceController(db) {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext {
                User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("RestaurantId", tenant.ToString())], "test"))
            }}
        };
        var first = new DateTime(2026,11,30,18,30,0,DateTimeKind.Utc);
        void Add(Guid waiter, int stars, DateTime date, Guid restaurant) =>
            db.WaiterRatings.Add(new WaiterRating { OrderId = Guid.NewGuid(), RestaurantId = restaurant,
                WaiterId = waiter, WaiterName = "Same Name", RatedAtUtc = date, Stars = stars });
        foreach (var waiter in new[] { Guid.NewGuid(), Guid.NewGuid() })
        {
            foreach (var score in new[] { 3, 4, 5 }) Add(waiter, score, first, tenant);
            Add(waiter, 1, new DateTime(2026,12,31,18,30,0,DateTimeKind.Utc), tenant);
            Add(waiter, 1, first.AddSeconds(-1), tenant);
        }
        Add(Guid.NewGuid(), 5, first, tenant);
        Add(Guid.NewGuid(), 5, first, Guid.NewGuid());
        await db.SaveChangesAsync();
        Assert.IsType<ForbidResult>(await controller.Monthly(Guid.NewGuid(), "2026-12"));
        var result = Assert.IsType<OkObjectResult>(await controller.Monthly(tenant, "2026-12"));
        var rows = JsonSerializer.SerializeToElement(result.Value).GetProperty("rows").EnumerateArray().ToList();
        Assert.Equal(3, rows.Count);
        Assert.Equal(2, rows.Count(row => row.GetProperty("leader").GetBoolean()));
        Assert.False(rows[0].GetProperty("leader").GetBoolean());
        Assert.Equal(4m, rows[1].GetProperty("average").GetDecimal());
    }

    [Theory]
    [InlineData("2026-12", 2026, 12, 31, 2027, 1, 1)]
    [InlineData("2024-02", 2024, 2, 29, 2024, 3, 1)]
    public async Task TrendsUseConsecutiveCalendarMonthsAndIncludeTheLastIndianDay(
        string month, int year, int monthNumber, int lastDay, int nextYear, int nextMonth, int nextDay)
    {
        await using var db = Database();
        var tenant = Guid.NewGuid();
        var waiter = Guid.NewGuid();
        var controller = new WaiterPerformanceController(db) {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext {
                User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("RestaurantId", tenant.ToString())], "test"))
            }}
        };
        foreach (var date in new[] {
            new DateTime(year, monthNumber, lastDay, 18, 29, 59, DateTimeKind.Utc),
            new DateTime(nextYear, nextMonth, nextDay, 0, 0, 0, DateTimeKind.Utc)
        }) db.WaiterRatings.Add(new WaiterRating { OrderId = Guid.NewGuid(), RestaurantId = tenant,
            WaiterId = waiter, WaiterName = "QA", RatedAtUtc = date, Stars = 5 });
        await db.SaveChangesAsync();
        var result = Assert.IsType<OkObjectResult>(await controller.Monthly(tenant, month));
        var report = JsonSerializer.SerializeToElement(result.Value);
        Assert.Equal(1, report.GetProperty("totalRatings").GetInt32());
        var trends = report.GetProperty("trends").EnumerateArray().ToArray();
        var expected = Enumerable.Range(-11, 12).Select(offset =>
            new DateTime(year, monthNumber, 1).AddMonths(offset).ToString("yyyy-MM")).ToArray();
        Assert.Equal(expected, trends.Select(row => row.GetProperty("month").GetString()).ToArray());
        Assert.Equal(1, trends[^1].GetProperty("count").GetInt32());
    }
}
