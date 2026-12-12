namespace ConstructOPX.Application.Features.Shop;

public static class PesoWords
{
    private static readonly string[] Small = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
        "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
    private static readonly string[] Tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
    private static readonly (long Value, string Name)[] Scales =
        [(1_000_000_000_000, "trillion"), (1_000_000_000, "billion"), (1_000_000, "million"), (1000, "thousand"), (100, "hundred")];

    public static string Format(long amount) =>
        $"{Words(amount / 100)} {(amount / 100 == 1 ? "peso" : "pesos")} and {amount % 100:00}/100";

    private static string Words(long n)
    {
        if (n < 20) return Small[n];
        if (n < 100) return Tens[n / 10] + (n % 10 == 0 ? "" : "-" + Small[n % 10]);
        var (scale, name) = Scales.First(x => n >= x.Value);
        return Words(n / scale) + " " + name + (n % scale == 0 ? "" : " " + Words(n % scale));
    }
}
