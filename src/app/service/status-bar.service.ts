import { Injectable, inject, signal, DestroyRef } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

export interface StatusBarItem {
  id: string;
  label: string;
  value: string;
  icon?: string;
  tone?: 'neutral' | 'info' | 'ok' | 'warn';
  tooltip?: string;
}

const TITULOS_RUTA: Array<{ prefijo: string; titulo: string; icon: string }> = [
  { prefijo: '/dashboard/area/COM/COM_MKT', titulo: 'Comercial · Marketing y Difusión', icon: 'campaign' },
  { prefijo: '/dashboard/area/COM/COM_VTA', titulo: 'Comercial · Ventas y Presupuestos', icon: 'point_of_sale' },
  { prefijo: '/dashboard/area/DES/DES_ARQ', titulo: 'Desarrollo · Análisis y Arquitectura', icon: 'architecture' },
  { prefijo: '/dashboard/area/DES/DES_DEV', titulo: 'Desarrollo · Programación y QA', icon: 'terminal' },
  { prefijo: '/dashboard/area/DES/DES_IMP', titulo: 'Desarrollo · Implementación y Soporte', icon: 'support_agent' },
  { prefijo: '/dashboard/area/ADM/ADM_FAC', titulo: 'Finanzas · Facturación y Cobranzas', icon: 'receipt_long' },
  { prefijo: '/dashboard/area/ADM/ADM_PAG', titulo: 'Finanzas · Pagos y Compras', icon: 'shopping_cart_checkout' },
  { prefijo: '/dashboard/area/ADM/ADM_CON', titulo: 'Finanzas · Contabilidad e Impuestos', icon: 'account_balance' },
  { prefijo: '/dashboard/area/LEG/LEG_COMP', titulo: 'Legales · Contratos y Compliance', icon: 'gavel' },
  { prefijo: '/dashboard/area/RRHH/RH_SEL', titulo: 'RRHH · Selección e Ingresos', icon: 'person_add' },
  { prefijo: '/dashboard/area/RRHH/RH_LIQ', titulo: 'RRHH · Liquidación y Asistencia', icon: 'badge' },
  { prefijo: '/dashboard/area/RRHH/RH_CAP', titulo: 'RRHH · Capacitación', icon: 'school' },
  { prefijo: '/dashboard/area/DIR/DIR_GRAL', titulo: 'Dirección General', icon: 'shield' },
  { prefijo: '/dashboard/organizacion', titulo: 'Organización & Permisos', icon: 'corporate_fare' },
  { prefijo: '/dashboard/calendario', titulo: 'Calendario & Agenda', icon: 'calendar_month' },
  { prefijo: '/dashboard/apps-stores', titulo: 'Apps & Tiendas', icon: 'storefront' },
  { prefijo: '/dashboard/proyectos', titulo: 'Proyectos', icon: 'account_tree' },
  { prefijo: '/dashboard/finanzas', titulo: 'Finanzas', icon: 'payments' },
  { prefijo: '/dashboard/propuestas', titulo: 'Presupuestos', icon: 'request_quote' },
  { prefijo: '/dashboard/informes', titulo: 'Informes Técnicos', icon: 'assignment' },
  { prefijo: '/dashboard/clientes', titulo: 'Clientes', icon: 'group' },
  { prefijo: '/dashboard/contacts', titulo: 'Mensajes Web', icon: 'mail' },
  { prefijo: '/dashboard/historico', titulo: 'Histórico', icon: 'inventory_2' },
  { prefijo: '/dashboard', titulo: 'Resumen General', icon: 'dashboard' },
];

/**
 * Servicio global basado en Signals que alimenta la barra de estado del footer.
 * Cada vista puede publicar métricas contextuales en vivo; al cambiar de ruta se limpia el contexto anterior.
 */
@Injectable({
  providedIn: 'root',
})
export class StatusBarService {
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  seccionActual = signal<{ titulo: string; icon: string }>({
    titulo: 'Resumen General',
    icon: 'dashboard',
  });
  itemsContexto = signal<StatusBarItem[]>([]);

  constructor() {
    this.actualizarRuta(this.router.url);

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((ev) => {
        this.itemsContexto.set([]);
        this.actualizarRuta(ev.urlAfterRedirects);
      });
  }

  private actualizarRuta(url: string): void {
    const match = TITULOS_RUTA.find((r) => url.startsWith(r.prefijo));
    this.seccionActual.set(
      match
        ? { titulo: match.titulo, icon: match.icon }
        : { titulo: 'WolfTeI Autogestión', icon: 'shield' }
    );
  }

  /**
   * Publica los indicadores contextuales de la pantalla activa en la barra de estado global.
   */
  setContexto(items: StatusBarItem[]): void {
    this.itemsContexto.set(items.slice(0, 5));
  }

  /**
   * Limpia los indicadores contextuales (por ejemplo al destruir una vista).
   */
  limpiarContexto(): void {
    this.itemsContexto.set([]);
  }
}
