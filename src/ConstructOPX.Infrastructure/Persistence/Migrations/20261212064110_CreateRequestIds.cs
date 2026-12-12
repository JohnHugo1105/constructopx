using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ConstructOPX.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CreateRequestIds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ClientRequestId",
                table: "Users",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClientRequestId",
                table: "Suppliers",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClientRequestId",
                table: "Projects",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClientRequestId",
                table: "CompanyHolidays",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Users_TenantId_ClientRequestId",
                table: "Users",
                columns: new[] { "TenantId", "ClientRequestId" },
                unique: true,
                filter: "[ClientRequestId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Suppliers_TenantId_ClientRequestId",
                table: "Suppliers",
                columns: new[] { "TenantId", "ClientRequestId" },
                unique: true,
                filter: "[ClientRequestId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Projects_TenantId_ClientRequestId",
                table: "Projects",
                columns: new[] { "TenantId", "ClientRequestId" },
                unique: true,
                filter: "[ClientRequestId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_CompanyHolidays_TenantId_ClientRequestId",
                table: "CompanyHolidays",
                columns: new[] { "TenantId", "ClientRequestId" },
                unique: true,
                filter: "[ClientRequestId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                EXEC(N'
                    IF EXISTS (SELECT 1 FROM [Users] WHERE [ClientRequestId] IS NOT NULL)
                        OR EXISTS (SELECT 1 FROM [Suppliers] WHERE [ClientRequestId] IS NOT NULL)
                        OR EXISTS (SELECT 1 FROM [Projects] WHERE [ClientRequestId] IS NOT NULL)
                        OR EXISTS (SELECT 1 FROM [CompanyHolidays] WHERE [ClientRequestId] IS NOT NULL)
                        THROW 51005, ''Cannot roll back CreateRequestIds while create request identifiers are recorded.'', 1;
                ');
                """);

            migrationBuilder.DropIndex(
                name: "IX_Users_TenantId_ClientRequestId",
                table: "Users");

            migrationBuilder.DropIndex(
                name: "IX_Suppliers_TenantId_ClientRequestId",
                table: "Suppliers");

            migrationBuilder.DropIndex(
                name: "IX_Projects_TenantId_ClientRequestId",
                table: "Projects");

            migrationBuilder.DropIndex(
                name: "IX_CompanyHolidays_TenantId_ClientRequestId",
                table: "CompanyHolidays");

            migrationBuilder.DropColumn(
                name: "ClientRequestId",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ClientRequestId",
                table: "Suppliers");

            migrationBuilder.DropColumn(
                name: "ClientRequestId",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "ClientRequestId",
                table: "CompanyHolidays");
        }
    }
}
