using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Services;
using Tablo.Api.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace Tablo.Api.Tests;

public class RestaurantFeedbackTests
{
    [Fact]
    public async Task RestaurantManagersCanOnlyReadAndReviewTheirOwnFeedback()
    {
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var tenant = Guid.NewGuid();
        var own = new CustomerFeedback { RestaurantId = tenant, OverallRating = 4 };
        var other = new CustomerFeedback { RestaurantId = Guid.NewGuid() };
        db.AddRange(own, other); await db.SaveChangesAsync();
        var controller = new RestaurantFeedbackController(db) {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext {
                User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("RestaurantId", tenant.ToString())], "test"))
            }}
        };
        Assert.IsType<ForbidResult>(await controller.List(other.RestaurantId));
        var list = Assert.IsType<OkObjectResult>(await controller.List(tenant));
        Assert.Single(System.Text.Json.JsonSerializer.SerializeToElement(list.Value).EnumerateArray());
        Assert.IsType<NotFoundResult>(await controller.Review(tenant, other.Id, new("Reviewed", null)));
        Assert.IsType<BadRequestObjectResult>(await controller.Review(tenant, own.Id, new("Invalid", null)));
        Assert.IsType<OkObjectResult>(await controller.Review(tenant, own.Id, new("Reviewed", "  Acknowledged  ")));
        Assert.Equal("Reviewed", own.Status);
        Assert.Equal("Acknowledged", own.StaffNotes);
        Assert.Equal(4, own.OverallRating);
    }

    [Fact]
    public async Task FeedbackIsForTheRestaurantBillRequiresServedFoodAndRejectsDuplicates()
    {
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var visit = new CustomerVisit { RestaurantId = Guid.NewGuid(), TableId = Guid.NewGuid(), BillId = Guid.NewGuid() };
        var service = new RestaurantFeedback(db, TimeProvider.System);
        var request = new SubmitRestaurantFeedback(4, 5, 3, 4, "  Good food  ");
        await Assert.ThrowsAsync<ServiceConflictException>(() => service.Submit(visit, request));
        var order = new Order { RestaurantId = visit.RestaurantId, TableId = visit.TableId,
            TableBillId = visit.BillId, OrderChannel = "DineIn", Status = "Served" };
        db.Orders.Add(order); await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ArgumentException>(() => service.Submit(visit, request with { OverallRating = 0 }));
        await Assert.ThrowsAsync<ArgumentException>(() => service.Submit(visit, request with { ServiceRating = 6 }));
        await Assert.ThrowsAsync<ArgumentException>(() => service.Submit(visit, request with { Comments = new string('x', 501) }));
        var otherTable = new CustomerVisit { RestaurantId = visit.RestaurantId, TableId = Guid.NewGuid(), BillId = visit.BillId };
        await Assert.ThrowsAsync<ServiceConflictException>(() => service.Submit(otherTable, request));
        var otherTenant = new CustomerVisit { RestaurantId = Guid.NewGuid(), TableId = visit.TableId, BillId = visit.BillId };
        await Assert.ThrowsAsync<ServiceConflictException>(() => service.Submit(otherTenant, request));
        await service.Submit(visit, request);
        var saved = await db.CustomerFeedbacks.SingleAsync();
        Assert.Equal(visit.BillId, saved.BillId);
        Assert.Equal("QrDineIn", saved.Channel);
        Assert.Equal("Good food", saved.Comments);
        Assert.Equal(3, saved.ServiceRating);
        Assert.Empty(await db.WaiterRatings.ToListAsync());
        // Joined devices share this bill; another session cannot submit another rating.
        await Assert.ThrowsAsync<ServiceConflictException>(() => service.Submit(visit, request));
    }
}
