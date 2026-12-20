using Microsoft.EntityFrameworkCore;
using Moq;
using Tablo.Api.Data;
using Tablo.Api.DTOs;
using Tablo.Api.Entities;
using Tablo.Api.Interfaces;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class GoogleReviewLinkTests
{
    [Theory]
    [InlineData("https://g.page/r/restaurant/review")]
    [InlineData("https://search.google.com/local/writereview?placeid=qa")]
    [InlineData("https://maps.app.goo.gl/example")]
    public void AcceptsGoogleHttpsLinks(string link) => Assert.Equal(link, GoogleReviewLinks.Normalize(" " + link + " "));

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("http://g.page/r/restaurant/review")]
    [InlineData("https://google.com.evil.test/review")]
    [InlineData("https://evil.test/?next=https://google.com")]
    [InlineData("https://user@g.page/r/restaurant/review")]
    [InlineData("https://g.page:444/r/restaurant/review")]
    public void RejectsUnsafeLinks(string link) => Assert.Throws<ArgumentException>(() => GoogleReviewLinks.Normalize(link));

    [Fact]
    public async Task SettingsKeepReviewLinksSeparateForEachRestaurantAndAllowRemovingTheLink()
    {
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var first = new Restaurant { Id = Guid.NewGuid(), Name = "First" };
        var second = new Restaurant { Id = Guid.NewGuid(), Name = "Second", GoogleReviewUrl = "https://g.page/r/second/review" };
        db.AddRange(first, second); await db.SaveChangesAsync();
        var service = new SettingsService(db, Mock.Of<ISubscriptionService>());
        await service.UpdateRestaurantProfileAsync(first.Id, new UpdateRestaurantProfileDto { GoogleReviewUrl = "https://g.page/r/first/review" });
        Assert.Equal("https://g.page/r/first/review", (await service.GetSettingsAsync(first.Id)).GoogleReviewUrl);
        Assert.Equal("https://g.page/r/second/review", (await service.GetSettingsAsync(second.Id)).GoogleReviewUrl);
        await service.UpdateRestaurantProfileAsync(first.Id, new UpdateRestaurantProfileDto { GoogleReviewUrl = "" });
        Assert.Null((await service.GetSettingsAsync(first.Id)).GoogleReviewUrl);
    }
}
