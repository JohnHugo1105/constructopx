import { Routes } from '@angular/router';

/** `/today`: the page a day starts on, for anyone who sees how projects stand or whose role acts on something. */
export const TODAY_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Today',
    loadComponent: () => import('./today-page').then((m) => m.TodayPage),
  },
];
