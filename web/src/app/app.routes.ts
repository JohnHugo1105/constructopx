import { Routes } from '@angular/router';
import { leaveGuard } from './core/navigation/leave-guard';
import { NEEDS_ACTION_PERMISSIONS, Permission } from './core/session/permissions';
import {
  adminGuard,
  authGuard,
  guestGuard,
  homeGuard,
  permissionGuard,
  setupGuard,
} from './core/session/auth-guards';

/**
 * The route map. Every signed-in page lives under the Shell. Each section is a lazy child route file that owns its own paths:
 * to add a section, add a line here, a nav entry in core/layout/navigation.ts, and a `*.routes.ts` file in the feature folder.
 * A section's guard sits on the route that loads it, so the code is not even downloaded by someone who may not use it.
 */
export const routes: Routes = [
  {
    path: 'sign-in',
    title: 'Sign in',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/sign-in-page').then((m) => m.SignInPage),
  },
  {
    path: 'setup',
    title: 'Set up your company',
    canActivate: [setupGuard],
    loadComponent: () => import('./features/auth/setup-page').then((m) => m.SetupPage),
  },
  {
    // The time clock kiosk at the site gate: no signed-in person and no menu. It proves itself with the device key kept on the tablet.
    path: 'kiosk',
    title: 'Time clock',
    loadComponent: () => import('./features/timeclock/kiosk-page').then((m) => m.KioskPage),
  },
  {
    // Loaded side by side with the page it frames, so sign-in and the kiosk do not download the menu.
    path: '',
    loadComponent: () => import('./core/layout/shell').then((m) => m.Shell),
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      { path: '', pathMatch: 'full', canActivate: [homeGuard], children: [] },
      {
        path: 'change-password',
        title: 'Change your password',
        loadComponent: () =>
          import('./features/auth/change-password-page').then((m) => m.ChangePasswordPage),
      },
      {
        path: 'shop',
        title: 'Shop',
        canActivate: [permissionGuard(Permission.shopManage)],
        canDeactivate: [leaveGuard],
        loadComponent: () => import('./features/operations/shop-page').then((m) => m.ShopPage),
      },
      {
        path: 'cash',
        title: 'Cash',
        canActivate: [permissionGuard(Permission.cashManage)],
        canDeactivate: [leaveGuard],
        loadComponent: () => import('./features/operations/cash-page').then((m) => m.CashPage),
      },
      {
        path: 'supplies',
        title: 'Employee supplies',
        canActivate: [permissionGuard(Permission.inventoryManage)],
        canDeactivate: [leaveGuard],
        loadComponent: () =>
          import('./features/operations/supplies-page').then((m) => m.SuppliesPage),
      },
      {
        path: 'today',
        title: 'Today',
        canActivate: [permissionGuard(Permission.costsRead, ...NEEDS_ACTION_PERMISSIONS)],
        loadChildren: () => import('./features/today/today.routes').then((m) => m.TODAY_ROUTES),
      },
      // Bookmarks from before Today and Projects took over these two pages.
      { path: 'dashboard', redirectTo: 'projects' },
      { path: 'needs-action', redirectTo: 'today' },
      {
        path: 'projects',
        title: 'Projects',
        canActivate: [permissionGuard(Permission.projectsRead)],
        loadChildren: () =>
          import('./features/projects/projects.routes').then((m) => m.PROJECT_ROUTES),
      },
      {
        path: 'workers',
        title: 'Workers',
        canActivate: [permissionGuard(Permission.workforceRead)],
        loadChildren: () =>
          import('./features/workforce/workforce.routes').then((m) => m.WORKFORCE_ROUTES),
      },
      {
        path: 'time-clock',
        title: 'Time clock review',
        canActivate: [permissionGuard(Permission.timeClockReview, Permission.timeClockManage)],
        loadChildren: () =>
          import('./features/timeclock/timeclock.routes').then((m) => m.TIME_CLOCK_ROUTES),
      },
      {
        path: 'payroll',
        title: 'Payroll',
        canActivate: [permissionGuard(Permission.payrollRead)],
        loadChildren: () =>
          import('./features/payroll/payroll.routes').then((m) => m.PAYROLL_ROUTES),
      },
      {
        path: 'stock',
        title: 'Stock',
        canActivate: [permissionGuard(Permission.inventoryRead)],
        loadChildren: () =>
          import('./features/inventory/inventory.routes').then((m) => m.INVENTORY_ROUTES),
      },
      {
        path: 'receiving',
        title: 'Deliveries',
        canActivate: [permissionGuard(Permission.receivingRecord)],
        loadChildren: () =>
          import('./features/receiving/receiving.routes').then((m) => m.RECEIVING_ROUTES),
      },
      {
        path: 'purchasing/suppliers',
        title: 'Suppliers',
        canActivate: [permissionGuard(Permission.suppliersRead)],
        loadChildren: () =>
          import('./features/purchasing/purchasing.routes').then((m) => m.SUPPLIER_ROUTES),
      },
      {
        path: 'purchasing',
        title: 'Orders',
        canActivate: [permissionGuard(Permission.purchasingRead)],
        loadChildren: () =>
          import('./features/purchasing/purchasing.routes').then((m) => m.PURCHASING_ROUTES),
      },
      {
        path: 'subcontracts',
        title: 'Subcontracts',
        canActivate: [permissionGuard(Permission.subcontractsRead)],
        loadChildren: () =>
          import('./features/subcontracts/subcontracts.routes').then((m) => m.SUBCONTRACT_ROUTES),
      },
      {
        path: 'billing',
        title: 'Client bills',
        canActivate: [permissionGuard(Permission.billingRead)],
        loadChildren: () =>
          import('./features/billing/billing.routes').then((m) => m.BILLING_ROUTES),
      },
      {
        path: 'tasks',
        title: 'Tasks',
        canActivate: [permissionGuard(Permission.tasksUse)],
        loadChildren: () =>
          import('./features/collaboration/tasks.routes').then((m) => m.TASK_ROUTES),
      },
      {
        path: 'notifications',
        title: 'Notifications',
        canActivate: [permissionGuard(Permission.notificationsRead)],
        loadChildren: () =>
          import('./features/collaboration/notifications.routes').then(
            (m) => m.NOTIFICATION_ROUTES,
          ),
      },
      {
        path: 'bonds',
        title: 'Bonds',
        canActivate: [permissionGuard(Permission.bondsRead)],
        loadChildren: () => import('./features/bonds/bonds.routes').then((m) => m.BONDS_ROUTES),
      },
      {
        path: 'admin',
        title: 'Company',
        canActivate: [adminGuard],
        loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
      },
      {
        path: 'not-allowed',
        title: 'Not allowed',
        loadComponent: () => import('./core/pages/not-allowed-page').then((m) => m.NotAllowedPage),
      },
      {
        path: '**',
        loadComponent: () => import('./core/pages/not-found-page').then((m) => m.NotFoundPage),
      },
    ],
  },
];
