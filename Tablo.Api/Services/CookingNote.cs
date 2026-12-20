namespace Tablo.Api.Services;

public static class CookingNote
{
    public static string? Normalize(string? input)
    {
        if (string.IsNullOrWhiteSpace(input)) return null;
        // Keep each note on a single ticket line and reject printer control codes.
        var value = input.ReplaceLineEndings(" ").Replace('\t', ' ').Trim();
        if (value.Length > 255 || value.Any(char.IsControl))
            throw new ArgumentException("Use up to 255 printable characters for cooking notes.");
        return value;
    }
}
