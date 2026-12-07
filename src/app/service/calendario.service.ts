import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from } from 'rxjs';
import {
  collection,
  doc,
  addDoc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  onSnapshot,
} from 'firebase/firestore';
import { FirebaseService } from './firebase.service';
import {
  calcularFeriadosArgentinaOffline,
  FeriadoFecha,
  fusionarFeriadosConOficiales,
} from '../utils/feriados-ar.util';

export type CategoriaEventoPropio = 'reunion' | 'festividad' | 'puente_extra' | 'recordatorio';

export interface EventoPropioCalendario {
  id?: string;
  titulo: string;
  fecha: string; // YYYY-MM-DD
  hora?: string;
  categoria: CategoriaEventoPropio;
  descripcion?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface FeriadoExternoDto {
  fecha: string;
  nombre: string;
  tipo: string;
}

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Servicio soberano de agenda propia y feriados de Argentina para el Calendario cerrado de WolfTeI.
 * Combina cálculo offline determinístico, caché en Firestore y actualización resiliente vía Tauri Rust.
 */
@Injectable({
  providedIn: 'root',
})
export class CalendarioService {
  private firebaseService = inject(FirebaseService);
  private ngZone = inject(NgZone);
  private readonly EVENTS_COL = 'calendar_events';
  private readonly HOLIDAYS_COL = 'calendar_holidays';

  /**
   * Escucha los eventos, reuniones y festividades propios almacenados en Firestore en tiempo real.
   */
  listenEventosPropios(): Observable<EventoPropioCalendario[]> {
    return new Observable<EventoPropioCalendario[]>((observer) => {
      const colRef = collection(this.firebaseService.db, this.EVENTS_COL);
      const q = query(colRef, orderBy('fecha', 'asc'));
      let activeUnsub: () => void = () => {};

      activeUnsub = onSnapshot(
        q,
        (snapshot) => {
          const items = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EventoPropioCalendario, 'id'>),
          }));
          this.ngZone.run(() => observer.next(items));
        },
        (error) => {
          console.warn('Fallback sin orden en listenEventosPropios:', error);
          activeUnsub = onSnapshot(
            colRef,
            (snapFallback) => {
              const items = snapFallback.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<EventoPropioCalendario, 'id'>),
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
   * Crea un evento o festividad propia de WolfTeI en Firestore.
   */
  crearEvento(evento: Omit<EventoPropioCalendario, 'id'>): Observable<string> {
    const colRef = collection(this.firebaseService.db, this.EVENTS_COL);
    const limpio: Record<string, any> = {
      titulo: evento.titulo.trim().slice(0, 120),
      fecha: evento.fecha.trim().slice(0, 10),
      categoria: evento.categoria,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (evento.hora?.trim()) limpio['hora'] = evento.hora.trim().slice(0, 10);
    if (evento.descripcion?.trim()) limpio['descripcion'] = evento.descripcion.trim().slice(0, 400);

    return from(addDoc(colRef, limpio).then((ref) => ref.id));
  }

  /**
   * Actualiza un evento propio existente.
   */
  actualizarEvento(id: string, data: Partial<EventoPropioCalendario>): Observable<void> {
    const docRef = doc(this.firebaseService.db, this.EVENTS_COL, id);
    const patch: Record<string, any> = { updatedAt: new Date().toISOString() };
    if (data.titulo !== undefined) patch['titulo'] = data.titulo.trim().slice(0, 120);
    if (data.fecha !== undefined) patch['fecha'] = data.fecha.trim().slice(0, 10);
    if (data.categoria !== undefined) patch['categoria'] = data.categoria;
    if (data.hora !== undefined) patch['hora'] = data.hora.trim().slice(0, 10);
    if (data.descripcion !== undefined) patch['descripcion'] = data.descripcion.trim().slice(0, 400);

    return from(updateDoc(docRef, patch));
  }

  /**
   * Elimina un evento propio del calendario.
   */
  eliminarEvento(id: string): Observable<void> {
    const docRef = doc(this.firebaseService.db, this.EVENTS_COL, id);
    return from(deleteDoc(docRef));
  }

  /**
   * Devuelve feriados para un año combinando motor offline, caché propio en Firestore
   * y actualización oficial vía comando Rust anti-SSRF cuando sea necesario.
   */
  async obtenerFeriadosAnio(
    anio: number,
    forzarRefresco = false
  ): Promise<{ feriados: FeriadoFecha[]; origenTexto: string }> {
    const baseOffline = calcularFeriadosArgentinaOffline(anio);
    const docRef = doc(this.firebaseService.db, this.HOLIDAYS_COL, String(anio));

    // 1. Consultar caché persistido propio en Firestore (resiliencia ante cortes de APIs externas)
    let cacheados: FeriadoExternoDto[] | null = null;
    let cacheVigente = false;

    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as { items?: FeriadoExternoDto[]; syncedAt?: string };
        if (Array.isArray(data.items) && data.items.length > 0) {
          cacheados = data.items;
          const ts = data.syncedAt ? new Date(data.syncedAt).getTime() : 0;
          cacheVigente = !forzarRefresco && Date.now() - ts < CACHE_TTL_MS;
        }
      }
    } catch {
      // Si no hay caché o permisos aún sin refrescar, seguimos con offline/Tauri
    }

    if (cacheVigente && cacheados) {
      return {
        feriados: fusionarFeriadosConOficiales(baseOffline, cacheados),
        origenTexto: 'Oficial cacheado (WolfTeI DB)',
      };
    }

    // 2. Intentar sincronización segura desde el backend Rust (whitelist anti-SSRF OWASP A10)
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const oficiales = await invoke<FeriadoExternoDto[]>('fetch_feriados_ar', { anio });
      if (Array.isArray(oficiales) && oficiales.length > 0) {
        // Persistir copia soberana en Firestore sin bloquear la respuesta
        setDoc(docRef, {
          anio,
          items: oficiales,
          syncedAt: new Date().toISOString(),
        }).catch(() => {});

        return {
          feriados: fusionarFeriadosConOficiales(baseOffline, oficiales),
          origenTexto: 'Oficial actualizado (AR)',
        };
      }
    } catch {
      // Sin red o fuera de Tauri: fallback limpio a caché o motor offline
    }

    if (cacheados) {
      return {
        feriados: fusionarFeriadosConOficiales(baseOffline, cacheados),
        origenTexto: 'Oficial cacheado (sin conexión actual)',
      };
    }

    return {
      feriados: baseOffline,
      origenTexto: 'Cálculo local offline (Ley 27.399)',
    };
  }
}
