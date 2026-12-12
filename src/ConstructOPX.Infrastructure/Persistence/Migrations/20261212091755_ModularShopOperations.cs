using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ConstructOPX.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ModularShopOperations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "IncludedModules",
                table: "Organizations",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "PaidModules",
                table: "Organizations",
                type: "int",
                nullable: false,
                defaultValue: 0);

            // Only companies present at upgrade retain the six pre-subscription modules. New companies start with core.
            migrationBuilder.Sql("EXEC(N'UPDATE [Organizations] SET [IncludedModules] = 63')");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "PaidThroughUtc",
                table: "Organizations",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "OperationReceipts",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    ResultId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OperationReceipts", x => new { x.TenantId, x.RequestId });
                });

            migrationBuilder.CreateTable(
                name: "ShopAccountEntries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    State = table.Column<int>(type: "int", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Due = table.Column<DateOnly>(type: "date", nullable: true),
                    PostedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    ReversedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    Description = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Reference = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    Payee = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    Tin = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    Address = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    Department = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    Currency = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    Account = table.Column<int>(type: "int", nullable: false),
                    Destination = table.Column<int>(type: "int", nullable: true),
                    AmountMinor = table.Column<long>(type: "bigint", nullable: false),
                    Tax = table.Column<int>(type: "int", nullable: false),
                    VatMinor = table.Column<long>(type: "bigint", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShopAccountEntries", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ShopCloses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    CashMinor = table.Column<long>(type: "bigint", nullable: false),
                    GCashMinor = table.Column<long>(type: "bigint", nullable: false),
                    BankMinor = table.Column<long>(type: "bigint", nullable: false),
                    CountedCashMinor = table.Column<long>(type: "bigint", nullable: false),
                    CountedGCashMinor = table.Column<long>(type: "bigint", nullable: false),
                    CountedBankMinor = table.Column<long>(type: "bigint", nullable: false),
                    Explanation = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShopCloses", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ShopJobs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Number = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Department = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(180)", maxLength: 180, nullable: false),
                    Customer = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Address = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    Tin = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    Reference = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    Notes = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    Due = table.Column<DateOnly>(type: "date", nullable: true),
                    Promised = table.Column<DateOnly>(type: "date", nullable: true),
                    ProjectId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    Stage = table.Column<int>(type: "int", nullable: false),
                    Statement = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    BilledOn = table.Column<DateOnly>(type: "date", nullable: true),
                    VoidReason = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    Quantity = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    UnitPriceMinor = table.Column<long>(type: "bigint", nullable: false),
                    DiscountMinor = table.Column<long>(type: "bigint", nullable: false),
                    CommissionMinor = table.Column<long>(type: "bigint", nullable: false),
                    LaborMinor = table.Column<long>(type: "bigint", nullable: false),
                    MaterialsMinor = table.Column<long>(type: "bigint", nullable: false),
                    IssuedMinor = table.Column<long>(type: "bigint", nullable: false),
                    AmountMinor = table.Column<long>(type: "bigint", nullable: false),
                    Tax = table.Column<int>(type: "int", nullable: false),
                    VatMinor = table.Column<long>(type: "bigint", nullable: false),
                    PaidMinor = table.Column<long>(type: "bigint", nullable: false),
                    PendingMinor = table.Column<long>(type: "bigint", nullable: false),
                    Currency = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShopJobs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "StockIssues",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    WorkerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Employee = table.Column<string>(type: "nvarchar(320)", maxLength: 320, nullable: false),
                    ItemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Item = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    JobId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Department = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Due = table.Column<DateOnly>(type: "date", nullable: true),
                    ReturnedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    Quantity = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: false),
                    Outstanding = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: false),
                    Loan = table.Column<bool>(type: "bit", nullable: false),
                    Inspection = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    AmountMinor = table.Column<long>(type: "bigint", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StockIssues", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "SubscriptionOrders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Selection = table.Column<int>(type: "int", nullable: false),
                    Breakdown = table.Column<string>(type: "nvarchar(1400)", maxLength: 1400, nullable: false),
                    RequestKey = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    QuoteKey = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Months = table.Column<int>(type: "int", nullable: false),
                    TotalMinor = table.Column<long>(type: "bigint", nullable: false),
                    Receipt = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    StartsAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    EndsAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Cancelled = table.Column<bool>(type: "bit", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SubscriptionOrders", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ShopPaymentShares",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EntryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AmountMinor = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShopPaymentShares", x => new { x.TenantId, x.EntryId, x.JobId });
                    table.ForeignKey(
                        name: "FK_ShopPaymentShares_ShopAccountEntries_EntryId",
                        column: x => x.EntryId,
                        principalTable: "ShopAccountEntries",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopPaymentShares_ShopJobs_JobId",
                        column: x => x.JobId,
                        principalTable: "ShopJobs",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ShopAccountEntries_TenantId_Account_Kind",
                table: "ShopAccountEntries",
                columns: new[] { "TenantId", "Account", "Kind" });

            migrationBuilder.CreateIndex(
                name: "IX_ShopAccountEntries_TenantId_Date_Id",
                table: "ShopAccountEntries",
                columns: new[] { "TenantId", "Date", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_ShopAccountEntries_TenantId_PostedOn",
                table: "ShopAccountEntries",
                columns: new[] { "TenantId", "PostedOn" });

            migrationBuilder.CreateIndex(
                name: "IX_ShopAccountEntries_TenantId_State_Due",
                table: "ShopAccountEntries",
                columns: new[] { "TenantId", "State", "Due" });

            migrationBuilder.CreateIndex(
                name: "IX_ShopCloses_TenantId_Date",
                table: "ShopCloses",
                columns: new[] { "TenantId", "Date" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ShopJobs_TenantId_Customer_Tin",
                table: "ShopJobs",
                columns: new[] { "TenantId", "Customer", "Tin" });

            migrationBuilder.CreateIndex(
                name: "IX_ShopJobs_TenantId_Date_Id",
                table: "ShopJobs",
                columns: new[] { "TenantId", "Date", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_ShopJobs_TenantId_Number",
                table: "ShopJobs",
                columns: new[] { "TenantId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ShopJobs_TenantId_Statement",
                table: "ShopJobs",
                columns: new[] { "TenantId", "Statement" });

            migrationBuilder.CreateIndex(
                name: "IX_ShopPaymentShares_EntryId",
                table: "ShopPaymentShares",
                column: "EntryId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopPaymentShares_JobId",
                table: "ShopPaymentShares",
                column: "JobId");

            migrationBuilder.CreateIndex(
                name: "IX_StockIssues_TenantId_Date_Id",
                table: "StockIssues",
                columns: new[] { "TenantId", "Date", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_StockIssues_TenantId_WorkerId_Due",
                table: "StockIssues",
                columns: new[] { "TenantId", "WorkerId", "Due" });

            migrationBuilder.CreateIndex(
                name: "IX_SubscriptionOrders_Receipt",
                table: "SubscriptionOrders",
                column: "Receipt",
                unique: true,
                filter: "[Receipt] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SubscriptionOrders_TenantId",
                table: "SubscriptionOrders",
                column: "TenantId",
                unique: true,
                filter: "[Receipt] IS NULL AND [Cancelled] = 0");

            migrationBuilder.CreateIndex(
                name: "IX_SubscriptionOrders_TenantId_EndsAtUtc",
                table: "SubscriptionOrders",
                columns: new[] { "TenantId", "EndsAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_SubscriptionOrders_TenantId_RequestKey",
                table: "SubscriptionOrders",
                columns: new[] { "TenantId", "RequestKey" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OperationReceipts");

            migrationBuilder.DropTable(
                name: "ShopCloses");

            migrationBuilder.DropTable(
                name: "ShopPaymentShares");

            migrationBuilder.DropTable(
                name: "StockIssues");

            migrationBuilder.DropTable(
                name: "SubscriptionOrders");

            migrationBuilder.DropTable(
                name: "ShopAccountEntries");

            migrationBuilder.DropTable(
                name: "ShopJobs");

            migrationBuilder.DropColumn(
                name: "IncludedModules",
                table: "Organizations");

            migrationBuilder.DropColumn(
                name: "PaidModules",
                table: "Organizations");

            migrationBuilder.DropColumn(
                name: "PaidThroughUtc",
                table: "Organizations");
        }
    }
}
