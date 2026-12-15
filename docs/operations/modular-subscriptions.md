# Subscriptions and shop operations

## Choose what the company needs

Open **Admin → Subscription**. Select individual features, choose the number of months and review the price. A qualifying bundle applies automatically. Request the plan, follow the displayed instructions and give the operator the request number. Use **Check payment status** to refresh access. Cancel only unpaid requests. A request alone grants no access. There is no automatic debit, automatic renewal, proration or mid-term switch. Renew the current selection early or choose a different set once it expires. Review and export needed records before expiry. A subsequent term restores access to retained records.

| Configuration key | What it enables |
| --- | --- |
| Purchasing | Orders, approvals and receiving |
| Stock | Inventory, consumables, tool custody and inspected returns |
| Payroll | Payroll, statutory tables, time clock and devices |
| Billing | Construction progress billing, retention and collections |
| Subcontracts | Awards, claims and settlements |
| Planning | Progress, earned value and scheduling |
| Shop | Jobs, customer billing requests, receipts, credit and cheque tracking |
| Cash | Balances, transfers, expenses, recurring bills and closing |

For a workshop starting from scratch, choose Shop for customer work. Add Stock to issue materials and lend tools. Add Cash to reconcile money and plan bills. Shop includes its own customer billing. Project Billing is independent. Core project controls have no subscription fee in this implementation. Companies with Subcontracts can open Suppliers without purchasing the order workflow. Shop and Cash currently require company accounts in PHP. These choices are unavailable in other operating currencies. The company cannot switch currency during a pending or active register term. Standalone inventory and employee loans work regardless of the operating currency.

**At the counter** use Shop → New job. For quick sales enter the description, price and account. For account work include the customer and due date. For internal work identify the receiving department or equipment. An accountant or administrator may attach a project. Clear Work released when work is still pending. Update stages in Details and progress. Warehouse issues belong in Stock → Employee supplies. Enter only material costs outside stock on the job.

**For collections** filter jobs by customer, select the relevant jobs and create a billing request or take a payment. Reopen the statement to print the current balance. On an open day, void an erroneous unpaid job with a reason. The original line remains marked void and excluded from the amount requested. Record cheques under Payments when they clear or return. Use Daily report for sales by job date and collections by posting date. Each department receives only its share of a multi-job payment. Sales, collections and direct contribution answer different questions.

**At close** start with opening balances for the three accounts. Use Funding received for later injections of working capital. They affect balances separately from collections. Use one transfer for a wallet cash-out. Record outgoing payments separately from scheduled bills. Filter Movements and bills by pending status and due date. Reconcile all three accounts before closing. A variance is documented and does not silently overwrite book balances. Job and cash register CSV exports accept up to 5,000 matching records. Narrow the date range for larger registers. Exports support review and do not file returns.

**Access** follows the role and company plan. Shop Clerks can manage shop work and customer payments. They have ordinary project directory access, with no payroll or company cash access from this role. Administrators and Accountants handle project charges and cash. Warehouse Keepers and Administrators issue and return stock. A warehouse employee can link a consumable by job number when Shop is active without getting customer or accounting access.

## Configure the operator service

Apply migration `20261212091755_ModularShopOperations` before serving the new code. Back up first. Use a forward correction after live use because rolling down would drop financial tables. Existing organizations retain the six pre-shop features. New organizations start with core access. The development seeder creates an all-inclusive demo.

Use the API's normal configuration source. Set `Subscriptions__MonthlyMinor__<key>` to an integer in PHP centavos from 1 through 100000000 for each feature on sale. Set `Subscriptions__Instructions` to approved offline payment instructions. For a bundle, set `Subscriptions__Bundles__0__Name`, `Subscriptions__Bundles__0__MonthlyMinor` and consecutive `Subscriptions__Bundles__0__Modules__0`, `...__1` keys using the names above. Replace index 0 for later bundles. Restart the API after changes. Requote before accepting a changed price. Only Development ships example rates. Missing rates prevent purchases of those features. Missing instructions prevent new orders. No production rate card is supplied.

## Confirm an offline payment

1. From the trusted deployment environment, match the request number against the pending SubscriptionOrders record, its TenantId, the company and the independent proof of payment. Verify currency PHP, exact TotalMinor and a unique receipt reference. Do not rely on a customer screenshot alone.
2. From the published API directory with the normal database configuration, run the following command. Replace the placeholders and enter the verified receipt reference on standard input. Keep it out of command arguments and logs.

```text
dotnet ConstructOPX.Api.dll confirm-plan <tenant-guid> <order-guid> <amount-centavos>
```

3. A successful confirmation returns the order number and exit code 0. A mismatched or cancelled order cannot activate. The identical confirmation can safely be retried. Check order status before resolving a duplicate receipt. Only one pending order per tenant and one use per normalized receipt are allowed. There is no confirmation HTTP route. The audit trail records that the deployment operator confirmed the payment, not which person ran the command, so keep your own record of who did. A session refresh applies the new permissions. Other active sessions can cache grants for up to 15 seconds. Expiry is checked against the current time on each request.

The operator command records a verified payment. It never transfers funds, sends messages or connects to a payment provider. A sign-in role alone does not confer deployment access. Limit host and database access accordingly.
