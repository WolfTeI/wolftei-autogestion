import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export interface Modulo {
  name: string;
  description: string;
}

export interface Fase {
  label: string;
  weeks: string;
}

export interface InfraItem {
  name: string;
  price: number;
  currency: 'ARS' | 'USD';
}

export interface PricingDetails {
  baseRate: number;
  devHours: number;
  pmMarginPercent: number;
  riskMarginPercent: number;
  investigationMarginPercent: number;
  infrastructureCost: number;
}

export interface Propuesta {
  id?: string;
  token?: string;
  clientId?: string;
  title: string;
  clientPreviewName: string;
  clientPreviewEmail?: string;
  objective: string;
  modules: Modulo[];
  techStack: string;
  platform: string;
  persistence: string;
  phases: Fase[];
  totalAmount: number;
  currency: 'ARS' | 'USD';
  paymentTerms: string;
  validDays: number;
  warrantyDays: number;
  notes?: string;
  discountPercent?: number;
  infrastructureItems?: InfraItem[];
  pricingDetails?: PricingDetails;
  status?: string;
  proyectoId?: string;
  createdAt?: string;
  updatedAt?: string;
  viewedAt?: string;
  expiresAt?: string;
  acceptedAt?: string;
  clientLegalName?: string;
  clientTaxId?: string;
  clientAddress?: string;
  clientEmail?: string;
}

export interface AceptacionCliente {
  clientLegalName: string;
  clientTaxId: string;
  clientAddress: string;
  clientEmail: string;
}

/**
 * Fachada comercial de Propuestas delegada al backend nativo en Rust (`commands/comercial.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class PropuestasService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  crear(data: Partial<Propuesta>): Observable<{ id: string; token: string; link: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ id: string; token: string; link: string }>(
        this.authService.sesionBackendLista$,
        'crear_propuesta_backend',
        { input: data }
      )
    );
  }

  private readonly propuestas$ = crearStreamDesdeBackend<Propuesta[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'propuestas://actualizadas',
    comandoLista: 'listar_propuestas_backend',
    fallbackSinTauri: [],
    pollIntervalMs: 30000,
  });

  listenPropuestas(): Observable<Propuesta[]> {
    return this.propuestas$;
  }

  listar(): Observable<Propuesta[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Propuesta[]>(this.authService.sesionBackendLista$, 'listar_propuestas_backend')
    );
  }

  getById(id: string): Observable<Propuesta> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<Propuesta>(this.authService.sesionBackendLista$, 'obtener_propuesta_backend', {
        id,
      })
    );
  }

  cambiarEstado(id: string, status: string): Observable<{ message: string }> {
    return this.actualizar(id, { status });
  }

  actualizar(id: string, data: Partial<Propuesta>): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ message: string }>(
        this.authService.sesionBackendLista$,
        'actualizar_propuesta_backend',
        { id, patch: data }
      )
    );
  }

  eliminar(id: string): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ message: string }>(
        this.authService.sesionBackendLista$,
        'eliminar_propuesta_backend',
        { id }
      )
    );
  }

  getByToken(token: string): Observable<Propuesta> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<Propuesta>(
        this.authService.sesionBackendLista$,
        'obtener_propuesta_token_backend',
        { token }
      )
    );
  }

  aceptar(token: string, datos: AceptacionCliente): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ message: string }>(
        this.authService.sesionBackendLista$,
        'aceptar_propuesta_backend',
        { token, datos }
      )
    );
  }
}
