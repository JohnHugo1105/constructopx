# Repeated creates (client request id)

A double tap or a retry after a dropped connection sends the same create twice. These creates take an optional `clientRequestId` (a
string of at most 40 characters, chosen by the client once per form and kept until the save succeeds):

| Route | Answers a repeat with |
| --- | --- |
| `POST /api/projects` | the project the first request made |
| `POST /api/suppliers` (a firm: supplier, subcontractor or both) | the firm the first request made |
| `POST /api/users` | the user the first request made |
| `POST /api/payroll-holidays` | the holiday the first request made |

The repeat is answered with the original record and the same status as the first answer, never `409` for a name already taken and never a
second record. The id is unique per company (a filtered unique index over rows that have one), so the same id from another company
creates its own record. Leaving it out keeps the earlier behaviour. The Angular forms send one id per open form and renew it after a
successful save (`web/src/app/shared/request-id.ts`). Other creates (workers, attendance, payroll runs, purchase orders, bills, documents)
already took one; see their own API pages.
