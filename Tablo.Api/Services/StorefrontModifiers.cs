using Tablo.Api.Entities;

namespace Tablo.Api.Services;

public static class StorefrontModifiers
{
    public sealed record Result(IReadOnlyList<ModifierOption> Options, string? Error);

    public static Result Validate(MenuItem item, Guid restaurantId, IEnumerable<string> requested)
    {
        var groups = item.ModifierGroups.Select(link => link.ModifierGroup)
            .Where(g => g.IsActive && g.RestaurantId == restaurantId).DistinctBy(g => g.Id).ToList();
        var available = groups.SelectMany(g => g.Options)
            .Where(o => o.IsAvailable && o.RestaurantId == restaurantId).ToDictionary(o => o.Id);
        var selected = new List<ModifierOption>();
        var seen = new HashSet<Guid>();
        foreach (var value in requested)
        {
            if (!Guid.TryParse(value, out var id) || !seen.Add(id) || !available.TryGetValue(id, out var option))
                return new([], "A modifier is invalid, duplicated or unavailable. Refresh your cart.");
            selected.Add(option);
        }
        foreach (var group in groups)
        {
            var count = selected.Count(o => o.ModifierGroupId == group.Id);
            if (count < group.MinSelections || count > group.MaxSelections)
                return new([], $"Choose between {group.MinSelections} and {group.MaxSelections} options for {group.Name}.");
        }
        return new(selected, null);
    }
}
