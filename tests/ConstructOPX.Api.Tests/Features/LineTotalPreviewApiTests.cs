using ConstructOPX.Api.Tests.Infrastructure;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.TestSupport;
using static ConstructOPX.Api.Tests.Features.CostingTestKit;

namespace ConstructOPX.Api.Tests.Features;

/// <summary>The "Line total" a form shows while a line is typed comes from the server, so it uses the same rounding as the saved line (audit WEB-12).</summary>
public sealed class LineTotalPreviewApiTests : IClassFixture<ConstructOpxApiFactory>
{
    private readonly ConstructOpxApiFactory _factory;

    public LineTotalPreviewApiTests(ConstructOpxApiFactory factory) => _factory = factory;

    [SqlServerTheory]
    [InlineData("0.1", 30L, 3L)]
    [InlineData("123.4567", 580000L, 71_604_886L)]
    [InlineData("1.5", 1L, 2L)]
    [InlineData("0.0001", 5000L, 1L)]
    public async Task The_total_is_the_quantity_times_the_unit_cost_rounded_half_away_from_zero(string quantity, long unitCostMinor, long expected)
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;

        var preview = await client.GetAsync<LineTotalPreviewDto>($"/api/costing/line-total?quantity={quantity}&unitCostMinor={unitCostMinor}");

        Assert.Equal(expected, preview.TotalMinor);
    }

    [SqlServerTheory]
    [InlineData("0", 100L)]
    [InlineData("-2", 100L)]
    [InlineData("2", -1L)]
    [InlineData("79228162514264337593543950335", 9_000_000_000_000L)]
    public async Task There_is_no_total_while_the_figures_do_not_make_a_line(string quantity, long unitCostMinor)
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;

        var preview = await client.GetAsync<LineTotalPreviewDto>($"/api/costing/line-total?quantity={quantity}&unitCostMinor={unitCostMinor}");

        Assert.Null(preview.TotalMinor);
    }
}
