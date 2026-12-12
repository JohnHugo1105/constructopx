using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ConstructOPX.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SignInLimitsAndKnownAddresses : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Retain legacy sign-in columns for rollback to the previous application image.
            migrationBuilder.Sql("ALTER TABLE [Users] ADD CONSTRAINT [DF_Users_FailedSignInCount_Compatibility] DEFAULT (0) FOR [FailedSignInCount];");

            migrationBuilder.AddColumn<string>(
                name: "SourceAddress",
                table: "AuditEntries",
                type: "nvarchar(45)",
                maxLength: 45,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "UserKnownAddresses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Salt = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    AddressHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    LastSeenUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserKnownAddresses", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_UserKnownAddresses_UserId",
                table: "UserKnownAddresses",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                EXEC(N'
                    IF EXISTS (SELECT 1 FROM [AuditEntries] WHERE [SourceAddress] IS NOT NULL)
                        OR EXISTS (SELECT 1 FROM [UserKnownAddresses])
                        THROW 51001, ''Cannot roll back SignInLimitsAndKnownAddresses while sign-in addresses are recorded.'', 1;
                ');
                """);

            migrationBuilder.DropTable(
                name: "UserKnownAddresses");

            migrationBuilder.DropColumn(
                name: "SourceAddress",
                table: "AuditEntries");

            migrationBuilder.Sql("ALTER TABLE [Users] DROP CONSTRAINT [DF_Users_FailedSignInCount_Compatibility];");
        }
    }
}
