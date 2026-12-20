using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.Entities;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class RestaurantOnboardingTests
{
    [Theory]
    [InlineData(null)]
    [InlineData(false)]
    [InlineData(true)]
    public async Task OnlyPendingTenantCanCompleteOnce(bool? pending)
    {
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var tenant = new Restaurant { Id = Guid.NewGuid(), Name = "Original", ContactEmail = "admin@example.org", OnboardingPending = pending };
        var other = new Restaurant { Id = Guid.NewGuid(), Name = "Other", ContactEmail = "other@example.org", OnboardingPending = true };
        db.Restaurants.AddRange(tenant, other);
        await db.SaveChangesAsync();
        var controller = new RestaurantOnboardingController(db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([
                        new Claim("RestaurantId", tenant.Id.ToString()), new Claim(ClaimTypes.Role, "Admin")
                    ], "test"))
                }
            }
        };
        var request = new RestaurantSetup
        {
            Name = "Updated", Address = "Market Road", Phone = "9876543210", Email = tenant.ContactEmail,
            AcceptOrders = false, Billing = new BillingProfile { Mode = "Inclusive", BillPrefix = "NEW" }
        };
        var result = await controller.Complete(request);
        if (pending == true)
        {
            Assert.IsType<OkObjectResult>(result);
            var settings = await db.RestaurantSettings.SingleAsync();
            Assert.Equal(tenant.Id, settings.RestaurantId);
            Assert.False(settings.IsAcceptingOrders);
            Assert.Equal("NEW", BillingProfile.Read(settings.BillingProfileJson).BillPrefix);
        }
        else
        {
            Assert.IsType<ConflictObjectResult>(result);
            Assert.Empty(await db.RestaurantSettings.ToListAsync());
        }
        Assert.IsType<ConflictObjectResult>(await controller.Complete(request));
        db.ChangeTracker.Clear();
        var saved = await db.Restaurants.SingleAsync(r => r.Id == tenant.Id);
        Assert.Equal(pending == true ? "Updated" : "Original", saved.Name);
        Assert.NotEqual(true, saved.OnboardingPending);
        Assert.True((await db.Restaurants.SingleAsync(r => r.Id == other.Id)).OnboardingPending);
    }
}
