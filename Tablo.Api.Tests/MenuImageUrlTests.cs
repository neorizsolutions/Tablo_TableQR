using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Options;
using Moq;
using Tablo.Api.Configurations;
using Tablo.Api.Services;

namespace Tablo.Api.Tests;

public class MenuImageUrlTests
{
    private static S3ImageStorageService Service(Mock<IAmazonS3> s3) => new(s3.Object,
        Options.Create(new ImageStorageOptions { S3 = new() { BucketName = "qa-menu-images", Region = "ap-south-1" } }));

    [Theory]
    [InlineData("https://qa-menu-images.s3.ap-south-1.amazonaws.com/images/menu/coffee.png?X-Amz-Date=20200101T000000Z&X-Amz-Expires=60")]
    [InlineData("https://qa-menu-images.s3.amazonaws.com/images/menu/coffee.png")]
    [InlineData("https://s3.ap-south-1.amazonaws.com/qa-menu-images/images/menu/coffee.png?expired=1")]
    [InlineData("/images/menu/coffee.png")]
    public void ExistingAndNewOwnedImagesReceiveFreshLinksWithoutPersistedCredentials(string saved)
    {
        var s3 = new Mock<IAmazonS3>(MockBehavior.Strict);
        GetPreSignedUrlRequest? signed = null;
        s3.Setup(client => client.GetPreSignedURL(It.IsAny<GetPreSignedUrlRequest>()))
            .Callback<GetPreSignedUrlRequest>(request => signed = request).Returns("https://qa.example.test/fresh");
        var service = Service(s3);
        Assert.Equal("/images/menu/coffee.png", service.NormalizeImagePath(saved));
        Assert.Equal("https://qa.example.test/fresh", service.GetImageUrl(saved));
        Assert.NotNull(signed);
        Assert.Equal("qa-menu-images", signed.BucketName);
        Assert.Equal("images/menu/coffee.png", signed.Key);
        Assert.NotNull(signed.Expires);
        Assert.InRange(signed.Expires.Value, DateTime.UtcNow.AddDays(6), DateTime.UtcNow.AddDays(8));
    }

    [Theory]
    [InlineData("https://other-bucket.s3.ap-south-1.amazonaws.com/images/menu/coffee.png")]
    [InlineData("https://qa-menu-images.s3.ap-south-1.amazonaws.com.evil.test/images/menu/coffee.png")]
    [InlineData("https://images.example.test/coffee.png")]
    [InlineData("https://qa-menu-images.s3.ap-south-1.amazonaws.com/private/document.pdf")]
    public void ExternalHostsAndUnrelatedObjectsAreNeverResigned(string url)
    {
        var service = Service(new Mock<IAmazonS3>(MockBehavior.Strict));
        Assert.Equal(url, service.NormalizeImagePath(url));
        Assert.Equal(url, service.GetImageUrl(url));
    }
}
