namespace ConstructOPX.Domain.Features.Identity;

/// <summary>
/// The retired desktop app capped passwords at 15 characters, had no minimum, and stored them as plain text. This policy
/// asks for length (not tricks): at least 10 characters, a letter and a digit, not the username, not the company name and not a
/// password on the built-in list of common ones.
/// </summary>
public static class PasswordPolicy
{
    public const int MinimumLength = 10;
    public const int MaximumLength = 128;
    public const string TooCommon = "That password is too common. Choose one that is harder to guess.";

    public static IReadOnlyList<string> Check(string? password, string? username, string? companyName = null)
    {
        var problems = new List<string>();
        var value = password ?? "";
        if (value.Length < MinimumLength) problems.Add($"Use at least {MinimumLength} characters.");
        if (value.Length > MaximumLength) problems.Add($"Use at most {MaximumLength} characters.");
        if (!value.Any(char.IsLetter)) problems.Add("Include at least one letter.");
        if (!value.Any(char.IsDigit)) problems.Add("Include at least one number.");
        if (!string.IsNullOrWhiteSpace(username) && value.Contains(username.Trim(), StringComparison.OrdinalIgnoreCase))
            problems.Add("Don't include your username.");
        if (ContainsCompanyName(value, companyName)) problems.Add("Don't include your company name.");
        if (CommonPasswords.Contains(value)) problems.Add(TooCommon);
        return problems;
    }

    // The name as written, or with its spaces taken out ("GSG Builders" and "gsgbuilders"). Very short names are ignored: they match by chance.
    private static bool ContainsCompanyName(string password, string? companyName)
    {
        var name = (companyName ?? "").Trim();
        if (name.Length == 0) return false;
        var compact = string.Concat(name.Where(character => !char.IsWhiteSpace(character)));
        return (name.Length >= 4 && password.Contains(name, StringComparison.OrdinalIgnoreCase)) ||
               (compact.Length >= 4 && password.Contains(compact, StringComparison.OrdinalIgnoreCase));
    }
}
