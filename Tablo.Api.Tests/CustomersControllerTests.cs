using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;

namespace Tablo.Api.Tests;

public class CustomersControllerTests
{
    [Fact]
    public async Task DirectoryIsTenantScopedAndValidatesCustomerWrites()
    {
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var tenant = Guid.NewGuid();
        var other = new CustomerProfile { RestaurantId = Guid.NewGuid(), Phone = "9876543210", Name = "Other" };
        db.Customers.Add(other); await db.SaveChangesAsync();
        var controller = new CustomersController(db) { ControllerContext = new() { HttpContext = new DefaultHttpContext {
            User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("RestaurantId", tenant.ToString())], "test"))
        }}};
        Assert.IsType<ForbidResult>(await controller.List(other.RestaurantId, null));
        Assert.IsType<NotFoundResult>(await controller.Detail(tenant, other.Id));
        Assert.IsType<NotFoundResult>(await controller.Update(tenant, other.Id, new() { Name = "Changed" }));
        Assert.IsType<BadRequestObjectResult>(await controller.Create(tenant, new() { Name = "Guest", Phone = "bad" }));
        Assert.IsType<BadRequestObjectResult>(await controller.Create(tenant, new() { Name = "Guest", Phone = "9876543210", Email = "bad" }));
        var result = Assert.IsType<CreatedAtActionResult>(await controller.Create(tenant,
            new() { Name = " Guest ", Phone = "+91 98765-43210", Tags = ["Regular", "Regular"] }));
        var customer = Assert.IsType<CustomerProfileDto>(result.Value);
        Assert.Equal("9876543210", customer.Phone);
        Assert.Equal("Guest", customer.Name);
        Assert.Single(customer.Tags);
        Assert.Equal(0, customer.TotalVisits);
        Assert.IsType<ConflictObjectResult>(await controller.Create(tenant, new() { Name = "Duplicate", Phone = "9876543210" }));
        var list = Assert.IsType<OkObjectResult>(await controller.List(tenant, "regular"));
        Assert.Single(Assert.IsAssignableFrom<IEnumerable<CustomerProfileDto>>(list.Value));
        Assert.IsType<BadRequestObjectResult>(await controller.List(tenant, new string('x', 101)));
        Assert.IsType<OkObjectResult>(await controller.Detail(tenant, customer.Id));
        Assert.IsType<OkObjectResult>(await controller.Update(tenant, customer.Id, new() { Notes = " No peanuts ", ConsentGiven = false }));
        var saved = await db.Customers.SingleAsync(c => c.Id == customer.Id);
        Assert.Equal("No peanuts", saved.Notes);
        Assert.False(saved.ConsentGiven);
        Assert.Equal("Other", other.Name);
    }
}
