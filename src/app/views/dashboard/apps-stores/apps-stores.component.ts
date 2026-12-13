import { Component, DestroyRef, effect, inject, NgZone, OnInit, signal, computed } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { AppsStoresService, AppStoreItem, ExtensionBridgeInfo, PlataformaApp, StoreMetadataPayload } from '../../../service/apps-stores.service';
import { StatusBarService } from '../../../service/status-bar.service';
import {
  RegistrarAppDialogComponent,
  RegistrarAppDialogData,
} from './registrar-app-dialog/registrar-app-dialog.component';
import {
  DetalleMetricasDialogComponent,
  DetalleMetricasDialogData,
} from './detalle-metricas-dialog/detalle-metricas-dialog.component';

@Component({
  selector: 'app-apps-stores',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    MatDialogModule,
  ],
  templateUrl: './apps-stores.component.html',
  styleUrl: './apps-stores.component.scss',
})
export class AppsStoresComponent implements OnInit {
  private appsStoresService = inject(AppsStoresService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private ngZone = inject(NgZone);
  private statusBar = inject(StatusBarService);
  private destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.unlistenExtension?.();
    });
    effect(() => {
      const total = this.apps().length;
      const dl = this.totalDescargas();
      const bridge = this.bridgeInfo();
      this.statusBar.setContexto([
        { id: 'apps-cnt', label: 'Catálogo', value: `${total} apps`, icon: 'apps', tone: 'info' },
        { id: 'apps-dl', label: 'Descargas', value: `${dl}`, icon: 'download', tone: 'ok' },
        {
          id: 'apps-bridge',
          label: 'Extensión Chrome',
          value: bridge?.active ? `:${bridge.port} Activo` : 'Sin puente',
          icon: 'extension',
          tone: bridge?.active ? 'ok' : 'neutral',
        },
      ]);
    });
  }

  private unlistenExtension?: () => void;
  private dialogAbiertoRef?: MatDialogRef<RegistrarAppDialogComponent>;
  private escuchaActiva = false;

  cargando = signal<boolean>(true);
  apps = signal<AppStoreItem[]>([]);
  filtroPlataforma = signal<'todas' | PlataformaApp>('todas');
  bridgeInfo = signal<ExtensionBridgeInfo | null>(null);
  mostrarEmparejar = signal<boolean>(false);
  mostrarTokenBridge = signal<boolean>(false);

  // ── Métricas Computadas ──
  appsFiltradas = computed(() => {
    const f = this.filtroPlataforma();
    if (f === 'todas') return this.apps();
    return this.apps().filter((a) => a.plataforma === f);
  });

  private readonly resumenMetricas = computed(() => {
    let descargas = 0;
    let usuariosActivos = 0;
    let sumRating = 0;
    let cntRating = 0;
    let usd = 0;
    let ars = 0;
    for (const a of this.apps()) {
      descargas += Number(a.descargasTotales) || 0;
      usuariosActivos += Number(a.usuariosActivosMes) || 0;
      if ((a.calificacionPromedio || 0) > 0) {
        sumRating += Number(a.calificacionPromedio) || 0;
        cntRating++;
      }
      if (a.monedaIngreso === 'USD') usd += Number(a.ingresoMensualEstimado) || 0;
      else if (a.monedaIngreso === 'ARS') ars += Number(a.ingresoMensualEstimado) || 0;
    }
    return {
      descargas,
      usuariosActivos,
      promedio: cntRating === 0 ? 5.0 : Number((sumRating / cntRating).toFixed(1)),
      usd,
      ars,
    };
  });

  totalApps = computed(() => this.apps().length);
  totalDescargas = computed(() => this.resumenMetricas().descargas);
  totalUsuariosActivos = computed(() => this.resumenMetricas().usuariosActivos);
  calificacionPromedioGlobal = computed(() => this.resumenMetricas().promedio);
  ingresosMensualesUSD = computed(() => this.resumenMetricas().usd);
  ingresosMensualesARS = computed(() => this.resumenMetricas().ars);

  ngOnInit(): void {
    this.iniciarEscucha();
    this.iniciarEscuchaExtension();
    this.cargarPuenteExtension();
  }

  async cargarPuenteExtension(): Promise<void> {
    const info = await this.appsStoresService.getExtensionBridgeInfo();
    this.bridgeInfo.set(info);
  }

  async copiarTokenBridge(): Promise<void> {
    const token = this.bridgeInfo()?.token;
    if (!token) return;
    await navigator.clipboard.writeText(token);
    this.snackBar.open('🔑 Token de emparejamiento copiado. Pegalo una sola vez en Chrome.', '', {
      duration: 3500,
    });
  }

  async regenerarTokenBridge(): Promise<void> {
    const nuevo = await this.appsStoresService.regenerateExtensionToken();
    if (nuevo) {
      const actual = this.bridgeInfo();
      if (actual) {
        this.bridgeInfo.set({ ...actual, token: nuevo });
      }
      this.snackBar.open('Token rotado. Recordá actualizarlo en la extensión de Chrome.', 'Cerrar', {
        duration: 4000,
      });
    }
  }

  async iniciarEscuchaExtension(): Promise<void> {
    this.unlistenExtension = await this.appsStoresService.listenExtensionPayload((payload) => {
      this.ngZone.run(() => {
        if (this.dialogAbiertoRef) return;

        // Buscamos por Package/Store ID (incluso dentro de urlTienda) o por nombre + plataforma
        const existente = this.appsStoresService.buscarAppExistente(this.apps(), payload);

        if (existente) {
          this.editarApp(existente, payload);
        } else {
          this.abrirRegistrarApp(payload);
        }
      });
    });
  }

  iniciarEscucha(): void {
    if (this.escuchaActiva) return;
    this.escuchaActiva = true;
    this.cargando.set(true);
    this.appsStoresService
      .listenApps()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.apps.set(items);
          this.cargando.set(false);
        },
        error: (err) => {
          this.escuchaActiva = false;
          console.error('Error al escuchar aplicaciones:', err);
          this.cargando.set(false);
        },
      });
  }

  setFiltro(plataforma: 'todas' | PlataformaApp): void {
    this.filtroPlataforma.set(plataforma);
  }

  abrirRegistrarApp(prefill?: StoreMetadataPayload): void {
    const catalogoApps = this.apps();
    this.dialogAbiertoRef = this.dialog.open(RegistrarAppDialogComponent, {
      width: '780px',
      maxWidth: '94vw',
      data: { ...(prefill ? { prefill } : {}), catalogoApps } as RegistrarAppDialogData,
    });
    this.dialogAbiertoRef.afterClosed().subscribe((guardado) => {
      this.dialogAbiertoRef = undefined;
      if (guardado && !this.escuchaActiva) {
        this.iniciarEscucha();
      }
    });
  }

  editarApp(app: AppStoreItem, prefill?: StoreMetadataPayload): void {
    const catalogoApps = this.apps();
    this.dialogAbiertoRef = this.dialog.open(RegistrarAppDialogComponent, {
      width: '780px',
      maxWidth: '94vw',
      data: { app, ...(prefill ? { prefill } : {}), catalogoApps } as RegistrarAppDialogData,
    });
    this.dialogAbiertoRef.afterClosed().subscribe((guardado) => {
      this.dialogAbiertoRef = undefined;
      if (guardado && !this.escuchaActiva) {
        this.iniciarEscucha();
      }
    });
  }

  verDetalleMetricas(app: AppStoreItem): void {
    const ref = this.dialog.open(DetalleMetricasDialogComponent, {
      width: '860px',
      maxWidth: '95vw',
      data: { app } as DetalleMetricasDialogData,
    });
    ref.afterClosed().subscribe((accion) => {
      if (accion === 'editar') {
        this.editarApp(app);
      }
    });
  }

  eliminarApp(app: AppStoreItem): void {
    if (!app.id) return;
    const ok = window.confirm(`¿Estás seguro de que deseás retirar del catálogo la app "${app.nombre}"?`);
    if (!ok) return;

    this.appsStoresService.eliminarApp(app.id).subscribe({
      next: () => {
        this.snackBar.open('Aplicación retirada del panel.', '', { duration: 3000 });
      },
      error: (err) => {
        console.error(err);
        this.snackBar.open('Error al eliminar la app.', 'Cerrar', { duration: 3500 });
      },
    });
  }

  /**
   * Abre la ficha pública de la tienda en el navegador externo validando protocolo seguro (http/https).
   * Usa `@tauri-apps/plugin-opener` en escritorio y `window.open` como respaldo en navegador web.
   */
  async abrirEnlaceTienda(url?: string): Promise<void> {
    if (!url) {
      this.snackBar.open('Esta app no tiene una URL pública de tienda configurada aún.', 'Cerrar', {
        duration: 3000,
      });
      return;
    }

    let urlSegura: string;
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        this.snackBar.open('La URL de tienda debe comenzar con https:// o http://.', 'Cerrar', {
          duration: 3000,
        });
        return;
      }
      urlSegura = parsed.toString();
    } catch {
      this.snackBar.open('La URL de tienda configurada no es válida.', 'Cerrar', { duration: 3000 });
      return;
    }

    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(urlSegura);
    } catch {
      window.open(urlSegura, '_blank', 'noopener,noreferrer');
    }
  }

  getPlataformaInfo(plataforma: PlataformaApp): { label: string; icon: string; cssClass: string } {
    switch (plataforma) {
      case 'google_play':
        return { label: 'Google Play Store', icon: 'android', cssClass: 'platform-play' };
      case 'microsoft_store':
        return { label: 'Microsoft Store', icon: 'laptop_windows', cssClass: 'platform-ms' };
      case 'web_app':
        return { label: 'Web SaaS / PWA', icon: 'language', cssClass: 'platform-web' };
      default:
        return { label: 'Tienda Digital', icon: 'apps', cssClass: 'platform-other' };
    }
  }

  exportarCSV(): void {
    const lista = this.apps();
    if (lista.length === 0) {
      this.snackBar.open('No hay aplicaciones para exportar.', 'Cerrar', { duration: 3000 });
      return;
    }

    const headers = [
      'Nombre',
      'Plataforma',
      'Package ID',
      'Version',
      'Estado',
      'Modelo Monetizacion',
      'Precio Venta',
      'Descargas Totales',
      'Usuarios Activos Mes',
      'Rating Promedio',
      'Total Resenas',
      'Ingreso Mensual Estimado',
      'Moneda',
      'Lanzamiento',
      'Notas Estrategicas',
    ];

    const rows = lista.map((a) => {
      const nom = `"${a.nombre.replace(/"/g, '""')}"`;
      const plat = a.plataforma;
      const pkg = `"${(a.paqueteId || '').replace(/"/g, '""')}"`;
      const ver = a.version || '1.0.0';
      const est = a.estado;
      const mod = a.modeloMonetizacion;
      const prec = a.precio || 0;
      const desc = a.descargasTotales || 0;
      const mau = a.usuariosActivosMes || 0;
      const rat = a.calificacionPromedio || 0;
      const res = a.totalResenas || 0;
      const ing = a.ingresoMensualEstimado || 0;
      const mon = a.monedaIngreso || 'USD';
      const lanz = a.fechaLanzamiento || '-';
      const not = `"${(a.notasEstrategicas || '').replace(/"/g, '""')}"`;
      return [nom, plat, pkg, ver, est, mod, prec, desc, mau, rat, res, ing, mon, lanz, not].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WolfTeI_Apps_Stores_Metricas_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    this.snackBar.open('📊 Reporte de apps en tiendas exportado a CSV.', '', { duration: 3000 });
  }
}
