using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ConstructOPX.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PayrollAndTimeClockAuditFixes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PayrollLines_TenantId_WorkerId_ThirteenthMonthYear",
                table: "PayrollLines");

            migrationBuilder.AddColumn<bool>(
                name: "Settled",
                table: "TimePunches",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "ThirteenthMonthDraftYear",
                table: "PayrollLines",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ThirteenthMonthEarlierMinor",
                table: "PayrollLines",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            // Existing scans of a day that already has attendance are settled, so the waiting-day reads skip them from the first request.
            migrationBuilder.Sql(@"
                EXEC(N'UPDATE punch SET Settled = 1
                FROM TimePunches AS punch
                WHERE punch.Status = ''Recorded'' AND EXISTS (
                    SELECT 1 FROM AttendanceEntries AS entry
                    WHERE entry.TenantId = punch.TenantId AND entry.WorkerId = punch.WorkerId AND entry.ProjectId = punch.ProjectId
                      AND entry.WorkDate = punch.WorkDate AND entry.Status = ''Recorded'');');");

            // A 13th-month line of a payroll still being prepared keeps the one-per-worker-and-year rule through the new column.
            migrationBuilder.Sql(@"
                EXEC(N'UPDATE line SET ThirteenthMonthDraftYear = line.ThirteenthMonthYear
                FROM PayrollLines AS line
                INNER JOIN PayrollRuns AS run ON run.Id = line.PayrollRunId AND run.TenantId = line.TenantId
                WHERE run.Status = ''Draft'' AND line.ThirteenthMonthYear IS NOT NULL;');");

            migrationBuilder.CreateIndex(
                name: "IX_TimePunches_Waiting",
                table: "TimePunches",
                columns: new[] { "TenantId", "ProjectId", "WorkDate" },
                filter: "[Settled] = 0")
                .Annotation("SqlServer:Include", new[] { "WorkerId", "Direction", "NotPostedHere", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_PayrollLines_TenantId_WorkerId_ThirteenthMonthDraftYear",
                table: "PayrollLines",
                columns: new[] { "TenantId", "WorkerId", "ThirteenthMonthDraftYear" },
                unique: true,
                filter: "[ThirteenthMonthDraftYear] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PayrollLines_TenantId_WorkerId_ThirteenthMonthYear",
                table: "PayrollLines",
                columns: new[] { "TenantId", "WorkerId", "ThirteenthMonthYear" },
                filter: "[ThirteenthMonthYear] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                EXEC(N'
                    IF EXISTS (SELECT 1 FROM [PayrollLines] WHERE [ThirteenthMonthEarlierMinor] <> 0)
                        THROW 51002, ''Cannot roll back while 13th-month payroll lines carry earlier payments.'', 1;
                    IF EXISTS (
                        SELECT 1 FROM [PayrollLines]
                        WHERE [ThirteenthMonthYear] IS NOT NULL
                        GROUP BY [TenantId], [WorkerId], [ThirteenthMonthYear]
                        HAVING COUNT_BIG(*) > 1
                    )
                        THROW 51003, ''Cannot restore the former 13th-month payroll index while worker-year records duplicate.'', 1;
                ');
                """);

            migrationBuilder.DropIndex(
                name: "IX_TimePunches_Waiting",
                table: "TimePunches");

            migrationBuilder.DropIndex(
                name: "IX_PayrollLines_TenantId_WorkerId_ThirteenthMonthDraftYear",
                table: "PayrollLines");

            migrationBuilder.DropIndex(
                name: "IX_PayrollLines_TenantId_WorkerId_ThirteenthMonthYear",
                table: "PayrollLines");

            migrationBuilder.DropColumn(
                name: "Settled",
                table: "TimePunches");

            migrationBuilder.DropColumn(
                name: "ThirteenthMonthDraftYear",
                table: "PayrollLines");

            migrationBuilder.DropColumn(
                name: "ThirteenthMonthEarlierMinor",
                table: "PayrollLines");

            migrationBuilder.CreateIndex(
                name: "IX_PayrollLines_TenantId_WorkerId_ThirteenthMonthYear",
                table: "PayrollLines",
                columns: new[] { "TenantId", "WorkerId", "ThirteenthMonthYear" },
                unique: true,
                filter: "[ThirteenthMonthYear] IS NOT NULL");
        }
    }
}
