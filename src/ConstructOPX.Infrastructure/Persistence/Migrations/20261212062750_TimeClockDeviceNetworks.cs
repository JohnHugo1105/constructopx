using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ConstructOPX.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TimeClockDeviceNetworks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AllowedNetworks",
                table: "TimeClockDevices",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastSeenAddress",
                table: "TimeClockDevices",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                EXEC(N'
                    IF EXISTS (
                        SELECT 1 FROM [TimeClockDevices]
                        WHERE [AllowedNetworks] IS NOT NULL OR [LastSeenAddress] IS NOT NULL
                    )
                        THROW 51004, ''Cannot roll back TimeClockDeviceNetworks while device networks or source addresses are recorded.'', 1;
                ');
                """);

            migrationBuilder.DropColumn(
                name: "AllowedNetworks",
                table: "TimeClockDevices");

            migrationBuilder.DropColumn(
                name: "LastSeenAddress",
                table: "TimeClockDevices");
        }
    }
}
