import { inject } from '@angular/core';
import { Routes } from '@angular/router';

import type { Admin } from './admin/admin';
import { BoxApi } from './core/box-api';

const DEMO_TITLE = 'Rabbit Ears: old shows on a 90s TV';
const loadDemo = () => import('./demo/demo').then(m => m.Demo);

/** The public demo site opens on the bare address; a box at home sends it to the remote instead. */
const onDemoSite = () =>
  inject(BoxApi)
    .demoEnabled()
    .catch(() => false);

// The kiosk opens /tv; a phone that just types the box's address lands on the remote.
export const routes: Routes = [
  {
    path: 'admin',
    canDeactivate: [(admin: Admin) => admin.canLeave()],
    title: 'Channel lineup · Rabbit Ears',
    loadComponent: () => import('./admin/admin').then(m => m.Admin),
  },
  { path: 'tv', title: 'TV · Rabbit Ears', loadComponent: () => import('./tv/tv-screen').then(m => m.TvScreen) },
  // The demo page: the TV, a QR code for a phone remote, and a remote on the page. The public site
  // shows it at the bare address too; its canonical link names that one for search engines.
  { path: 'demo', title: DEMO_TITLE, loadComponent: loadDemo },
  {
    path: 'remote',
    title: 'Remote · Rabbit Ears',
    loadComponent: () => import('./remote/remote-page').then(m => m.RemotePage),
  },
  { path: '', pathMatch: 'full', canMatch: [onDemoSite], title: DEMO_TITLE, loadComponent: loadDemo },
  { path: '', pathMatch: 'full', redirectTo: 'remote' },
  // A mistyped address says so instead of silently landing somewhere else.
  {
    path: '**',
    title: 'Not found · Rabbit Ears',
    loadComponent: () => import('./not-found/not-found').then(m => m.NotFound),
  },
];
