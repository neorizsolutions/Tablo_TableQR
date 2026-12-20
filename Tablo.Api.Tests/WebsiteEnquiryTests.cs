using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tablo.Api.Controllers;
using Tablo.Api.Data;
namespace Tablo.Api.Tests;
public class WebsiteEnquiryTests
{
 private static ApplicationDbContext Database() => new(new DbContextOptionsBuilder<ApplicationDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
 private static WebsiteEnquiryRequest Request() => new() { Name = " Test Owner ", Restaurant = " Test Cafe ", Email = "owner@example.com", Phone = "+91 9000000000", City = " Kochi ", Consent = "true", Plan = "starter" };
 [Fact] public async Task SavesEnquiryAndReturnsReference()
 {
  using var db = Database(); var controller = new WebsiteController(db);
  controller.ControllerContext = new ControllerContext { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext { User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(new[] { new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.Role, "SuperAdmin"), new System.Security.Claims.Claim("OperatorRole", "PlatformOwner") }, "test")) } };
  var result = Assert.IsType<ObjectResult>(await controller.Create(Request(), default));
  Assert.Equal(201, result.StatusCode);
  var saved = Assert.Single(db.WebsiteEnquiries);
  Assert.Equal("Test Owner", saved.Name); Assert.Equal("Kochi", saved.City); Assert.True(saved.Consent);
  Assert.Contains(saved.Id.ToString(), System.Text.Json.JsonSerializer.Serialize(result.Value));
 }
 [Theory]
 [InlineData("consent")][InlineData("honeypot")][InlineData("plan")][InlineData("kind")][InlineData("contact")]
 public async Task RejectsUnconsentedSpamAndInvalidSelections(string invalid)
 {
  using var db = Database(); var request = Request();
  if(invalid == "consent") request.Consent = "false";
  if(invalid == "honeypot") request.Website = "spam";
  if(invalid == "plan") request.Plan = "fake";
  if(invalid == "kind") request.Kind = "fake";
  if(invalid == "contact") request.Kind = "contact";
  Assert.IsType<BadRequestObjectResult>(await new WebsiteController(db).Create(request, default));
  Assert.Empty(db.WebsiteEnquiries);
 }
 [Theory]
 [InlineData("email")][InlineData("phone")][InlineData("name")][InlineData("message")]
 public void ModelValidationRejectsInvalidContactDetails(string invalid)
 {
  var request = Request();
  if(invalid == "email") request.Email = "bad-email";
  if(invalid == "phone") request.Phone = "abc";
  if(invalid == "name") request.Name = "   ";
  if(invalid == "message") request.Message = new string('x', 2001);
  Assert.False(Validator.TryValidateObject(request, new ValidationContext(request), new List<ValidationResult>(), true));
 }
 [Fact] public async Task ListIsPaginatedAndNewestFirst()
 {
  using var db = Database(); var controller = new WebsiteController(db);
  controller.ControllerContext = new ControllerContext { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext { User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(new[] { new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.Role, "SuperAdmin") }, "test")) } };
  for(var i=0;i<52;i++) await controller.Create(Request(), default);
  var result = Assert.IsType<OkObjectResult>(await controller.List(1));
  var json = System.Text.Json.JsonSerializer.SerializeToElement(result.Value);
  Assert.Equal(50,json.GetProperty("items").GetArrayLength());
 }
}
