import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export interface ModuloSolucion {
  titulo: string;
  descripcion: string;
  impactoOValor: string;
  tiempoEstimadoSugerido?: string;
}

export interface InformeTecnico {
  id?: string;
  token?: string;
  clientId?: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  clientCompany?: string;
  title: string;
  situacionActual: string;
  problemasDetectados: string[];
  resumenSolucion: string;
  modulosSolucion: ModuloSolucion[];
  beneficiosClave: string[];
  prospectoFuturo?: string;
  tecnologiasRecomendadas?: string;
  status: 'borrador' | 'enviado' | 'en_revision' | 'aprobado' | 'presupuestado' | 'rechazado';
  presupuestoId?: string | null;
  notasInternas?: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Fachada de Informes Técnicos delegada al backend nativo en Rust (`commands/informes.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class InformesTecnicosService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly informes$ = crearStreamDesdeBackend<InformeTecnico[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'informes://actualizados',
    comandoLista: 'listar_informes_backend',
    fallbackSinTauri: [],
    pollIntervalMs: 30000,
  });

  listenInformes(): Observable<InformeTecnico[]> {
    return this.informes$;
  }

  getInformes(): Observable<InformeTecnico[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<InformeTecnico[]>(
        this.authService.sesionBackendLista$,
        'listar_informes_backend'
      )
    );
  }

  getInforme(id: string): Observable<InformeTecnico> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<InformeTecnico>(
        this.authService.sesionBackendLista$,
        'obtener_informe_backend',
        { id }
      )
    );
  }

  getInformeByToken(token: string): Observable<InformeTecnico | null> {
    if (!esEntornoTauri()) return of(null);
    return from(
      invocarBackend<InformeTecnico | null>(
        this.authService.sesionBackendLista$,
        'obtener_informe_token_backend',
        { token }
      )
    );
  }

  crearInforme(
    informe: Omit<InformeTecnico, 'id' | 'token'>
  ): Observable<{ id: string; token: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ id: string; token: string }>(
        this.authService.sesionBackendLista$,
        'crear_informe_backend',
        { input: informe }
      )
    );
  }

  actualizarInforme(id: string, parcial: Partial<InformeTecnico>): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'actualizar_informe_backend', {
        id,
        parcial,
      })
    );
  }

  eliminarInforme(id: string): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'eliminar_informe_backend', {
        id,
      })
    );
  }
}
