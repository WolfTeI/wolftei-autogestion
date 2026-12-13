import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export type TipoServicioSoporte =
  | 'soporte_mensual'
  | 'infraestructura_cloud'
  | 'seguridad_backups'
  | 'bolsa_horas'
  | 'otro';

export type EstadoPagoSoporte = 'al_dia' | 'pendiente_pago' | 'pausado';

export interface ServicioMantenimiento {
  id: string;
  proyectoId?: string | null;
  proyectoTitulo?: string | null;
  tipo: TipoServicioSoporte;
  nombre: string;
  monto: number;
  currency: 'USD' | 'ARS';
  diaCobro: number;
  estadoPago: EstadoPagoSoporte;
  ultimoPagoFecha?: string;
  proximoVencimiento?: string;
  horasIncluidas?: number;
  horasConsumidas?: number;
  notasSLA?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Cliente {
  id?: string;
  name: string;
  taxId?: string;
  email: string;
  phone?: string;
  company?: string;
  address?: string;
  notes?: string;
  serviciosSoporte?: ServicioMantenimiento[];
  reputationScore?: number;
  reviewsCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Servicio CRM de Clientes conectado exclusivamente al backend nativo en Rust (`commands/clientes.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class ClientesService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly clientes$ = crearStreamDesdeBackend<Cliente[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'clientes://actualizados',
    comandoLista: 'listar_clientes_backend',
    fallbackSinTauri: [],
  });

  /** Escucha la lista completa de clientes compartiendo un único listener IPC del backend Rust. */
  listenClientes(): Observable<Cliente[]> {
    return this.clientes$;
  }

  /** Obtiene la lista completa de clientes desde Rust. */
  getClientes(): Observable<Cliente[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Cliente[]>(this.authService.sesionBackendLista$, 'listar_clientes_backend')
    );
  }

  /** Obtiene los datos de un cliente por su ID desde Rust. */
  getCliente(id: string): Observable<Cliente> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<Cliente>(this.authService.sesionBackendLista$, 'obtener_cliente_backend', {
        id,
      })
    );
  }

  /** Registra un nuevo cliente validando reglas en Rust. */
  crearCliente(cliente: Cliente): Observable<{ id?: string; message: string; cliente: Cliente }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<Cliente>(this.authService.sesionBackendLista$, 'crear_cliente_backend', {
        input: cliente,
      }).then((creado) => ({
        id: creado.id,
        message: 'Cliente creado exitosamente',
        cliente: creado,
      }))
    );
  }

  /** Actualiza parcialmente los datos de un cliente desde Rust. */
  actualizarCliente(id: string, cliente: Partial<Cliente>): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'actualizar_cliente_backend', {
        id,
        patch: cliente,
      }).then(() => ({ message: 'Cliente actualizado exitosamente' }))
    );
  }

  /** Elimina un cliente por ID desde Rust. */
  eliminarCliente(id: string): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'eliminar_cliente_backend', {
        id,
      }).then(() => ({ message: 'Cliente eliminado exitosamente' }))
    );
  }

  /** Agrega un abono de mantenimiento recurrente con ID CSPRNG desde Rust. */
  agregarServicioSoporte(
    clienteId: string,
    servicio: Omit<ServicioMantenimiento, 'id' | 'createdAt'>
  ): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'agregar_servicio_soporte_backend',
        { clienteId, servicio }
      )
    );
  }

  /** Actualiza un servicio de mantenimiento recurrente desde Rust. */
  actualizarServicioSoporte(
    clienteId: string,
    servicioId: string,
    updates: Partial<ServicioMantenimiento>
  ): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'mutar_servicio_soporte_backend',
        { clienteId, servicioId, updates, eliminar: false }
      )
    );
  }

  /** Elimina un servicio de mantenimiento recurrente desde Rust. */
  eliminarServicioSoporte(clienteId: string, servicioId: string): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'mutar_servicio_soporte_backend',
        { clienteId, servicioId, updates: null, eliminar: true }
      )
    );
  }
}
