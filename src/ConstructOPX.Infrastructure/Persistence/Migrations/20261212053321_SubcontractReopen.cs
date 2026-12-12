using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ConstructOPX.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SubcontractReopen : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ReopenReason",
                table: "Subcontracts",
                type: "nvarchar(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ReopenedAtUtc",
                table: "Subcontracts",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReopenedByUserId",
                table: "Subcontracts",
                type: "uniqueidentifier",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                EXEC(N'
                    IF EXISTS (
                        SELECT 1 FROM [Subcontracts]
                        WHERE [ReopenReason] IS NOT NULL OR [ReopenedAtUtc] IS NOT NULL OR [ReopenedByUserId] IS NOT NULL
                    )
                        THROW 51000, ''Cannot roll back SubcontractReopen while subcontract reopening evidence exists.'', 1;
                ');
                """);

            migrationBuilder.DropColumn(
                name: "ReopenReason",
                table: "Subcontracts");

            migrationBuilder.DropColumn(
                name: "ReopenedAtUtc",
                table: "Subcontracts");

            migrationBuilder.DropColumn(
                name: "ReopenedByUserId",
                table: "Subcontracts");
        }
    }
}
