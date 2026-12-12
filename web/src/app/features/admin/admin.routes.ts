import { inject } from '@angular/core';
import { leaveGuard } from '../../core/navigation/leave-guard';
import { Routes } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { permissionGuard } from '../../core/session/auth-guards';
import { SessionState } from '../../core/session/session-state';

/**
 * Everything under /admin. The area opens for anyone who may use at least one page in it (checked where app.routes.ts loads
 * this file); each page then checks its own permission, and `/admin` itself goes to the first page the person may use.
 */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./admin-layout').then((m) => m.AdminLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => {
          const session = inject(SessionState);
          if (session.can(Permission.usersManage)) return 'users';
          if (session.can(Permission.settingsManage)) return 'settings';
          return 'audit';
        },
      },
      {
        path: 'users',
        title: 'Users',
        canActivate: [permissionGuard(Permission.usersManage)],
        loadComponent: () => import('./users/user-list-page').then((m) => m.UserListPage),
      },
      {
        path: 'users/new',
        title: 'Add a user',
        canActivate: [permissionGuard(Permission.usersManage)],
        canDeactivate: [leaveGuard],
        loadComponent: () => import('./users/user-form-page').then((m) => m.UserFormPage),
      },
      {
        path: 'users/:id/edit',
        title: 'Edit user',
        canActivate: [permissionGuard(Permission.usersManage)],
        canDeactivate: [leaveGuard],
        loadComponent: () => import('./users/user-form-page').then((m) => m.UserFormPage),
      },
      {
        path: 'settings',
        title: 'Company settings',
        canActivate: [permissionGuard(Permission.settingsManage)],
        canDeactivate: [leaveGuard],
        loadComponent: () =>
          import('./settings/company-settings-page').then((m) => m.CompanySettingsPage),
      },
      {
        path: 'subscription',
        title: 'Subscription',
        canActivate: [permissionGuard(Permission.settingsManage)],
        loadComponent: () => import('../operations/plan-page').then((m) => m.PlanPage),
      },
      {
        path: 'time-clocks',
        title: 'Time clocks',
        canActivate: [
          permissionGuard(Permission.settingsManage),
          permissionGuard(Permission.timeClockManage),
        ],
        loadComponent: () =>
          import('../timeclock/time-clock-devices-page').then((m) => m.TimeClockDevicesPage),
      },
      {
        path: 'readiness',
        title: 'Setup check',
        canActivate: [permissionGuard(Permission.settingsManage)],
        loadComponent: () =>
          import('./readiness/system-readiness-page').then((m) => m.SystemReadinessPage),
      },
      {
        path: 'audit',
        title: 'Audit log',
        canActivate: [permissionGuard(Permission.auditRead)],
        loadComponent: () => import('./audit/audit-log-page').then((m) => m.AuditLogPage),
      },
    ],
  },
];
