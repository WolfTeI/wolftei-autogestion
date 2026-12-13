import { Injectable, inject, NgZone, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, from, tap } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';
import { registrarProveedorPlantillasLegales } from '../utils/plantillas-legales.util';

export type CategoriaPlantillaLegal =
  | 'contrato'
  | 'nda'
  | 'garantia'
  | 'mantenimiento'
  | 'empleado'
  | 'desvinculacion'
  | 'capacitacion'
  | 'estatuto'
  | 'politica';
export type EstadoLegalDocumento = 'vigente' | 'en_revision' | 'reclamo' | 'rescindido';

export interface PlantillaLegal {
  id: string;
  codigo: string;
  titulo: string;
  categoria: CategoriaPlantillaLegal;
  version: string;
  vigente: boolean;
  contenidoMarkdown: string;
  notasInternas?: string;
  ultimaRevision?: string;
  actualizadoPorUid?: string | null;
}

export interface EvidenciaFirmaCliente {
  id: string;
  fuente: string;
  modalidadFirma: 'web' | 'presencial';
  tituloDocumento: string;
  plantillaCodigo: string;
  proyectoId?: string | null;
  proyectoTitulo?: string | null;
  propuestaToken?: string | null;
  fechaFirma: string;
  firmadoPorNombre: string;
  firmadoPorCuitDni: string;
  emailFirmante: string;
  domicilioLegal: string;
  ipFirmante?: string | null;
  userAgentFirmante?: string | null;
  lugarFirma?: string | null;
  codigoVerificacion: string;
  estadoLegal: EstadoLegalDocumento;
  garantiaEstado?: string | null;
  garantiaDias?: number | null;
  observaciones?: string | null;
}

export interface ProyectoContratadoLegalDto {
  proyectoId: string;
  titulo: string;
  estadoOperativo: string;
  faseActual: string;
  fechaPropuesta?: string | null;
  fechaVistoCliente?: string | null;
  fechaAceptacionWeb?: string | null;
  fechaInicioDesarrollo?: string | null;
  plazoPactadoDias?: number | null;
  fechaEntregaActa?: string | null;
  garantiaDias: number;
  propuestaToken?: string | null;
  ipAceptacion?: string | null;
}

export interface DossierLegalClienteDto {
  clientId: string;
  nombre: string;
  empresa: string;
  cuitDni: string;
  email: string;
  telefono: string;
  direccion: string;
  totalDocumentos: number;
  totalWeb: number;
  totalPresenciales: number;
  tieneReclamoAbierto: boolean;
  proyectosContratados: ProyectoContratadoLegalDto[];
  documentos: EvidenciaFirmaCliente[];
}

export interface NuevoRegistroPresencialInput {
  clientId: string;
  clientName: string;
  proyectoId?: string;
  proyectoTitulo?: string;
  plantillaCodigo: string;
  tituloDocumento: string;
  modalidadFirma: 'presencial' | 'web';
  fechaFirma: string;
  firmadoPorNombre: string;
  firmadoPorCuitDni?: string;
  emailFirmante?: string;
  domicilioLegal?: string;
  lugarFirma?: string;
  estadoLegal: EstadoLegalDocumento;
  observaciones?: string;
}

/**
 * Fachada IPC hacia el backend Rust de Legales (`commands/legales.rs`).
 * Gestiona contratos vigentes y dossiers probatorios sin exponer datos monetarios.
 */
@Injectable({
  providedIn: 'root',
})
export class LegalesService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  /** Caché reactiva de plantillas maestras vigentes disponible para todas las áreas (Ventas, RRHH, Desarrollo, etc.). */
  public readonly plantillasVigentes = signal<PlantillaLegal[]>([]);

  /** Stream multicast compartido para plantillas legales; evita múltiples listeners IPC simultáneos. */
  private readonly plantillas$ = crearStreamDesdeBackend<PlantillaLegal[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'legales://actualizado',
    comandoLista: 'listar_plantillas_legales_backend',
    fallbackSinTauri: [],
  }).pipe(tap((lista) => this.plantillasVigentes.set(lista ?? [])));

  constructor() {
    registrarProveedorPlantillasLegales(() => this.plantillasVigentes());
    if (esEntornoTauri()) {
      this.plantillas$.pipe(takeUntilDestroyed()).subscribe({ error: () => {} });
    }
  }

  recargarCachePlantillas(): void {
    invocarBackend<PlantillaLegal[]>(
      this.authService.sesionBackendLista$,
      'listar_plantillas_legales_backend'
    )
      .then((lista) => this.plantillasVigentes.set(lista ?? []))
      .catch(() => {});
  }

  listenPlantillas(): Observable<PlantillaLegal[]> {
    return this.plantillas$;
  }

  obtenerVigentePorCodigo(codigo: string): PlantillaLegal | undefined {
    const norm = codigo.trim().toUpperCase();
    return this.plantillasVigentes().find(
      (p) => p.vigente && p.codigo.trim().toUpperCase() === norm
    );
  }

  guardarPlantilla(plantilla: Partial<PlantillaLegal>): Observable<PlantillaLegal> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<PlantillaLegal>(
        this.authService.sesionBackendLista$,
        'guardar_plantilla_legal_backend',
        { plantilla }
      )
    ).pipe(tap(() => this.recargarCachePlantillas()));
  }

  buscarDossiers(filtro = ''): Observable<DossierLegalClienteDto[]> {
    if (!esEntornoTauri()) {
      return from(Promise.resolve([]));
    }
    return from(
      invocarBackend<DossierLegalClienteDto[]>(
        this.authService.sesionBackendLista$,
        'buscar_dossiers_legales_backend',
        { filtro: filtro.trim() || null }
      )
    );
  }

  registrarFirmaPresencial(registro: NuevoRegistroPresencialInput): Observable<unknown> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<unknown>(
        this.authService.sesionBackendLista$,
        'registrar_firma_presencial_backend',
        { registro }
      )
    );
  }

  actualizarEstadoDocumento(
    id: string,
    estadoLegal: EstadoLegalDocumento,
    observaciones?: string
  ): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'actualizar_estado_documento_legal_backend',
        { id, estadoLegal, observaciones: observaciones ?? null }
      )
    );
  }
}
