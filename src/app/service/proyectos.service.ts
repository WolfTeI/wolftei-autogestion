import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export interface CredencialBoveda {
  id: string;
  servicio: string;
  tipo: 'hosting' | 'dominio' | 'servidor' | 'base_de_datos' | 'otro';
  usuario: string;
  cipherTextHex: string;
  ivHex: string;
  saltHex: string;
  urlAcceso?: string;
  vencimientoFecha?: string;
  notas?: string;
  createdAt: string;
}

export interface Proyecto {
  id?: string;
  clientId: string;
  clientName?: string;
  clientPhone?: string;
  clientEmail?: string;
  clientCompany?: string;
  clientTaxId?: string;
  propuestaId?: string;
  title: string;
  description?: string;
  status:
    | 'esperando_anticipo'
    | 'en_progreso'
    | 'testing'
    | 'demo_cliente'
    | 'pago_final_pendiente'
    | 'entregado'
    | 'archivado'
    | 'cancelado';
  currentPhase: string;
  startDate?: string | null;
  endDate?: string | null;
  deliveryDays?: number;
  totalAmount: number;
  currency: string;
  anticipoCobrado?: boolean;
  saldoCobrado?: boolean;
  fechaEntrega?: string | null;
  archivadoFecha?: string | null;
  fechaVistaPrevia?: string | null;
  fechaDemo?: string | null;
  fechaMvp?: string | null;
  tieneSoporteActivo?: boolean;
  reviewToken?: string | null;
  reviewCompleted?: boolean;
  reviewStars?: number;
  reviewComment?: string;
  reviewPublicada?: boolean;
  esProyectoMadre?: boolean;
  parentProjectId?: string | null;
  parentProjectTitle?: string | null;
  versionTag?: string;
  tipoEvolucion?: 'inicial' | 'actualizacion_paradigma' | 'modulo_nuevo' | 'migracion' | 'mantenimiento';
  changelog?: string;
  credenciales?: CredencialBoveda[];
  proveedorInfra?: string;
  cuentaInfra?: string;
  dominio?: string;
  vencimientoHosting?: string;
  vencimientoDominio?: string;
  actaGarantiaGenerada?: boolean;
  actaGarantiaFecha?: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Servicio de Proyectos que delega toda lógica de negocio, conciliación, vitrina pública
 * y persistencia al backend nativo en Rust (`commands/proyectos*.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class ProyectosService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly proyectos$ = crearStreamDesdeBackend<Proyecto[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'proyectos://actualizados',
    comandoLista: 'listar_proyectos_backend',
    fallbackSinTauri: [],
    pollIntervalMs: 30000,
  });

  /** Escucha la lista de proyectos actualizada compartiendo un único listener IPC y timer. */
  listenProyectos(): Observable<Proyecto[]> {
    return this.proyectos$;
  }

  getProyectos(): Observable<Proyecto[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Proyecto[]>(this.authService.sesionBackendLista$, 'listar_proyectos_backend')
    );
  }

  getProyectosPorCliente(clientId: string): Observable<Proyecto[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Proyecto[]>(
        this.authService.sesionBackendLista$,
        'listar_proyectos_cliente_backend',
        { clientId }
      )
    );
  }

  getProyecto(id: string): Observable<Proyecto> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<Proyecto>(this.authService.sesionBackendLista$, 'obtener_proyecto_backend', {
        id,
      })
    );
  }

  crearProyecto(proyecto: Proyecto): Observable<{ id?: string; message: string; proyecto: Proyecto }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<Proyecto>(this.authService.sesionBackendLista$, 'crear_proyecto_backend', {
        input: proyecto,
      }).then((creado) => ({
        id: creado.id,
        message: 'Proyecto creado exitosamente',
        proyecto: creado,
      }))
    );
  }

  actualizarProyecto(id: string, proyecto: Partial<Proyecto>): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'actualizar_proyecto_backend', {
        id,
        patch: proyecto,
      }).then(() => ({ message: 'Proyecto actualizado exitosamente' }))
    );
  }

  async verificarYArchivarEntregadosVencidos(): Promise<number> {
    if (!esEntornoTauri()) return 0;
    try {
      return await invocarBackend<number>(
        this.authService.sesionBackendLista$,
        'verificar_y_archivar_entregados_backend'
      );
    } catch {
      return 0;
    }
  }

  crearEvolucionProyecto(params: {
    parentProjectId: string;
    parentProjectTitle: string;
    clientId: string;
    versionTag: string;
    title: string;
    description: string;
    tipoEvolucion: 'actualizacion_paradigma' | 'modulo_nuevo' | 'migracion' | 'mantenimiento';
    changelog: string;
    totalAmount?: number;
    currency?: string;
  }): Observable<{ id: string; message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ id: string; message: string }>(
        this.authService.sesionBackendLista$,
        'crear_evolucion_proyecto_backend',
        { params }
      )
    );
  }

  eliminarProyecto(id: string): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'eliminar_proyecto_backend', {
        id,
      }).then(() => ({ message: 'Proyecto eliminado exitosamente' }))
    );
  }

  generarLinkEncuesta(id: string): Observable<{ reviewToken: string; link: string; message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ reviewToken: string; link: string; message: string }>(
        this.authService.sesionBackendLista$,
        'generar_link_encuesta_backend',
        { id }
      )
    );
  }

  alternarPublicacionResena(proyectoId: string, publicada: boolean): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'alternar_publicacion_resena_backend',
        { proyectoId, publicada }
      )
    );
  }

  async sincronizarVitrinaPublica(): Promise<void> {
    if (!esEntornoTauri()) return;
    await invocarBackend<void>(
      this.authService.sesionBackendLista$,
      'sincronizar_vitrina_backend'
    ).catch((e) => console.warn('Error al sincronizar vitrina pública:', e));
  }

  crearOObtenerDesdePropuesta(propuesta: {
    id?: string;
    clientId?: string;
    title: string;
    objective?: string;
    notes?: string;
    totalAmount?: number;
    currency?: string;
    deliveryTimeDays?: number;
    clientLegalName?: string;
    clientPreviewName?: string;
    clientEmail?: string;
    clientPreviewEmail?: string;
    clientTaxId?: string;
  }): Observable<{ proyecto: Proyecto; creado: boolean }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ proyecto: Proyecto; creado: boolean }>(
        this.authService.sesionBackendLista$,
        'crear_o_obtener_proyecto_propuesta_backend',
        { propuesta }
      )
    );
  }

  archivarProyecto(id: string): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'archivar_proyecto_backend', {
        id,
      })
    );
  }

  async autoHealProyectosConPagos(): Promise<number> {
    if (!esEntornoTauri()) return 0;
    try {
      return await invocarBackend<number>(
        this.authService.sesionBackendLista$,
        'auto_heal_proyectos_pagos_backend'
      );
    } catch {
      return 0;
    }
  }
}
