import { Routes } from "@angular/router";
import { authGuard } from "./guards/auth.guard";
import { permissionGuard } from "./guards/permission.guard";

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./views/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./views/dashboard/dashboard.component').then(
        (m) => m.DashboardComponent,
      ),
    canActivate: [authGuard],
    children: [
      {
        path: '',
        canActivate: [permissionGuard],
        data: { soloTransversal: true },
        loadComponent: () =>
          import('./views/dashboard/home-dashboard/home-dashboard.component').then(
            (m) => m.HomeDashboardComponent,
          ),
      },
      // ── Espacios dedicados por Departamento y Área operativa ──
      {
        path: 'area/:departamentoId/:areaId',
        canActivate: [permissionGuard],
        loadComponent: () =>
          import('./views/dashboard/area-workspace/area-workspace.component').then(
            (m) => m.AreaWorkspaceComponent,
          ),
      },
      {
        path: 'contacts',
        canActivate: [permissionGuard],
        data: { permisos: ['mensajes:ver'] },
        loadComponent: () =>
          import('./views/dashboard/messages/messages.component').then(
            (m) => m.MessagesComponent,
          ),
      },
      // ── Propuestas Técnicas & Informes Diagnósticos ──
      {
        path: 'informes',
        canActivate: [permissionGuard],
        data: { permisos: ['informes:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/informes/informes.component').then(
            (m) => m.InformesComponent,
          ),
      },
      {
        path: 'informes/nuevo',
        canActivate: [permissionGuard],
        data: { permisos: ['informes:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/informes/nuevo-informe/nuevo-informe.component').then(
            (m) => m.NuevoInformeComponent,
          ),
      },
      {
        path: 'informes/:id/editar',
        canActivate: [permissionGuard],
        data: { permisos: ['informes:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/informes/nuevo-informe/nuevo-informe.component').then(
            (m) => m.NuevoInformeComponent,
          ),
      },
      {
        path: 'informes/:id',
        canActivate: [permissionGuard],
        data: { permisos: ['informes:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/informes/detalle-informe/detalle-informe.component').then(
            (m) => m.DetalleInformeComponent,
          ),
      },
      // ── Presupuestos Comerciales ──
      {
        path: 'propuestas',
        canActivate: [permissionGuard],
        data: { permisos: ['propuestas:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/propuestas/propuestas.component').then(
            (m) => m.PropuestasComponent,
          ),
      },
      {
        path: 'propuestas/nueva',
        canActivate: [permissionGuard],
        data: { permisos: ['propuestas:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/propuestas/nueva-propuesta/nueva-propuesta.component').then(
            (m) => m.NuevaPropuestaComponent,
          ),
      },
      {
        path: 'propuestas/:id/editar',
        canActivate: [permissionGuard],
        data: { permisos: ['propuestas:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/propuestas/nueva-propuesta/nueva-propuesta.component').then(
            (m) => m.NuevaPropuestaComponent,
          ),
      },
      {
        path: 'propuestas/:id',
        canActivate: [permissionGuard],
        data: { permisos: ['propuestas:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/propuestas/detalle-propuesta/detalle-propuesta.component').then(
            (m) => m.DetallePropuestaComponent,
          ),
      },
      // ── Clientes y CRM ──
      {
        path: 'clientes',
        canActivate: [permissionGuard],
        data: { permisos: ['clientes:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/clientes/clientes.component').then(
            (m) => m.ClientesComponent,
          ),
      },
      {
        path: 'clientes/nuevo',
        canActivate: [permissionGuard],
        data: { permisos: ['clientes:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/clientes/clientes.component').then(
            (m) => m.ClientesComponent,
          ),
      },
      {
        path: 'clientes/:id',
        canActivate: [permissionGuard],
        data: { permisos: ['clientes:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/clientes/detalle-cliente/detalle-cliente.component').then(
            (m) => m.DetalleClienteComponent,
          ),
      },
      // ── Proyectos en curso ──
      {
        path: 'proyectos',
        canActivate: [permissionGuard],
        data: { permisos: ['proyectos:ver', 'proyectos:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/proyectos/proyectos.component').then(
            (m) => m.ProyectosComponent,
          ),
      },
      {
        path: 'proyectos/:id',
        canActivate: [permissionGuard],
        data: { permisos: ['proyectos:ver', 'proyectos:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/proyectos/detalle-proyecto/detalle-proyecto.component').then(
            (m) => m.DetalleProyectoComponent,
          ),
      },
      // ── Calendario de Hitos y Entregas ──
      {
        path: 'calendario',
        canActivate: [permissionGuard],
        data: { permisos: ['calendario:ver'] },
        loadComponent: () =>
          import('./views/dashboard/calendario/calendario.component').then(
            (m) => m.CalendarioComponent,
          ),
      },
      // ── Finanzas, Cobranzas y Reseñas ──
      {
        path: 'finanzas',
        canActivate: [permissionGuard],
        data: { permisos: ['finanzas:ver_area', 'finanzas:ver_global'] },
        loadComponent: () =>
          import('./views/dashboard/finanzas/finanzas.component').then(
            (m) => m.FinanzasComponent,
          ),
      },
      // ── Apps & Tiendas (Play Store / Microsoft Store) ──
      {
        path: 'apps-stores',
        canActivate: [permissionGuard],
        data: { permisos: ['apps_stores:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/apps-stores/apps-stores.component').then(
            (m) => m.AppsStoresComponent,
          ),
      },
      // ── Histórico y Expedientes Cerrados ──
      {
        path: 'historico',
        canActivate: [permissionGuard],
        data: { permisos: ['historico:ver'] },
        loadComponent: () =>
          import('./views/dashboard/historico/historico.component').then(
            (m) => m.HistoricoComponent,
          ),
      },
      // ── Organización, Departamentos, Áreas y Usuarios ──
      {
        path: 'organizacion',
        canActivate: [permissionGuard],
        data: { permisos: ['organizacion:gestionar', 'usuarios:gestionar'] },
        loadComponent: () =>
          import('./views/dashboard/organizacion/organizacion.component').then(
            (m) => m.OrganizacionComponent,
          ),
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
