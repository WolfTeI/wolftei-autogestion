import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from './auth.service';
import {
  calcularFeriadosArgentinaOffline,
  FeriadoFecha,
  fusionarFeriadosConOficiales,
} from '../utils/feriados-ar.util';
import {
  CategoriaEventoPropio,
  EventoPropioCalendario,
} from '../core/agenda/agenda-modelo.util';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export type { CategoriaEventoPropio, EventoPropioCalendario };

interface FeriadosBackendResponse {
  items: { fecha: string; nombre: string; tipo: string }[];
  origenTexto: string;
}

/**
 * Fachada liviana de Agenda y Feriados que delega toda lógica, validación RBAC, privacidad
 * y persistencia al backend nativo en Rust (`src-tauri/src/commands/agenda.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class CalendarioService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly eventos$ = crearStreamDesdeBackend<EventoPropioCalendario[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'agenda://actualizada',
    comandoLista: 'listar_eventos_calendario',
    fallbackSinTauri: [],
  });

  /** Escucha en tiempo real los eventos visibles compartiendo un único listener IPC. */
  listenEventosPropios(): Observable<EventoPropioCalendario[]> {
    return this.eventos$;
  }

  /** Escucha citas, revisiones y entregas vinculadas a un proyecto desde Rust. */
  listenEventosProyecto(proyectoId: string): Observable<EventoPropioCalendario[]> {
    return this.listenEventosPropios().pipe(
      map((evs) => evs.filter((ev) => ev.proyectoId === proyectoId))
    );
  }

  /** Crea un evento delegando validaciones RBAC, autoría y persistencia al comando Rust. */
  crearEvento(evento: Omit<EventoPropioCalendario, 'id'>): Observable<string> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<EventoPropioCalendario>(
        this.authService.sesionBackendLista$,
        'crear_evento_calendario',
        { input: evento }
      ).then((c) => c.id || '')
    );
  }

  /** Actualiza un evento validando titularidad y permisos en el backend Rust. */
  actualizarEvento(id: string, data: Partial<EventoPropioCalendario>): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'actualizar_evento_calendario', {
        id,
        patch: data,
      })
    );
  }

  /** Elimina un evento validando titularidad y permisos en el backend Rust. */
  eliminarEvento(id: string): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'eliminar_evento_calendario', {
        id,
      })
    );
  }

  /** Mueve o programa una de las fechas hito base de un proyecto desde el backend Rust. */
  actualizarHitoProyecto(
    proyectoId: string,
    campo: 'fechaVistaPrevia' | 'fechaDemo' | 'fechaMvp' | 'fechaEntrega',
    fecha: string | null
  ): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'actualizar_hito_proyecto', {
        proyectoId,
        campo,
        fecha,
      })
    );
  }

  /** Obtiene feriados AR combinando caché/consulta oficial desde Rust con motor local offline. */
  async obtenerFeriadosAnio(
    anio: number,
    forzarRefresco = false
  ): Promise<{ feriados: FeriadoFecha[]; origenTexto: string }> {
    const baseOffline = calcularFeriadosArgentinaOffline(anio);
    if (!esEntornoTauri()) {
      return { feriados: baseOffline, origenTexto: 'Cálculo local offline' };
    }

    try {
      const res = await invocarBackend<FeriadosBackendResponse>(
        this.authService.sesionBackendLista$,
        'obtener_feriados_calendario',
        { anio, forzarRefresco }
      );
      if (Array.isArray(res.items) && res.items.length > 0) {
        return {
          feriados: fusionarFeriadosConOficiales(baseOffline, res.items),
          origenTexto: res.origenTexto,
        };
      }
    } catch {
      // Fallback resiliente a cálculo local determinístico
    }

    return { feriados: baseOffline, origenTexto: 'Cálculo local offline' };
  }
}
