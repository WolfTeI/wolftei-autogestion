import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export interface Pago {
  id?: string;
  propuestaId?: string | null;
  clientId?: string | null;
  amount: number;
  currency: 'ARS' | 'USD';
  contractCurrency?: 'ARS' | 'USD';
  exchangeRate?: number;
  montoEquivalenteContrato?: number;
  concept: 'anticipo' | 'saldo' | 'total' | 'cuota' | 'otro';
  paymentMethod: 'transferencia' | 'usdt' | 'efectivo' | 'mercadopago';
  receiptNumber?: string;
  fechaCobro?: string;
  periodoMes?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Fachada de Cobranzas y Pagos delegada íntegramente al backend Rust (`commands/finanzas.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class PagosService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  registrar(pago: Pago): Observable<{ id: string; message: string; pago: Pago }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ id: string; message: string; pago: Pago }>(
        this.authService.sesionBackendLista$,
        'registrar_pago_backend',
        { pago }
      )
    );
  }

  listarPorPropuesta(propuestaId: string): Observable<Pago[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Pago[]>(
        this.authService.sesionBackendLista$,
        'listar_pagos_por_campo_backend',
        { campo: 'propuestaId', valor: propuestaId }
      )
    );
  }

  listarPorCliente(clientId: string): Observable<Pago[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Pago[]>(
        this.authService.sesionBackendLista$,
        'listar_pagos_por_campo_backend',
        { campo: 'clientId', valor: clientId }
      )
    );
  }

  eliminar(id: string): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'eliminar_pago_backend', {
        id,
      }).then(() => ({ message: 'Cobro eliminado exitosamente' }))
    );
  }

  private readonly pagos$ = crearStreamDesdeBackend<Pago[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'pagos://actualizados',
    comandoLista: 'listar_pagos_backend',
    fallbackSinTauri: [],
  });

  listenPagos(): Observable<Pago[]> {
    return this.pagos$;
  }

  listarTodos(): Observable<Pago[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Pago[]>(this.authService.sesionBackendLista$, 'listar_pagos_backend')
    );
  }

  async autoSanarPagosHuerfanos(): Promise<number> {
    if (!esEntornoTauri()) return 0;
    try {
      return await invocarBackend<number>(
        this.authService.sesionBackendLista$,
        'auto_sanar_pagos_huerfanos_backend'
      );
    } catch {
      return 0;
    }
  }
}
