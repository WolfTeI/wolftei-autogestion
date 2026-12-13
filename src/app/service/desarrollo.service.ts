import { Injectable, inject, NgZone } from '@angular/core';
import { BehaviorSubject, Observable, Subscription, finalize, from, of, shareReplay } from 'rxjs';
import { AuthService } from './auth.service';
import { esEntornoTauri, invocarBackend } from '../core/ipc/tauri-ipc.util';

export type AreaDesarrollo = 'analisis' | 'programacion_qa' | 'implementacion' | 'soporte';
export type TipoTarea = 'feature' | 'bug' | 'tecnica' | 'cambio_alcance';
export type PrioridadTarea = 'alta' | 'media' | 'baja';
export type EstadoSprint = 'planificado' | 'activo' | 'cerrado';

export interface SprintProyecto {
  id?: string;
  proyectoId: string;
  nombre: string;
  objetivo?: string;
  fechaInicio: string;
  fechaFin: string;
  estado: EstadoSprint;
  creadoPorUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TareaDesarrollo {
  id?: string;
  proyectoId: string;
  sprintId?: string | null;
  area: AreaDesarrollo;
  estado: string;
  titulo: string;
  descripcion?: string;
  tipo: TipoTarea;
  prioridad: PrioridadTarea;
  estimacionHoras?: number;
  reporteFalla?: string;
  creadoPorUid?: string;
  creadoPorNombre?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ColumnaTableroDto {
  id: string;
  label: string;
}

export interface DefinicionAreaTablero {
  area: AreaDesarrollo;
  nombre: string;
  columnas: ColumnaTableroDto[];
}

export interface TableroProyectoDto {
  sprints: SprintProyecto[];
  tareas: TareaDesarrollo[];
  catalogoAreas: DefinicionAreaTablero[];
}

/**
 * Servicio UI de Desarrollo Ágil (Backlog, Sprints y Tableros por Área)
 * conectado al motor Rust (`commands/desarrollo.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class DesarrolloService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);
  private tablerosStreams = new Map<string, Observable<TableroProyectoDto>>();

  /** Escucha en vivo Sprints, Backlog y tareas de un proyecto concreto desde Rust compartiendo listener por ID. */
  listenTablerosProyecto(proyectoId: string): Observable<TableroProyectoDto> {
    if (!esEntornoTauri()) {
      return of({ sprints: [], tareas: [], catalogoAreas: [] });
    }
    const cached = this.tablerosStreams.get(proyectoId);
    if (cached) return cached;

    const stream$ = new Observable<TableroProyectoDto>((observer) => {
      let cerrado = false;
      let unlistenTauri: (() => void) | null = null;
      let subSesion: Subscription | undefined;

      const recargar = async () => {
        if (cerrado || !this.authService.sesionBackendLista$.value) return;
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          const dto = await invoke<TableroProyectoDto>('listar_tableros_proyecto_backend', {
            proyectoId,
          });
          if (!cerrado) {
            this.ngZone.run(() => observer.next(dto));
          }
        } catch (err) {
          if (!cerrado) {
            console.warn('Error cargando tableros desde Rust:', err);
          }
        }
      };

      (async () => {
        try {
          const { listen } = await import('@tauri-apps/api/event');
          const unlisten = await listen('desarrollo://actualizado', () => recargar());
          if (cerrado) unlisten();
          else unlistenTauri = unlisten;
        } catch {
          // Listener opcional
        }

        subSesion = this.authService.sesionBackendLista$.subscribe((lista) => {
          if (lista) recargar();
        });
      })();

      return () => {
        cerrado = true;
        subSesion?.unsubscribe();
        if (unlistenTauri) unlistenTauri();
      };
    }).pipe(
      finalize(() => this.tablerosStreams.delete(proyectoId)),
      shareReplay({ bufferSize: 1, refCount: true })
    );

    this.tablerosStreams.set(proyectoId, stream$);
    return stream$;
  }

  crearSprint(input: {
    proyectoId: string;
    proyectoTitulo?: string;
    nombre: string;
    objetivo?: string;
    fechaInicio: string;
    fechaFin: string;
    activarAhora: boolean;
    agendarCierreEnCalendario: boolean;
  }): Observable<SprintProyecto> {
    return from(
      invocarBackend<SprintProyecto>(
        this.authService.sesionBackendLista$ as BehaviorSubject<boolean>,
        'crear_sprint_backend',
        { input }
      )
    );
  }

  cambiarEstadoSprint(
    sprintId: string,
    proyectoId: string,
    nuevoEstado: EstadoSprint,
    devolverPendientesAlBacklog = true
  ): Observable<void> {
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$ as BehaviorSubject<boolean>,
        'cambiar_estado_sprint_backend',
        { sprintId, proyectoId, nuevoEstado, devolverPendientesAlBacklog }
      )
    );
  }

  crearTarea(input: {
    proyectoId: string;
    sprintId?: string | null;
    area: AreaDesarrollo;
    estado?: string;
    titulo: string;
    descripcion?: string;
    tipo: TipoTarea;
    prioridad: PrioridadTarea;
    estimacionHoras?: number;
  }): Observable<TareaDesarrollo> {
    return from(
      invocarBackend<TareaDesarrollo>(
        this.authService.sesionBackendLista$ as BehaviorSubject<boolean>,
        'crear_tarea_desarrollo_backend',
        { input }
      )
    );
  }

  moverTarea(params: {
    tareaId: string;
    nuevaArea?: AreaDesarrollo;
    nuevoEstado?: string;
    cambiarSprint?: boolean;
    nuevoSprintId?: string | null;
    reporteFalla?: string;
  }): Observable<TareaDesarrollo> {
    return from(
      invocarBackend<TareaDesarrollo>(
        this.authService.sesionBackendLista$ as BehaviorSubject<boolean>,
        'mover_tarea_desarrollo_backend',
        {
          tareaId: params.tareaId,
          nuevaArea: params.nuevaArea ?? null,
          nuevoEstado: params.nuevoEstado ?? null,
          cambiarSprint: params.cambiarSprint ?? false,
          nuevoSprintId: params.nuevoSprintId ?? null,
          reporteFalla: params.reporteFalla ?? null,
        }
      )
    );
  }

  eliminarTarea(tareaId: string): Observable<void> {
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$ as BehaviorSubject<boolean>,
        'eliminar_tarea_desarrollo_backend',
        { tareaId }
      )
    );
  }
}
