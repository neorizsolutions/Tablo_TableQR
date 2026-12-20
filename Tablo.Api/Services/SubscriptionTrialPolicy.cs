using System.Text.Json;
using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public static class SubscriptionTrialPolicy
{
    public static Subscription CreatePremiumTrial(Guid restaurantId, Guid planId, DateTime now) => new()
    {
        Id = Guid.NewGuid(), RestaurantId = restaurantId, PlanId = planId,
        Status = SubscriptionStatus.Trial, StartDateUtc = now, EndDateUtc = now.AddMonths(1),
        AutoRenew = false, Notes = "One-month Premium trial; paid activation requires Super Admin."
    };

    public static bool IsExpired(Subscription? subscription, DateTime now) =>
        subscription?.Status == SubscriptionStatus.Trial && subscription.EndDateUtc <= now;

    public static SubscriptionStatus EffectiveStatus(Subscription subscription, DateTime now) =>
        IsExpired(subscription, now) ? SubscriptionStatus.Expired : subscription.Status;

    // Read-only access retains the same plan and employee menu restrictions.
    public static bool AllowsRead(HttpContext context, Guid restaurantId, string capability)
    {
        if (!HttpMethods.IsGet(context.Request.Method) ||
            context.Items[typeof(SubscriptionTrialPolicy)] is not Subscription subscription ||
            subscription.RestaurantId != restaurantId) return false;
        try
        {
            return JsonSerializer.Deserialize<List<string>>(subscription.Plan?.FeaturesJson ?? "[]")?
                .Contains(capability, StringComparer.OrdinalIgnoreCase) == true;
        }
        catch (JsonException) { return false; }
    }
}
