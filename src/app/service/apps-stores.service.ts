import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from } from 'rxjs';
import { AuthService } from './auth.service';
import {
  MetricasDetalladasApp,
  sanitizarMetricasDetalladas,
} from '../utils/store-metrics.sanitizer';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export type PlataformaApp = 'google_play' | 'microsoft_store' | 'web_app' | 'otra';
export type ModeloMonetizacion = 'gratis' | 'pago' | 'suscripcion' | 'freemium' | 'anuncios';
export type EstadoApp = 'publicada' | 'en_revision' | 'borrador' | 'descontinuada';

export interface AppStoreItem {
  id?: string;
  nombre: string;
  plataforma: PlataformaApp;
  paqueteId?: string;
  urlTienda?: string;
  iconoUrl?: string;
  version?: string;
  modeloMonetizacion: ModeloMonetizacion;
  precio: number;
  currency: 'USD' | 'ARS';
  descargasTotales: number;
  usuariosActivosMes: number;
  calificacionPromedio: number;
  totalResenas: number;
  ingresoMensualEstimado: number;
  monedaIngreso: 'USD' | 'ARS';
  estado: EstadoApp;
  fechaLanzamiento?: string;
  ultimaActualizacion?: string;
  notasEstrategicas?: string;
  metricasDetalladas?: MetricasDetalladasApp;
  createdAt?: string;
  updatedAt?: string;
}

export interface StoreMetadataPayload {
  nombre?: string;
  plataforma?: PlataformaApp;
  paqueteId?: string;
  urlTienda?: string;
  version?: string;
  modeloMonetizacion?: ModeloMonetizacion;
  precio?: number;
  currency?: 'USD' | 'ARS';
  descargasTotales?: number;
  usuariosActivosMes?: number;
  calificacionPromedio?: number;
  totalResenas?: number;
  ingresoMensualEstimado?: number;
  monedaIngreso?: 'USD' | 'ARS';
  estado?: EstadoApp;
  fechaLanzamiento?: string;
  iconoUrl?: string;
  origen?: 'link' | 'extension';
  metricasDetalladas?: MetricasDetalladasApp;
}

export interface ExtensionBridgeInfo {
  port: number;
  token: string;
  active: boolean;
}

/**
 * Servicio UI de Apps & Tiendas conectado íntegramente al backend Rust (`commands/tiendas.rs`,
 * `store_metadata.rs` y `extension_bridge.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class AppsStoresService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly apps$ = crearStreamDesdeBackend<AppStoreItem[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'apps_stores://actualizadas',
    comandoLista: 'listar_apps_stores_backend',
    fallbackSinTauri: [],
  });

  listenApps(): Observable<AppStoreItem[]> {
    return this.apps$;
  }

  async fetchStoreMetadata(url: string): Promise<StoreMetadataPayload> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<StoreMetadataPayload>('fetch_store_metadata', { url });
    } catch (err: any) {
      if (typeof err === 'string') throw new Error(err);
      throw new Error(
        err?.message ||
          'La importación directa por enlace requiere la aplicación de escritorio WolfTeI.'
      );
    }
  }

  async getExtensionBridgeInfo(): Promise<ExtensionBridgeInfo | null> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<ExtensionBridgeInfo>('get_extension_bridge_info');
    } catch {
      return null;
    }
  }

  async regenerateExtensionToken(): Promise<string | null> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<string>('regenerate_extension_token');
    } catch {
      return null;
    }
  }

  async consumeLastExtensionPayload(): Promise<StoreMetadataPayload | null> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const raw = await invoke<StoreMetadataPayload | null>('consume_last_extension_payload');
      return raw ? this.normalizarPayloadExtension(raw) : null;
    } catch {
      return null;
    }
  }

  async listenExtensionPayload(
    callback: (payload: StoreMetadataPayload) => void
  ): Promise<() => void> {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      return await listen<StoreMetadataPayload>('store-extension-payload', (event) => {
        if (event.payload) {
          callback(this.normalizarPayloadExtension(event.payload));
        }
      });
    } catch {
      return () => {};
    }
  }

  private normalizarPayloadExtension(raw: Record<string, any>): StoreMetadataPayload {
    const toStr = (v: unknown, max = 240): string | undefined =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
    const toNum = (v: unknown): number | undefined => {
      if (v === null || v === undefined || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };

    const plataformas: PlataformaApp[] = ['google_play', 'microsoft_store', 'web_app', 'otra'];
    const monedas: ('USD' | 'ARS')[] = ['USD', 'ARS'];
    const modelos: ModeloMonetizacion[] = ['gratis', 'pago', 'suscripcion', 'freemium', 'anuncios'];
    const estados: EstadoApp[] = ['publicada', 'en_revision', 'borrador', 'descontinuada'];

    const plataforma = plataformas.includes(raw['plataforma']) ? raw['plataforma'] : undefined;
    const metricasDetalladas = sanitizarMetricasDetalladas(raw['metricasDetalladas'], plataforma);

    return {
      nombre: toStr(raw['nombre'], 160),
      plataforma,
      paqueteId: toStr(raw['paqueteId'], 120),
      urlTienda: toStr(raw['urlTienda'], 500),
      iconoUrl: toStr(raw['iconoUrl'], 600),
      version: toStr(raw['version'], 40),
      modeloMonetizacion: modelos.includes(raw['modeloMonetizacion'])
        ? raw['modeloMonetizacion']
        : undefined,
      precio: toNum(raw['precio']),
      currency: monedas.includes(raw['currency']) ? raw['currency'] : undefined,
      descargasTotales: toNum(raw['descargasTotales']),
      usuariosActivosMes: toNum(raw['usuariosActivosMes']),
      calificacionPromedio: toNum(raw['calificacionPromedio']),
      totalResenas: toNum(raw['totalResenas']),
      ingresoMensualEstimado: toNum(raw['ingresoMensualEstimado']),
      monedaIngreso: monedas.includes(raw['monedaIngreso']) ? raw['monedaIngreso'] : undefined,
      estado: estados.includes(raw['estado']) ? raw['estado'] : undefined,
      fechaLanzamiento: toStr(raw['fechaLanzamiento'], 20),
      origen: 'extension',
      metricasDetalladas,
    };
  }

  parseExtensionJson(rawText: string): StoreMetadataPayload {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('El contenido pegado no corresponde a un objeto JSON válido.');
    }
    return this.normalizarPayloadExtension(parsed as Record<string, any>);
  }

  extraerIdentificadorTienda(paqueteId?: string, urlTienda?: string): string | undefined {
    const limpio = paqueteId?.trim().toLowerCase();
    if (limpio) return limpio;

    if (!urlTienda) return undefined;
    const msMatch = urlTienda.match(/\b(9[A-Z0-9]{11})\b/i);
    if (msMatch) return msMatch[1].toLowerCase();

    try {
      const u = new URL(urlTienda);
      const idParam = u.searchParams.get('id')?.trim().toLowerCase();
      if (idParam) return idParam;
    } catch {}
    return undefined;
  }

  buscarAppExistente(
    catalogo: AppStoreItem[],
    candidato: { paqueteId?: string; urlTienda?: string; nombre?: string; plataforma?: PlataformaApp }
  ): AppStoreItem | undefined {
    const idBuscado = this.extraerIdentificadorTienda(candidato.paqueteId, candidato.urlTienda);
    if (idBuscado) {
      const porId = catalogo.find(
        (a) => this.extraerIdentificadorTienda(a.paqueteId, a.urlTienda) === idBuscado
      );
      if (porId) return porId;
    }

    const nombreNorm = candidato.nombre?.trim().toLowerCase();
    if (nombreNorm && nombreNorm.length >= 3) {
      return catalogo.find(
        (a) =>
          a.nombre.trim().toLowerCase() === nombreNorm &&
          (!candidato.plataforma || a.plataforma === candidato.plataforma)
      );
    }

    return undefined;
  }

  crearApp(app: Omit<AppStoreItem, 'id'>): Observable<string> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<string>(this.authService.sesionBackendLista$, 'crear_app_store_backend', {
        appData: app,
      })
    );
  }

  actualizarApp(id: string, app: Partial<AppStoreItem>): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'actualizar_app_store_backend', {
        id,
        patch: app,
      })
    );
  }

  eliminarApp(id: string): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'eliminar_app_store_backend', {
        id,
      })
    );
  }
}
