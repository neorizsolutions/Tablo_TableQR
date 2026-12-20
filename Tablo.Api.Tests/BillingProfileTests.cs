using System.ComponentModel.DataAnnotations;
using Tablo.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.Text.Json;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;

namespace Tablo.Api.Tests;

public class BillingProfileTests
{
    [Fact]
    public void MixedRatesExcludeCancelledUnitsAndKeepBillPaymentRules()
    {
        var exempt = Guid.NewGuid();
        var profile = new BillingProfile { Mode = "Inclusive", ItemRates = new() { [exempt] = 0 }, PaymentMethods = ["Cash"] };
        OrderItem[] items = [
            new() { MenuItemId = exempt, Quantity = 1, UnitPrice = 50 },
            new() { Quantity = 2, CancelledQuantity = 1, UnitPrice = 105 },
            new() { Quantity = 1, IsCancelled = true, UnitPrice = 200 }
        ];
        Assert.Equal((150m, 5m), profile.CalculateLines(items, FoodChannel.DineIn));
        profile.RequirePayment("Cash");
        Assert.Throws<ServiceConflictException>(() => profile.RequirePayment("UPI"));
    }

    [Fact]
    public void SplitTaxComponentsSumToOriginalEvenWithOddPaise()
    {
        var profile = new BillingProfile { TaxDisplay = "IntraState" };
        var first = new BillDto { Tax = 1.01m };
        var second = new BillDto { Tax = 1.01m };
        profile.ApplyTo(first);
        profile.ApplyTo(second, first.Tax);
        Assert.Equal(1.01m, first.Cgst + second.Cgst);
        Assert.Equal(1.01m, first.Sgst + second.Sgst);
    }

    [Fact]
    public async Task ProfileSaveIsTenantScopedAndDoesNotTouchExistingBills()
    {
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var tenant = Guid.NewGuid();
        var controller = new BillingProfileController(db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("RestaurantId", tenant.ToString())], "test"))
                }
            }
        };
        var settled = new TableBill { RestaurantId = tenant, BillNumber = "BILL-0061", SettledAtUtc = DateTime.UtcNow };
        var receipt = JsonSerializer.Serialize(new BillDto
        {
            Id = settled.Id, BillNumber = settled.BillNumber, Subtotal = 250m, Tax = 13m, TotalAmount = 263m, Status = "Settled"
        });
        settled.ReceiptJson = receipt;
        var open = new TableBill { RestaurantId = tenant, BillNumber = "BILL-0062" };
        db.AddRange(settled, open, new RestaurantSettings { RestaurantId = tenant, IsAcceptingOrders = false });
        await db.SaveChangesAsync();
        var profile = new BillingProfile { Mode = "Inclusive", Rate = 18, BillPrefix = "XYZ" };
        Assert.IsType<ForbidResult>(await controller.Save(Guid.NewGuid(), profile));
        Assert.IsType<OkObjectResult>(await controller.Save(tenant, profile));
        db.ChangeTracker.Clear();
        var saved = await db.RestaurantSettings.SingleAsync();
        Assert.False(saved.IsAcceptingOrders);
        Assert.Equal(profile, BillingProfile.Read(saved.BillingProfileJson));
        Assert.All(await db.TableBills.ToListAsync(), bill => Assert.Null(bill.BillingProfileSnapshot));
        Assert.Equal(receipt, (await db.TableBills.SingleAsync(b => b.Id == settled.Id)).ReceiptJson);
        var reprint = await new BillingService(db).ReceiptAsync(tenant, settled.Id);
        Assert.Equal(263m, reprint.TotalAmount);
        Assert.Equal(13m, reprint.Tax);
        Assert.Equal("BILL-0061", reprint.BillNumber);
    }

    [Fact]
    public void NullSnapshotRetainsEveryChannelRoundingRule()
    {
        var profile = BillingProfile.Read(null);
        Assert.Equal((250m, 13m), profile.Calculate(250m, FoodChannel.DineIn));
        Assert.Equal((10.10m, 0.51m), profile.Calculate(10.10m, FoodChannel.Parcel));
        Assert.Equal((10.10m, 0.50m), profile.Calculate(10.10m, FoodChannel.Storefront));
        Assert.Equal("BILL-12345", profile.Number(12345));
    }

    [Fact]
    public void PricingModesPreserveNetPlusTax()
    {
        foreach (var channel in Enum.GetValues<FoodChannel>())
        {
            Assert.Equal((952.38m, 47.62m), new BillingProfile { Mode = "Inclusive" }.Calculate(1000m, channel));
            Assert.Equal((100m, 12.5m), new BillingProfile { Mode = "Exclusive", Rate = 12.5m }.Calculate(100m, channel));
            Assert.Equal((100m, 0m), new BillingProfile { Mode = "None", Rate = 0 }.Calculate(100m, channel));
        }
    }

    [Theory]
    [InlineData("Legacy", 12, "BILL")]
    [InlineData("Inclusive", 0, "BILL")]
    [InlineData("None", 5, "BILL")]
    [InlineData("Exclusive", 5, "invalid/number")]
    [InlineData("Unknown", 5, "ABC")]
    public void RejectsInvalidProfiles(string mode, int rate, string prefix)
    {
        var profile = new BillingProfile { Mode = mode, Rate = rate, BillPrefix = prefix };
        Assert.False(Validator.TryValidateObject(profile, new(profile), [], true));
    }

    [Fact]
    public void SplittingInclusivePricesDoesNotAddTaxTwice()
    {
        var id = Guid.NewGuid();
        var parts = BillSplitCalculator.ByItems([new(id, 3, 100m)], 14.29m, 0m,
            [new() { [id] = 1 }, new() { [id] = 2 }], true);
        Assert.Equal(300m, parts.Sum(p => p.Total));
        Assert.Equal(285.71m, parts.Sum(p => p.Subtotal));
        Assert.Equal(14.29m, parts.Sum(p => p.Tax));
    }
}
