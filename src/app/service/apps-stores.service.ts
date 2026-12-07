import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from } from 'rxjs';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  onSnapshot,
} from 'firebase/firestore';
import { FirebaseService } from './firebase.service';
import {
  MetricasDetalladasApp,
  sanitizarMetricasDetalladas,
} from '../utils/store-metrics.sanitizer';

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
  /** JSON incrustado específico por plataforma para telemetría detallada sin discrepancias de esquema. */
  metricasDetalladas?: MetricasDetalladasApp;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Metadatos importados automáticamente desde una ficha de tienda o desde la extensión de Chrome.
 */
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

/**
 * Datos de conexión del puente HTTP local en 127.0.0.1 para emparejar la extensión de Chrome.
 */
export interface ExtensionBridgeInfo {
  port: number;
  token: string;
  active: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class AppsStoresService {
  private firebaseService = inject(FirebaseService);
  private ngZone = inject(NgZone);
  private readonly COLLECTION_NAME = 'apps_stores';

  /**
   * Escucha la lista de aplicaciones publicadas en tiendas ordenada cronológicamente.
   * Ejecuta emisiones dentro de NgZone para refrescar los signals de la UI en vivo.
   */
  listenApps(): Observable<AppStoreItem[]> {
    return new Observable<AppStoreItem[]>((observer) => {
      const colRef = collection(this.firebaseService.db, this.COLLECTION_NAME);
      const q = query(colRef, orderBy('createdAt', 'desc'));
      let activeUnsub: () => void = () => {};

      activeUnsub = onSnapshot(
        q,
        (snapshot) => {
          const items = snapshot.docs.map((docSnap) => ({
            id: docSnap.id,
            ...(docSnap.data() as Omit<AppStoreItem, 'id'>),
          }));
          this.ngZone.run(() => observer.next(items));
        },
        (error) => {
          console.warn('Fallback sin orden en listenApps:', error);
          activeUnsub = onSnapshot(
            colRef,
            (snapFallback) => {
              const items = snapFallback.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AppStoreItem, 'id'>),
              }));
              this.ngZone.run(() => observer.next(items));
            },
            (err) => this.ngZone.run(() => observer.error(err))
          );
        }
      );

      return () => activeUnsub();
    });
  }

  /**
   * Invoca el comando Tauri para extraer metadatos públicos desde Google Play o Microsoft Store.
   */
  async fetchStoreMetadata(url: string): Promise<StoreMetadataPayload> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<StoreMetadataPayload>('fetch_store_metadata', { url });
    } catch (err: any) {
      if (typeof err === 'string') {
        throw new Error(err);
      }
      throw new Error(
        err?.message ||
          'La importación directa por enlace requiere la aplicación de escritorio WolfTeI.'
      );
    }
  }

  /**
   * Obtiene puerto y token CSPRNG del puente local para emparejar la extensión de Chrome.
   */
  async getExtensionBridgeInfo(): Promise<ExtensionBridgeInfo | null> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<ExtensionBridgeInfo>('get_extension_bridge_info');
    } catch {
      return null;
    }
  }

  /**
   * Rota el token CSPRNG del puente local.
   */
  async regenerateExtensionToken(): Promise<string | null> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<string>('regenerate_extension_token');
    } catch {
      return null;
    }
  }

  /**
   * Consume el último paquete enviado por la extensión de Chrome si quedó pendiente en memoria.
   */
  async consumeLastExtensionPayload(): Promise<StoreMetadataPayload | null> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const raw = await invoke<StoreMetadataPayload | null>('consume_last_extension_payload');
      return raw ? this.normalizarPayloadExtension(raw) : null;
    } catch {
      return null;
    }
  }

  /**
   * Se suscribe en vivo a los envíos de métricas realizados desde la extensión de Chrome.
   */
  async listenExtensionPayload(
    callback: (payload: StoreMetadataPayload) => void
  ): Promise<() => void> {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      const unlisten = await listen<StoreMetadataPayload>('store-extension-payload', (event) => {
        if (event.payload) {
          callback(this.normalizarPayloadExtension(event.payload));
        }
      });
      return unlisten;
    } catch {
      return () => {};
    }
  }

  /**
   * Sanitiza un payload recibido por el puente Tauri o pegado manualmente desde Chrome (OWASP A03).
   */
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

  /**
   * Valida y sanitiza un JSON copiado desde la extensión de Chrome (OWASP A03).
   */
  parseExtensionJson(rawText: string): StoreMetadataPayload {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('El contenido pegado no corresponde a un objeto JSON válido.');
    }

    return this.normalizarPayloadExtension(parsed as Record<string, any>);
  }

  /**
   * Elimina propiedades de primer nivel en `undefined` para cumplir reglas de escritura de Firestore.
   */
  private limpiarCamposUndefined<T extends Record<string, any>>(obj: T): T {
    const limpio: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        limpio[k] = v;
      }
    }
    return limpio as T;
  }

  /**
   * Extrae de forma normalizada el Package ID o Store ID desde `paqueteId` o `urlTienda`.
   */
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

  /**
   * Busca si ya existe en el catálogo una app con el mismo ID de tienda (`paqueteId` o `urlTienda`)
   * o mismo nombre y plataforma, evitando duplicados al sincronizar desde Chrome.
   */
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

  /**
   * Registra una nueva aplicación en el catálogo de tiendas.
   */
  crearApp(app: Omit<AppStoreItem, 'id'>): Observable<string> {
    const colRef = collection(this.firebaseService.db, this.COLLECTION_NAME);
    const data = this.limpiarCamposUndefined({
      ...app,
      createdAt: app.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return from(addDoc(colRef, data).then((docRef) => docRef.id));
  }

  /**
   * Actualiza las métricas o datos de una aplicación.
   */
  actualizarApp(id: string, app: Partial<AppStoreItem>): Observable<void> {
    const docRef = doc(this.firebaseService.db, this.COLLECTION_NAME, id);
    const data = this.limpiarCamposUndefined({
      ...app,
      updatedAt: new Date().toISOString(),
    });
    return from(updateDoc(docRef, data));
  }

  /**
   * Elimina una aplicación del catálogo.
   */
  eliminarApp(id: string): Observable<void> {
    const docRef = doc(this.firebaseService.db, this.COLLECTION_NAME, id);
    return from(deleteDoc(docRef));
  }
}
