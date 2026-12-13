import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export type CategoriaGasto =
  | 'infraestructura'
  | 'licencias_software'
  | 'equipamiento_hardware'
  | 'servicios_profesionales'
  | 'impuestos'
  | 'marketing'
  | 'viaticos'
  | 'otro';

export type TipoDestinoGasto = 'gasto_operativo' | 'inversion' | 'sueldo_honorario' | 'retiro_capital';
export type EstadoPagoGasto = 'pendiente_pago' | 'pagado';

export interface Gasto {
  id?: string;
  fecha: string;
  periodoMes?: string;
  concepto: string;
  monto: number;
  currency: 'ARS' | 'USD';
  tipoCambio?: number;
  categoria: CategoriaGasto;
  tipoDestino: TipoDestinoGasto;
  estadoPago?: EstadoPagoGasto;
  fechaPago?: string | null;
  beneficiario?: string | null;
  origenArea?: string;
  pagadoPorNombre?: string;
  metodoPago: 'tarjeta' | 'transferencia' | 'efectivo' | 'usdt' | 'mercadopago';
  comprobanteRef?: string;
  proyectoId?: string | null;
  proyectoTitulo?: string | null;
  notas?: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Fachada de Gastos e Inversiones delegada al backend nativo en Rust (`commands/finanzas.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class GastosService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  registrar(gasto: Gasto): Observable<{ id: string; gasto: Gasto }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ id: string; gasto: Gasto }>(
        this.authService.sesionBackendLista$,
        'registrar_gasto_backend',
        { gasto }
      )
    );
  }

  private readonly gastos$ = crearStreamDesdeBackend<Gasto[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'gastos://actualizados',
    comandoLista: 'listar_gastos_backend',
    fallbackSinTauri: [],
  });

  listenGastos(): Observable<Gasto[]> {
    return this.gastos$;
  }

  eliminar(id: string): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'eliminar_gasto_backend', {
        id,
      })
    );
  }

  /** Confirma el pago efectivo desde Tesorería sobre una orden emitida por RRHH Liquidaciones. */
  confirmarPagoOrden(
    id: string,
    confirmacion: { metodoPago?: string; comprobanteRef?: string; fechaPago?: string }
  ): Observable<Gasto> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<Gasto>(this.authService.sesionBackendLista$, 'confirmar_pago_egreso_backend', {
        id,
        confirmacion,
      })
    );
  }
}
