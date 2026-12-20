namespace Tablo.Api.Services;

public static class GoogleReviewLinks
{
    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        value = value.Trim();
        string[] hosts = ["g.page", "google.com", "www.google.com", "maps.google.com", "search.google.com",
            "maps.app.goo.gl", "google.co.in", "www.google.co.in", "maps.google.co.in"];
        if (value.Length > 2048 || value.Any(char.IsControl) || !Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
            uri.Scheme != Uri.UriSchemeHttps || !uri.IsDefaultPort || uri.UserInfo.Length != 0 ||
            !hosts.Contains(uri.Host, StringComparer.OrdinalIgnoreCase))
            throw new ArgumentException("Enter a valid HTTPS Google review or Google Maps link.");
        return uri.AbsoluteUri;
    }
}
