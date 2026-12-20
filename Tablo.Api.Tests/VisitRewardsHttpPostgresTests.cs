using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Tablo.Api.Data;
using Tablo.Api.Entities;

namespace Tablo.Api.Tests;

public sealed class LocalRewardsHttpFactAttribute : FactAttribute
{
    public LocalRewardsHttpFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("TABLO_REWARDS_HTTP_URL")))
            Skip = "Requires the explicitly isolated local HTTP API and disposable QA database.";
    }
}

public class VisitRewardsHttpPostgresTests
{
    [LocalRewardsHttpFact]
    public async Task RealHttpOnboardRegisterVerifyFiveRedeemPayAndExpirePreservesLegacyContracts()
    {
        var url = Environment.GetEnvironmentVariable("TABLO_REWARDS_HTTP_URL")!;
        var connection = Environment.GetEnvironmentVariable("TABLO_REWARDS_HTTP_CONNECTION") ?? "";
        var target = new NpgsqlConnectionStringBuilder(connection);
        if (url != "http://tablo-rewards-qa-api-20261218:8080/" || target.Host != "tablo-rewards-db" || target.Port != 5432 ||
            target.Username != "tablo_test" || target.Database != "tablo_local_http_qa_20261218")
            throw new InvalidOperationException("HTTP fixtures require the dedicated task-owned local API/database.");
        await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(connection).Options);
        using var http = new HttpClient { BaseAddress = new Uri(url), Timeout = TimeSpan.FromSeconds(20) };
        var serial = Guid.NewGuid().ToString("N")[..8];
        async Task<JsonElement> Call(HttpMethod method, string path, object? body = null, HttpStatusCode expected = HttpStatusCode.OK)
        {
            using var request = new HttpRequestMessage(method, path);
            if (body != null) request.Content = JsonContent.Create(body);
            using var response = await http.SendAsync(request);
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == expected, $"{method} {path}: expected {(int)expected}, got {(int)response.StatusCode}. {(!response.IsSuccessStatusCode ? text : "")}");
            return string.IsNullOrWhiteSpace(text) ? default : JsonSerializer.Deserialize<JsonElement>(text);
        }
        var beforePlans = JsonSerializer.Serialize(await db.Plans.AsNoTracking().OrderBy(p => p.Id).ToListAsync());
        var legacy = new Restaurant { Id = Guid.NewGuid(), Name = "Existing contract " + serial, ContactEmail = $"old-{serial}@example.invalid" };
        db.Restaurants.Add(legacy);
        db.Subscriptions.Add(new() { Id = Guid.NewGuid(), RestaurantId = legacy.Id, PlanId = (await db.Plans.SingleAsync(p => p.Code == "basic")).Id,
            Status = SubscriptionStatus.Active, StartDateUtc = DateTime.UtcNow.AddMonths(-3), EndDateUtc = DateTime.UtcNow.AddMonths(9), AutoRenew = true, Notes = "Existing monthly agreement - preserve" });
        await db.SaveChangesAsync();
        var legacyBefore = JsonSerializer.Serialize(await db.Subscriptions.AsNoTracking().SingleAsync(s => s.RestaurantId == legacy.Id));
        var publicPlans = await Call(HttpMethod.Get, "api/website/plans");
        Assert.Equal(new decimal[] { 2999, 4999, 7999 }, publicPlans.EnumerateArray().Select(p => p.GetProperty("annualPriceInr").GetDecimal()));
        Assert.All(publicPlans.EnumerateArray(), p => Assert.False(p.TryGetProperty("monthlyPriceInr", out _)));
        var adminLogin = await Call(HttpMethod.Post, "api/sysadmin/login", new { username = "qa-local-admin", password = "Local-QA-Only-123!" });
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminLogin.GetProperty("token").GetString());
        var email = $"http-{serial}@example.invalid"; const string password = "Local-HTTP-QA-Only-123!";
        var onboard = await Call(HttpMethod.Post, "api/sysadmin/onboard", new { restaurantName = "HTTP Rewards QA " + serial, adminFirstName = "QA", adminLastName = "Tester", adminEmail = email, adminPassword = password, planCode = "basic" });
        var tenant = onboard.GetProperty("restaurantId").GetGuid();
        var trial = await db.Subscriptions.AsNoTracking().SingleAsync(s => s.RestaurantId == tenant);
        Assert.Equal(SubscriptionStatus.Trial, trial.Status); Assert.False(trial.AutoRenew); Assert.Equal(trial.StartDateUtc.AddMonths(1), trial.EndDateUtc);
        Assert.Equal("premium", (await db.Plans.SingleAsync(p => p.Id == trial.PlanId)).Code);
        var login = await Call(HttpMethod.Post, "api/auth/login", new { email, password });
        http.DefaultRequestHeaders.Authorization = new("Bearer", login.GetProperty("token").GetString());
        await Call(HttpMethod.Post, "api/restaurant-onboarding", new { name = "HTTP Rewards QA " + serial, address = "Local QA only", email, phone = "9876543210", acceptOrders = true,
            billing = new { mode = "Exclusive", rate = 5, billPrefix = "QA" } });
        var table = new RestaurantTable { Id = Guid.NewGuid(), RestaurantId = tenant, TableNumber = 1, IsActive = true, QRToken = Guid.NewGuid().ToString("N") };
        var category = new Category { Id = Guid.NewGuid(), RestaurantId = tenant, Name = "QA beverages" };
        var menu = new MenuItem { Id = Guid.NewGuid(), RestaurantId = tenant, Category = category, Name = "QA Tea", Price = 20, IsAvailable = true };
        var ingredient = new Ingredient { RestaurantId = tenant, Name = "QA Sugar", BaseUnit = "g", CurrentAverageCost = .5m };
        db.AddRange(table, category, menu, ingredient, new RecipeItem { RestaurantId = tenant, MenuItemId = menu.Id, Ingredient = ingredient, UsableQuantity = 10, YieldPercent = 100 },
            new StockMovement { RestaurantId = tenant, Ingredient = ingredient, QuantityChange = 1000, UnitSnapshot = "g", Reason = "OpeningBalance", UnitCostSnapshot = .5m, TotalCost = 500 });
        await db.SaveChangesAsync();
        var path = $"api/restaurants/{tenant}/visit-rewards";
        await Call(HttpMethod.Get, $"api/restaurants/{legacy.Id}/visit-rewards", expected: HttpStatusCode.Forbidden);
        await Call(HttpMethod.Put, path + "/program", new { enabled = true, menuItemId = menu.Id });
        var customer = await Call(HttpMethod.Post, $"api/restaurants/{tenant}/crm/customers", new { name = "HTTP QA Guest", phone = "9876543210", consentGiven = true }, HttpStatusCode.Created);
        var customerId = customer.GetProperty("id").GetGuid();
        // Four historical paid visits are test fixtures. The fifth visit, reward,
        // ordering, service and payment below are real HTTP requests against this API.
        var actor = login.GetProperty("user").GetProperty("id").GetGuid();
        for (var day = 1; day <= 4; day++)
        {
            var paid = new TableBill { RestaurantId = tenant, TableId = table.Id, TotalAmount = 100, Subtotal = 100, SettledAtUtc = DateTime.UtcNow.AddDays(-day), SettledByEmployeeId = actor, PaymentMethod = "Cash" };
            db.TableBills.Add(paid);
            db.VerifiedRewardVisits.Add(new() { RestaurantId = tenant, CustomerId = customerId, BillId = paid.Id, BusinessDate = DateOnly.FromDateTime(paid.SettledAtUtc.Value.AddMinutes(330)), VerifiedByEmployeeId = actor });
        }
        await db.SaveChangesAsync();
        var service = $"api/restaurants/{tenant}/service-desk";
        async Task<Guid> OrderAndServe()
        {
            var order = await Call(HttpMethod.Post, service + "/orders", new { operationId = Guid.NewGuid(), tableId = table.Id, items = new[] { new { menuItemId = menu.Id, quantity = 1 } } });
            var id = order.GetProperty("orderId").GetGuid();
            foreach (var status in new[] { "Accepted", "Preparing", "Ready", "Served" })
                await Call(HttpMethod.Patch, $"api/orders/{id}/status", new { restaurantId = tenant, status });
            return id;
        }
        await OrderAndServe();
        var billId = (await db.Orders.AsNoTracking().Where(o => o.RestaurantId == tenant).SingleAsync()).TableBillId!.Value;
        var fifth = await Call(HttpMethod.Get, service + $"/bills/{billId}");
        Assert.Equal(21, fifth.GetProperty("totalAmount").GetDecimal());
        var settle = new { operationId = Guid.NewGuid(), expectedRevision = fifth.GetProperty("revision").GetString(), expectedTotal = 21, paymentMethod = "Cash" };
        await Call(HttpMethod.Post, service + $"/bills/{billId}/settle", settle);
        await Call(HttpMethod.Post, path + "/visits", new { customerId, billId, confirmedPresent = true });
        var duplicate = await Call(HttpMethod.Post, path + "/visits", new { customerId, billId, confirmedPresent = true });
        Assert.True(duplicate.GetProperty("alreadyVerified").GetBoolean());
        var state = await Call(HttpMethod.Get, path);
        Assert.Equal(5, state.GetProperty("customers")[0].GetProperty("visits").GetInt32());
        var rewardId = state.GetProperty("rewards")[0].GetProperty("id").GetGuid();
        var orderOne = await OrderAndServe(); await OrderAndServe();
        var next = (await db.Orders.AsNoTracking().SingleAsync(o => o.Id == orderOne)).TableBillId!.Value;
        var review = await Call(HttpMethod.Get, path + $"/bills/{next}");
        Assert.Equal(42, review.GetProperty("totalAmount").GetDecimal());
        var line = (await db.OrderItems.AsNoTracking().SingleAsync(i => i.OrderId == orderOne)).Id;
        var redemption = new { billId = next, orderItemId = line, operationId = Guid.NewGuid(), expectedRevision = review.GetProperty("revision").GetString() };
        await Call(HttpMethod.Post, path + $"/{rewardId}/redeem", redemption);
        await Call(HttpMethod.Post, path + $"/{rewardId}/redeem", redemption);
        review = await Call(HttpMethod.Get, path + $"/bills/{next}");
        Assert.Equal(21, review.GetProperty("totalAmount").GetDecimal());
        Assert.Equal(990, await db.StockMovements.Where(m => m.RestaurantId == tenant).SumAsync(m => m.QuantityChange));
        var revision = review.GetProperty("revision").GetString();
        await Call(HttpMethod.Post, service + $"/bills/{next}/payments", new { operationId = Guid.NewGuid(), method = "Cash", amount = 10, expectedRevision = revision, expectedRemaining = 21 });
        Assert.Equal(990, await db.StockMovements.Where(m => m.RestaurantId == tenant).SumAsync(m => m.QuantityChange));
        var final = new { operationId = Guid.NewGuid(), method = "UPI", amount = 11, expectedRevision = revision, expectedRemaining = 11 };
        await Call(HttpMethod.Post, service + $"/bills/{next}/payments", final);
        await Call(HttpMethod.Post, service + $"/bills/{next}/payments", final);
        Assert.Equal(970, await db.StockMovements.Where(m => m.RestaurantId == tenant).SumAsync(m => m.QuantityChange));
        Assert.Equal(21, await db.BillPayments.Where(p => p.RestaurantId == tenant && p.TableBillId == next).SumAsync(p => p.Amount));
        state = await Call(HttpMethod.Get, path);
        Assert.Equal(5, state.GetProperty("totalRecordedRewardCost").GetDecimal());
        Assert.Equal("Redeemed", state.GetProperty("rewards")[0].GetProperty("state").GetString());
        Assert.Equal(15, await db.SettledBillItemCosts.Where(c => c.RestaurantId == tenant).SumAsync(c => c.TotalIngredientCost));
        Assert.False(await db.StockMovements.AnyAsync(m => m.RestaurantId == tenant && m.Reason.Contains("Waste")));
        var receipt = await Call(HttpMethod.Get, service + $"/bills/{next}/receipt");
        Assert.Equal(21, receipt.GetProperty("totalAmount").GetDecimal());
        Assert.Equal(0, receipt.GetProperty("remainingAmount").GetDecimal());
        var storedTrial = await db.Subscriptions.SingleAsync(s => s.RestaurantId == tenant);
        storedTrial.EndDateUtc = DateTime.UtcNow.AddSeconds(-1); await db.SaveChangesAsync();
        await Call(HttpMethod.Get, path);
        await Call(HttpMethod.Post, path + "/visits", new { customerId, billId = next, confirmedPresent = true }, HttpStatusCode.Forbidden);
        storedTrial.EndDateUtc = trial.EndDateUtc; await db.SaveChangesAsync();
        Assert.Equal(legacyBefore, JsonSerializer.Serialize(await db.Subscriptions.AsNoTracking().SingleAsync(s => s.RestaurantId == legacy.Id)));
        Assert.Equal(beforePlans, JsonSerializer.Serialize(await db.Plans.AsNoTracking().OrderBy(p => p.Id).ToListAsync()));
        http.DefaultRequestHeaders.Authorization = null;
        await Call(HttpMethod.Get, path, expected: HttpStatusCode.Unauthorized);
    }
}
