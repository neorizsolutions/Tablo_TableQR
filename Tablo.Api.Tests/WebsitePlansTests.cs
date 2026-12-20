using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Tablo.Api.Controllers;
using Tablo.Api.DTOs;
using Tablo.Api.Interfaces;

namespace Tablo.Api.Tests;

public class WebsitePlansTests
{
    [Fact]
    public async Task PublicCatalogueIncludesOnlyActiveStandardPlansAndSafeFields()
    {
        var service = new Mock<ISubscriptionService>();
        service.Setup(s => s.GetPlansAsync()).ReturnsAsync([
            new PlanDto { Id = Guid.NewGuid(), Code = "basic", IsActive = true, MonthlyPriceInr = 999, MaxOutlets = 1, MaxTables = 15, MaxKitchenStations = 1, Features = ["qr_ordering"] },
            new PlanDto { Id = Guid.NewGuid(), Code = "plus", IsActive = false },
            new PlanDto { Id = Guid.NewGuid(), Code = "private-contract", IsActive = true }
        ]);
        var result = Assert.IsType<OkObjectResult>(await new WebsitePlansController(service.Object).Get());
        var rows = JsonSerializer.SerializeToElement(result.Value);
        Assert.Equal(1, rows.GetArrayLength());
        var row = rows[0];
        Assert.Equal("basic", row.GetProperty("Code").GetString());
        Assert.Equal(2999, row.GetProperty("AnnualPriceInr").GetDecimal());
        Assert.False(row.TryGetProperty("MonthlyPriceInr", out _));
        Assert.Equal("qr_ordering", row.GetProperty("Features")[0].GetString());
        Assert.False(row.TryGetProperty("Id", out _));
        Assert.False(row.TryGetProperty("Notes", out _));
        Assert.Equal(6, row.EnumerateObject().Count());
    }
}
