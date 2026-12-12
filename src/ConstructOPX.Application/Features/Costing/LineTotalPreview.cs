using ConstructOPX.Domain.Features.Costing;

namespace ConstructOPX.Application.Features.Costing;

/// <param name="TotalMinor">Quantity times unit cost in minor units, rounded the way a saved line is, or null while the two figures do not make a line.</param>
public sealed record LineTotalPreviewDto(long? TotalMinor);

/// <summary>
/// The "Line total" shown while a budget, cost or order line is being typed. It is the one rounding rule the saved line uses
/// (<see cref="LineAmounts"/>), so the preview and the saved figure never disagree. It reads and writes nothing.
/// </summary>
public static class LineTotalPreview
{
    public static LineTotalPreviewDto Of(decimal quantity, long unitCostMinor)
    {
        if (quantity <= 0m || unitCostMinor < 0) return new LineTotalPreviewDto(null);
        try
        {
            return new LineTotalPreviewDto(LineAmounts.Calculate(quantity, unitCostMinor, VatTreatment.Exempt, 0).GrossMinor);
        }
        catch (Exception ex) when (ex is OverflowException or ArgumentOutOfRangeException)
        {
            // Beyond what a line can hold: there is no total to show.
            return new LineTotalPreviewDto(null);
        }
    }
}
