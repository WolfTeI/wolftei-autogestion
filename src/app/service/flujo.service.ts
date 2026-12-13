import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export type EstadoEstimacion =
  | 'pendiente_arquitectura'
  | 'cotizado_arquitectura'
  | 'descartado'
  | 'convertido_propuesta';

export type TipoReglaBlacklist = 'bloqueado' | 'costo_tercero' | 'exclusion';

export interface ReferenciaCostoTercero {
  id?: string;
  codigo: string;
  categoria: string;
  tipoRegla?: TipoReglaBlacklist;
  titulo: string;
  reglaAlcance: string;
  costoAdicionalTipo: string;
  activo?: boolean;
  esDefault?: boolean;
}

export interface PlantillaPropuestaComercial {
  id?: string;
  codigo: string;
  titulo: string;
  plataforma: string;
  stackRecomendado: string;
  requerimientos: string;
  modulos: ModuloEstimado[];
  horasTotales: number;
  tarifaHoraBase: number;
  margenRiesgoPercent: number;
  precioBaseSugerido: number;
  currency: 'USD' | 'ARS';
  deliveryDays: number;
  warrantyDays: number;
  paymentTerms: string;
  esDefault?: boolean;
}

export interface ModuloEstimado {
  name: string;
  description: string;
  horasEstimadas: number;
}

export interface SolicitudEstimacion {
  id?: string;
  clientId?: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  tituloProyecto: string;
  problemaRaiz: string;
  objetivoNegocio?: string;
  presupuestoCliente?: string;
  plazoDeseado?: string;
  plataforma: string;
  serviciosTerceros?: string[];
  notasVentas?: string;
  proyectoMadreId?: string | null;
  ticketSoporteOrigen?: string | null;
  estado: EstadoEstimacion;
  solicitadoPorNombre?: string;
  stackRecomendado?: string;
  requerimientos?: string;
  modulos?: ModuloEstimado[];
  horasTotales?: number;
  tarifaHoraBase?: number;
  margenRiesgoPercent?: number;
  costosInfraIncluidos?: number;
  currency?: 'USD' | 'ARS';
  subtotalDesarrollo?: number;
  precioBaseSugerido?: number;
  observacionesArquitectura?: string;
  cotizadoPorNombre?: string;
  fechaCotizacion?: string;
  propuestaId?: string;
  propuestaToken?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RegistroBitacoraProyecto {
  id: string;
  areaOrigen: string;
  areaDestino: string;
  autorNombre: string;
  autorUid: string;
  tipoMovimiento: string;
  titulo: string;
  observaciones: string;
  linkDemo?: string;
  estadoProyectoResultante?: string;
  fechaIso: string;
}

/**
 * Servicio puente IPC hacia el flujo operativo completo en Rust (`commands/flujo.rs`):
 * Ventas ↔ Arquitectura, Órdenes/Demo/Bitácora del Proyecto y Aduana de Soporte.
 */
@Injectable({
  providedIn: 'root',
})
export class FlujoService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly estimaciones$ = crearStreamDesdeBackend<SolicitudEstimacion[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'flujo://estimaciones',
    comandoLista: 'listar_estimaciones_backend',
    fallbackSinTauri: [],
    pollIntervalMs: 25000,
  });

  private readonly blacklist$ = crearStreamDesdeBackend<ReferenciaCostoTercero[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'flujo://config',
    comandoLista: 'listar_blacklist_comercial_backend',
    fallbackSinTauri: [],
    pollIntervalMs: 30000,
  });

  private readonly plantillasPropuesta$ = crearStreamDesdeBackend<PlantillaPropuestaComercial[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'flujo://config',
    comandoLista: 'listar_plantillas_propuesta_backend',
    fallbackSinTauri: [],
    pollIntervalMs: 30000,
  });

  listenEstimaciones(): Observable<SolicitudEstimacion[]> {
    return this.estimaciones$;
  }

  obtenerCatalogoCostosTerceros(): Observable<ReferenciaCostoTercero[]> {
    if (!esEntornoTauri()) return from(Promise.resolve([]));
    return from(
      invocarBackend<ReferenciaCostoTercero[]>(
        this.authService.sesionBackendLista$,
        'obtener_catalogo_costos_terceros_backend'
      )
    );
  }

  crearEstimacionVentas(input: Partial<SolicitudEstimacion>): Observable<SolicitudEstimacion> {
    return from(
      invocarBackend<SolicitudEstimacion>(
        this.authService.sesionBackendLista$,
        'crear_estimacion_ventas_backend',
        { input }
      )
    );
  }

  cotizarDesdeArquitectura(
    id: string,
    cotizacion: {
      stackRecomendado: string;
      requerimientos: string;
      modulos: ModuloEstimado[];
      horasTotales: number;
      tarifaHoraBase: number;
      margenRiesgoPercent: number;
      costosInfraIncluidos: number;
      currency: 'USD' | 'ARS';
      observacionesArquitectura: string;
    }
  ): Observable<unknown> {
    return from(
      invocarBackend<unknown>(
        this.authService.sesionBackendLista$,
        'cotizar_estimacion_arquitectura_backend',
        { id, cotizacion }
      )
    );
  }

  convertirAPropuesta(params: {
    id: string;
    descuentoPercent: number;
    motivoDescuento?: string;
    paymentTerms?: string;
    validDays?: number;
    warrantyDays?: number;
  }): Observable<{ propuestaId: string; token: string; link: string }> {
    return from(
      invocarBackend<{ propuestaId: string; token: string; link: string }>(
        this.authService.sesionBackendLista$,
        'convertir_estimacion_a_propuesta_backend',
        {
          id: params.id,
          descuentoPercent: params.descuentoPercent,
          motivoDescuento: params.motivoDescuento ?? null,
          paymentTerms: params.paymentTerms ?? null,
          validDays: params.validDays ?? null,
          warrantyDays: params.warrantyDays ?? null,
        }
      )
    );
  }

  registrarHitoBitacora(
    proyectoId: string,
    input: {
      areaOrigen: string;
      areaDestino: string;
      tipoMovimiento: string;
      titulo: string;
      observaciones: string;
      linkDemo?: string;
      manualUso?: string;
      estadoProyectoResultante?: string;
    }
  ): Observable<RegistroBitacoraProyecto> {
    return from(
      invocarBackend<RegistroBitacoraProyecto>(
        this.authService.sesionBackendLista$,
        'registrar_hito_bitacora_proyecto_backend',
        { proyectoId, input }
      )
    );
  }

  derivarTicketSoporte(input: {
    proyectoId: string;
    titulo: string;
    descripcion: string;
    resolucion: 'uso_resuelto' | 'bug_programacion' | 'mejora_ventas';
  }): Observable<unknown> {
    return from(
      invocarBackend<unknown>(
        this.authService.sesionBackendLista$,
        'derivar_ticket_soporte_backend',
        { input }
      )
    );
  }

  listenBlacklist(): Observable<ReferenciaCostoTercero[]> {
    return this.blacklist$;
  }

  guardarItemBlacklist(item: Partial<ReferenciaCostoTercero>, id?: string): Observable<ReferenciaCostoTercero> {
    return from(
      invocarBackend<ReferenciaCostoTercero>(
        this.authService.sesionBackendLista$,
        'guardar_item_blacklist_backend',
        { id: id ?? null, item }
      )
    );
  }

  eliminarItemBlacklist(id: string): Observable<void> {
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'eliminar_item_blacklist_backend',
        { id }
      )
    );
  }

  listenPlantillasPropuesta(): Observable<PlantillaPropuestaComercial[]> {
    return this.plantillasPropuesta$;
  }

  guardarPlantillaPropuesta(
    plantilla: Partial<PlantillaPropuestaComercial>,
    id?: string
  ): Observable<PlantillaPropuestaComercial> {
    return from(
      invocarBackend<PlantillaPropuestaComercial>(
        this.authService.sesionBackendLista$,
        'guardar_plantilla_propuesta_backend',
        { id: id ?? null, plantilla }
      )
    );
  }

  eliminarPlantillaPropuesta(id: string): Observable<void> {
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'eliminar_plantilla_propuesta_backend',
        { id }
      )
    );
  }

  crearPropuestaDesdePlantilla(params: {
    plantillaId: string;
    clientId?: string;
    clientName: string;
    clientEmail?: string;
    tituloProyecto?: string;
    descuentoPercent: number;
    motivoDescuento?: string;
    costosTercerosExcluidos?: string[];
  }): Observable<{ propuestaId: string; token: string; link: string }> {
    return from(
      invocarBackend<{ propuestaId: string; token: string; link: string }>(
        this.authService.sesionBackendLista$,
        'crear_propuesta_rapida_plantilla_backend',
        {
          plantillaId: params.plantillaId,
          input: {
            clientId: params.clientId ?? '',
            clientName: params.clientName,
            clientEmail: params.clientEmail ?? '',
            tituloProyecto: params.tituloProyecto ?? '',
            descuentoPercent: params.descuentoPercent,
            motivoDescuento: params.motivoDescuento ?? '',
            costosTercerosExcluidos: params.costosTercerosExcluidos ?? [],
          },
        }
      )
    );
  }
}
