import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export interface FiscalSettings {
  razonSocial: string;
  nombreFantasia: string;
  cuit: string;
  condicionIva: string;
  categoriaMonotributo: string;
  ingresosBrutos: string;
  inicioActividades: string;
  domicilioFiscal: string;
  localidad: string;
  provincia: string;
  codigoPostal: string;
  puntoVenta: number;
  cbu: string;
  alias: string;
  banco: string;
  titularCuenta: string;
  cuitTitular: string;
  leyendaComprobante?: string;
  updatedAt?: string;
}

export const FISCAL_DEFAULTS: FiscalSettings = {
  razonSocial: 'Carlos Alberto Prost',
  nombreFantasia: 'WolfTeI · Soluciones Digitales',
  cuit: '20-33607855-6',
  condicionIva: 'Responsable Monotributo',
  categoriaMonotributo: 'Categoría A',
  ingresosBrutos: '20-33607855-6',
  inicioActividades: '2023-10-01',
  domicilioFiscal: 'H. Quiroga 3343',
  localidad: 'Libertad, Merlo',
  provincia: 'Buenos Aires',
  codigoPostal: '1716',
  puntoVenta: 1,
  cbu: '',
  alias: 'WOLFTEI.DIGITAL',
  banco: 'Banco Santander / Brubank',
  titularCuenta: 'Carlos Alberto Prost',
  cuitTitular: '20-33607855-6',
  leyendaComprobante: 'Comprobante digital emitido conforme a normas fiscales y de autogestión de WolfTeI.',
};

/**
 * Servicio de Configuración Fiscal conectado al backend Rust (`commands/fiscal.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class FiscalService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly fiscalSettings$: Observable<FiscalSettings> = esEntornoTauri()
    ? crearStreamDesdeBackend<FiscalSettings | null>({
        sesionLista$: this.authService.sesionBackendLista$,
        ngZone: this.ngZone,
        eventoActualizacion: 'fiscal://actualizado',
        comandoLista: 'obtener_fiscal_backend',
        fallbackSinTauri: FISCAL_DEFAULTS,
      }).pipe(
        map((raw) => (raw ? { ...FISCAL_DEFAULTS, ...raw } : FISCAL_DEFAULTS)),
        shareReplay({ bufferSize: 1, refCount: true })
      )
    : of(FISCAL_DEFAULTS);

  listenFiscalSettings(): Observable<FiscalSettings> {
    return this.fiscalSettings$;
  }

  guardarConfiguracionFiscal(settings: Partial<FiscalSettings>): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    const data: FiscalSettings = {
      ...FISCAL_DEFAULTS,
      ...settings,
    };
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'guardar_fiscal_backend', {
        settings: data,
      })
    );
  }
}
