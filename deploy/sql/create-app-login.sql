-- Creates the database (if missing) and the least-privilege login the API connects with.
--
--   export CONSTRUCTOPX_APP_DB_PASSWORD='<a strong password with no single quote and no "$(">'
--   sqlcmd -I -C -b -S <server> -U <administrator> -i deploy/sql/create-app-login.sql        (password in SQLCMDPASSWORD)
--
-- The password is read from the CONSTRUCTOPX_APP_DB_PASSWORD environment variable (sqlcmd scripting variable), so it never appears on a command
-- line. The login can read and write ConstructOPX tables and nothing else: it cannot change the schema, and it has no server-level rights.
-- Migrations are applied separately by an administrator (docs/operations/database-and-migrations.md). Safe to run again: it resets the
-- application login's password to the current value of the variable, which is also how the password is rotated.
--
-- Financial records are voided and never deleted, and the activity log is append-only. The database now enforces that for this login, so a
-- bug or a stolen application credential cannot silently erase them (the denials below). They are applied to the tables that exist when the
-- script runs: run it again after applying migrations, and again after any migration that adds one of the tables named below.
SET NOCOUNT ON;

IF DB_ID(N'ConstructOpx') IS NULL CREATE DATABASE [ConstructOpx];
GO

DECLARE @password nvarchar(128) = N'$(CONSTRUCTOPX_APP_DB_PASSWORD)';
IF LEN(@password) < 12 THROW 50000, 'CONSTRUCTOPX_APP_DB_PASSWORD must be set to a password of at least 12 characters.', 1;

DECLARE @sql nvarchar(max);
IF SUSER_ID(N'constructopx_app') IS NULL
    SET @sql = N'CREATE LOGIN [constructopx_app] WITH PASSWORD = ' + QUOTENAME(@password, '''') + N', CHECK_POLICY = ON, DEFAULT_DATABASE = [ConstructOpx];';
ELSE
    SET @sql = N'ALTER LOGIN [constructopx_app] WITH PASSWORD = ' + QUOTENAME(@password, '''') + N';';
EXEC (@sql);
GO

USE [ConstructOpx];
IF USER_ID(N'constructopx_app') IS NULL CREATE USER [constructopx_app] FOR LOGIN [constructopx_app] WITH DEFAULT_SCHEMA = [dbo];
ALTER ROLE db_datareader ADD MEMBER [constructopx_app];
ALTER ROLE db_datawriter ADD MEMBER [constructopx_app];
GO
GO

-- DENY beats the db_datawriter grant above. Protected, with the reason:
--   DELETE denied on the financial records that are voided or reversed, never deleted: cost entries, budget lines (removal is a status),
--   client invoices and payments, subcontracts with their claims, payments and variations, purchase orders, goods receipts and their lines, stock
--   movements, payroll runs, change orders, bonds and their events, statutory remittance schedules, worker pay-rate history, shop jobs,
--   shop account entries with their payment shares, day closes, stock issues, operation receipts and subscription orders.
--   DELETE and UPDATE denied on AuditEntries (the activity log), which is only ever added to.
-- Deliberately NOT protected, because the application legitimately deletes from them: draft lines that are replaced when a draft is edited or
-- recalculated (ChangeOrderLines, PurchaseOrderLines, PayrollLines, PayrollAllocations, PayrollDeductions, PayrollHolidayPays,
-- ScheduleActivityLines, StatutoryScheduleRows), StockBalances (a balance row goes when it reaches zero), UserKnownAddresses (the sign-in
-- addresses a person has used, pruned and cleared on deactivation) and CompanyHolidays (a holiday can be removed). Everything else (projects, users,
-- workers, suppliers, documents) is archived by the application, not deleted, but is not locked here.
DECLARE @protected TABLE (TableName sysname NOT NULL PRIMARY KEY);
INSERT INTO @protected (TableName) VALUES
    (N'CostEntries'), (N'BudgetLines'), (N'ClientInvoices'), (N'ClientPayments'),
    (N'Subcontracts'), (N'SubcontractClaims'), (N'SubcontractPayments'), (N'SubcontractVariations'),
    (N'PurchaseOrders'), (N'GoodsReceipts'), (N'GoodsReceiptLines'), (N'StockMovements'),
    (N'PayrollRuns'), (N'ChangeOrders'), (N'Bonds'), (N'BondEvents'), (N'StatutorySchedules'), (N'WorkerRates'),
    (N'ShopJobs'), (N'ShopAccountEntries'), (N'ShopPaymentShares'), (N'ShopCloses'), (N'StockIssues'), (N'OperationReceipts'),
    (N'SubscriptionOrders'),
    (N'AuditEntries');

DECLARE @table sysname, @deny nvarchar(max);
DECLARE denials CURSOR LOCAL FAST_FORWARD FOR SELECT TableName FROM @protected;
OPEN denials;
FETCH NEXT FROM denials INTO @table;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(N'dbo.' + QUOTENAME(@table), N'U') IS NULL
        PRINT N'Not protected yet (the table does not exist): ' + @table + N'. Run this script again after the migrations are applied.';
    ELSE
    BEGIN
        SET @deny = N'DENY DELETE ON [dbo].' + QUOTENAME(@table) + N' TO [constructopx_app];';
        IF @table = N'AuditEntries' SET @deny = @deny + N' DENY UPDATE ON [dbo].' + QUOTENAME(@table) + N' TO [constructopx_app];';
        EXEC (@deny);
    END
    FETCH NEXT FROM denials INTO @table;
END
CLOSE denials;
DEALLOCATE denials;
GO
PRINT 'The constructopx_app login is ready.';
