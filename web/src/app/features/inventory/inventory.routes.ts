import { Routes } from '@angular/router';
import { leaveGuard } from '../../core/navigation/leave-guard';
import { permissionGuard } from '../../core/session/auth-guards';
import { Permission } from '../../core/session/permissions';

/**
 * Everything under `/stock` (needs `inventory.read`, checked where app.routes.ts loads this file). Registering and editing need
 * `inventory.manage`; the list and an item's page are for everyone who may read stock, and show action buttons only to those
 * who may manage it.
 */
export const INVENTORY_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./stock-page').then((m) => m.StockPage),
  },
  {
    path: 'new',
    title: 'New item',
    canActivate: [permissionGuard(Permission.inventoryManage)],
    canDeactivate: [leaveGuard],
    loadComponent: () => import('./item-form-page').then((m) => m.ItemFormPage),
  },
  {
    path: ':id/edit',
    title: 'Edit item',
    canActivate: [permissionGuard(Permission.inventoryManage)],
    canDeactivate: [leaveGuard],
    loadComponent: () => import('./item-form-page').then((m) => m.ItemFormPage),
  },
  {
    path: ':id',
    loadComponent: () => import('./item-detail-page').then((m) => m.ItemDetailPage),
  },
];
