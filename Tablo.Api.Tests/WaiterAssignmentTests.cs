using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class WaiterAssignmentTests
{
    [Fact]
    public void IncomingPayloadCannotSupplyStaffIdentity()
    {
        var request = JsonSerializer.Deserialize<CreateOrderRequestDto>(
            JsonSerializer.Serialize(new { StaffActorId = Guid.NewGuid() }));
        Assert.Null(request!.StaffActorId);
    }

    [Fact]
    public async Task HandoffsRequireActiveSameRestaurantWaiterWithFloorAccess()
    {
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var tenant = Guid.NewGuid();
        var role = new Role { Id = Guid.NewGuid(), Name = "Waiter" };
        Employee Add(string name) {
            var employee = new Employee { Id = Guid.NewGuid(), RestaurantId = tenant, Role = role,
                FirstName = name, LastName = "Roy", Email = name + "@example.org" };
            db.Employees.Add(employee);
            return employee;
        }
        var first = Add("Maya");
        var second = Add("Alex");
        var other = Add("Other");
        other.RestaurantId = Guid.NewGuid();
        var inactive = Add("Inactive");
        inactive.IsActive = false;
        var restricted = Add("Restricted");
        restricted.AllowedMenuIds = ["overview"];
        var deleted = Add("Deleted");
        deleted.IsDeleted = true;
        await db.SaveChangesAsync();
        var order = new Order { TableId = Guid.NewGuid(), RestaurantId = tenant, Status = "Accepted" };
        await Assert.ThrowsAsync<ServiceConflictException>(() => WaiterAssignment.AssignAsync(db, order, first.Id));
        order.TrackWaiter = true;
        await WaiterAssignment.AssignAsync(db, order, first.Id);
        Assert.Equal("Maya Roy", order.AssignedWaiterName);
        await Assert.ThrowsAsync<ServiceConflictException>(() => WaiterAssignment.AssignAsync(db, order, second.Id));
        foreach (var invalid in new[] { other, inactive, restricted, deleted })
            await Assert.ThrowsAsync<ServiceConflictException>(() => WaiterAssignment.AssignAsync(db, order, invalid.Id, true));
        Assert.Equal(first.Id, order.AssignedWaiterId);
        await WaiterAssignment.AssignAsync(db, order, second.Id, true);
        Assert.Equal("Alex Roy", order.AssignedWaiterName);
        Assert.Equal(second.Id, order.AssignedWaiterId);
        Assert.NotNull(order.AssignedAtUtc);
    }
}
