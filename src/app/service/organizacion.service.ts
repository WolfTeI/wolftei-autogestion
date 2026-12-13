import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from } from 'rxjs';
import { AuthService } from './auth.service';
import {
  RolUsuario,
  UsuarioSistema,
} from '../core/rbac/organizacion.model';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export interface DepartamentoOrganizacion {
  id: string;
  codigo?: string;
  nombre: string;
  activo: boolean;
}

export interface AreaOrganizacion {
  id: string;
  departamentoId: string;
  nombre: string;
  activa: boolean;
}

export interface EstructuraOrganizacionDto {
  departamentos: DepartamentoOrganizacion[];
  areas: AreaOrganizacion[];
  usuarios: UsuarioSistema[];
}

export interface CrearUsuarioOrgInput {
  email: string;
  username: string;
  password: string;
  nombreCompleto?: string;
  role: RolUsuario;
  departamentoId?: string | null;
  areaId?: string | null;
}

export interface ActualizarUsuarioOrgInput {
  uid: string;
  role?: RolUsuario;
  departamentoId?: string | null;
  areaId?: string | null;
  activo?: boolean;
  nombreCompleto?: string;
}

/**
 * Servicio UI que delega la administración del organigrama (Departamentos, Áreas)
 * y el alta/edición de cuentas de usuario íntegramente al backend Rust.
 */
@Injectable({
  providedIn: 'root',
})
export class OrganizacionService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  private readonly estructura$ = crearStreamDesdeBackend<EstructuraOrganizacionDto>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'organizacion://actualizada',
    comandoLista: 'listar_estructura_organizacion',
    fallbackSinTauri: { departamentos: [], areas: [], usuarios: [] },
  });

  listenEstructura(): Observable<EstructuraOrganizacionDto> {
    return this.estructura$;
  }

  guardarDepartamento(id: string, nombre: string, activo = true): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'guardar_departamento_backend', {
        id,
        nombre,
        activo,
      })
    );
  }

  guardarArea(
    id: string,
    departamentoId: string,
    nombre: string,
    activa = true
  ): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(this.authService.sesionBackendLista$, 'guardar_area_backend', {
        id,
        departamentoId,
        nombre,
        activa,
      })
    );
  }

  crearUsuario(input: CrearUsuarioOrgInput): Observable<UsuarioSistema> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<UsuarioSistema>(
        this.authService.sesionBackendLista$,
        'crear_usuario_organizacion_backend',
        { input }
      )
    );
  }

  actualizarUsuario(patch: ActualizarUsuarioOrgInput): Observable<void> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<void>(
        this.authService.sesionBackendLista$,
        'actualizar_usuario_organizacion_backend',
        { patch }
      )
    );
  }
}
