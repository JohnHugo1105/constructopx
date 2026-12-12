import { Routes } from '@angular/router';
import { leaveGuard } from '../../core/navigation/leave-guard';
import { permissionGuard } from '../../core/session/auth-guards';
import { Permission } from '../../core/session/permissions';

/**
 * Everything under `/purchasing` (needs `purchasing.read`, checked where app.routes.ts loads this file). Drafting and changing an
 * order need `purchasing.manage`; the order page shows Approve, Cancel and Close only to people who hold `purchasing.approve`. The
 * firms the orders are placed with live beside them: reading needs `suppliers.read`, adding and changing `suppliers.manage`.
 */
export const PURCHASING_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./purchasing-page').then((m) => m.PurchasingPage),
  },
  {
    path: 'orders/new',
    title: 'New purchase order',
    canActivate: [permissionGuard(Permission.purchasingManage)],
    canDeactivate: [leaveGuard],
    loadComponent: () => import('./order-form-page').then((m) => m.OrderFormPage),
  },
  {
    path: 'orders/:id/edit',
    title: 'Edit draft order',
    canActivate: [permissionGuard(Permission.purchasingManage)],
    canDeactivate: [leaveGuard],
    loadComponent: () => import('./order-form-page').then((m) => m.OrderFormPage),
  },
  {
    path: 'orders/:id',
    loadComponent: () => import('./order-page').then((m) => m.OrderPage),
  },
];

// A subcontractor can be registered without a purchase order subscription.
export const SUPPLIER_ROUTES: Routes = [
  {
    path: '',
    title: 'Suppliers',
    pathMatch: 'full',
    canActivate: [permissionGuard(Permission.suppliersRead)],
    loadComponent: () => import('./suppliers-page').then((m) => m.SuppliersPage),
  },
  {
    path: 'new',
    title: 'Add a supplier',
    canActivate: [permissionGuard(Permission.suppliersManage)],
    canDeactivate: [leaveGuard],
    loadComponent: () => import('./supplier-form-page').then((m) => m.SupplierFormPage),
  },
  {
    path: ':id',
    canActivate: [permissionGuard(Permission.suppliersRead)],
    canDeactivate: [leaveGuard],
    loadComponent: () => import('./supplier-form-page').then((m) => m.SupplierFormPage),
  },
];
