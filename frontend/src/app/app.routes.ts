import { Routes } from '@angular/router';

/** Una sola pantalla: el gestor de specs. Cualquier otra ruta vuelve a ella. */
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./features/specs/specs-workspace/specs-workspace.component').then(m => m.SpecsWorkspaceComponent) },
  { path: '**', redirectTo: '' },
];
