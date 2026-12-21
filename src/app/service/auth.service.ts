import { Injectable, inject, signal, computed, DestroyRef } from '@angular/core';
import { BehaviorSubject, Observable, from } from 'rxjs';
import {
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  onIdTokenChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import { FirebaseService } from './firebase.service';
import {
  AreaCodigo,
  DepartamentoCodigo,
  PermisoSistema,
  UsuarioSistema,
} from '../core/rbac/organizacion.model';
import {
  esRolTransversal,
  normalizarUsuarioSistema,
  obtenerPermisosEfectivos,
  puedeVerArea,
  puedeVerDepartamento,
  resolverRutaInicioUsuario,
  tieneAlgunPermiso,
  tienePermiso,
} from '../core/rbac/politica-acceso.util';

export type User = UsuarioSistema;

export interface SesionActivaDto {
  usuario: UsuarioSistema;
  permisos: PermisoSistema[];
  esTransversal: boolean;
}

export interface AuthResponse {
  message: string;
  token?: string;
  user?: User;
  error?: string;
}

/**
 * Servicio de Identidad y Enlace con el Backend Rust.
 * Autentica credenciales con Firebase Auth y delega la validación RBAC, alcance organizacional
 * y persistencia segura al backend en Rust (`sincronizar_sesion_backend`).
 */
@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private firebaseService = inject(FirebaseService);
  private destroyRef = inject(DestroyRef);

  private readonly USER_KEY = 'wolftei_user';
  private readonly TOKEN_KEY = 'wolftei_token';
  private readonly INTERVALO_RENOVACION_MS = 45 * 60 * 1000;
  private readonly UMBRAL_DESPERTAR_MS = 40 * 60 * 1000;

  private ultimaSyncTokenMs = 0;
  private renovacionEnCurso: Promise<void> | null = null;
  private timerRenovacion?: ReturnType<typeof setInterval>;
  private timerReintento?: ReturnType<typeof setTimeout>;

  /** Signal reactivo con el usuario actual */
  public currentUser = signal<User | null>(this.getStoredUser());

  /** Signal reactivo que indica si hay sesión activa */
  public isAuthenticated = signal<boolean>(!!this.getStoredUser());

  /** Permisos emitidos autoritativamente por el backend Rust */
  private permisosBackend = signal<ReadonlySet<PermisoSistema> | null>(null);

  /** Emite cuando el backend Rust ya recibió el token actualizado */
  public readonly sesionBackendLista$ = new BehaviorSubject<boolean>(false);

  /** Permisos efectivos (prioriza matriz verificada en Rust y cae en local antes de sincronizar) */
  public permisosEfectivos = computed(
    () => this.permisosBackend() ?? obtenerPermisosEfectivos(this.currentUser())
  );

  /** Indica si el usuario actual posee alcance transversal (admin / director) */
  public esTransversal = computed(() => esRolTransversal(this.currentUser()));

  private get esEntornoTauri(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  }

  constructor() {
    if (this.firebaseService.auth) {
      // onIdTokenChanged cubre login inicial y rotaciones automáticas del JWT cada hora
      onIdTokenChanged(this.firebaseService.auth, async (fbUser) => {
        if (fbUser) {
          try {
            const token = await fbUser.getIdToken();
            const ficha = await this.sincronizarConBackendOStore(fbUser, token);
            if (!ficha || !ficha.activo) {
              await this.logout();
              return;
            }
            this.setSession(ficha, token);
            this.ultimaSyncTokenMs = Date.now();
            this.sesionBackendLista$.next(true);
          } catch (err) {
            console.warn('Error sincronizando sesión con backend:', err);
            this.programarReintentoRenovacion();
          }
        } else {
          this.sesionBackendLista$.next(false);
          this.ultimaSyncTokenMs = 0;
          if (!this.getStoredUser()) {
            this.clearSession();
          }
        }
      });

      this.iniciarRenovacionAutomatica();
    }
  }

  /**
   * Mantiene vigente el JWT de Firebase en el backend Rust para sesiones continuas
   * (ej. inicio automático con Windows y minimizado en bandeja), renovando cada 45 min
   * y al volver de suspensión o recuperar conectividad.
   */
  private iniciarRenovacionAutomatica(): void {
    this.timerRenovacion = setInterval(() => {
      void this.renovarCredencialesBackend(true);
    }, this.INTERVALO_RENOVACION_MS);

    const alDespertar = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - this.ultimaSyncTokenMs >= this.UMBRAL_DESPERTAR_MS) {
        void this.renovarCredencialesBackend(true);
      }
    };

    const alVolverRed = () => {
      if (Date.now() - this.ultimaSyncTokenMs >= this.UMBRAL_DESPERTAR_MS) {
        void this.renovarCredencialesBackend(true);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', alDespertar);
      window.addEventListener('online', alVolverRed);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', alDespertar);
    }

    this.destroyRef.onDestroy(() => {
      if (this.timerRenovacion) clearInterval(this.timerRenovacion);
      if (this.timerReintento) clearTimeout(this.timerReintento);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', alDespertar);
        window.removeEventListener('online', alVolverRed);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', alDespertar);
      }
    });
  }

  private programarReintentoRenovacion(): void {
    if (this.timerReintento || !this.firebaseService.auth?.currentUser) return;
    this.timerReintento = setTimeout(() => {
      this.timerReintento = undefined;
      void this.renovarCredencialesBackend(true);
    }, 30_000);
  }

  /** Fuerza la rotación silenciosa del ID Token con el refreshToken persistido de Firebase. */
  async renovarCredencialesBackend(forzarRefresh = false): Promise<void> {
    const fbUser = this.firebaseService.auth?.currentUser;
    if (!fbUser) return;
    if (this.renovacionEnCurso) return this.renovacionEnCurso;

    this.renovacionEnCurso = (async () => {
      try {
        const token = await fbUser.getIdToken(forzarRefresh);
        const ficha = await this.sincronizarConBackendOStore(fbUser, token);
        if (!ficha || !ficha.activo) {
          await this.logout();
          return;
        }
        this.setSession(ficha, token);
        this.ultimaSyncTokenMs = Date.now();
        if (!this.sesionBackendLista$.value) {
          this.sesionBackendLista$.next(true);
        }
      } catch (err) {
        console.warn('No se pudo renovar el token automáticamente; se reintentará:', err);
        this.programarReintentoRenovacion();
      } finally {
        this.renovacionEnCurso = null;
      }
    })();

    return this.renovacionEnCurso;
  }

  private async sincronizarConBackendOStore(
    fbUser: FirebaseUser,
    token: string,
    rawUsernameFallback?: string
  ): Promise<UsuarioSistema | null> {
    const projectId = this.firebaseService.app?.options?.projectId;
    const apiKey = this.firebaseService.app?.options?.apiKey;

    if (!this.esEntornoTauri || !projectId) {
      throw {
        code: 'auth/user-not-authorized',
        message: 'La aplicación requiere ejecutarse dentro del contenedor de escritorio Tauri (backend Rust).',
      };
    }

    const { invoke } = await import('@tauri-apps/api/core');
    const dto = await invoke<SesionActivaDto>('sincronizar_sesion_backend', {
      projectId,
      apiKey: apiKey || null,
      idToken: token,
      uid: fbUser.uid,
      email: fbUser.email || null,
      username: rawUsernameFallback || fbUser.displayName || null,
    });
    this.permisosBackend.set(new Set(dto.permisos));
    return dto.usuario;
  }

  /**
   * Inicia sesión directamente en Firebase Authentication y valida pertenencia a la colección 'usuarios'.
   * Admite tanto email como nombre de usuario (wolftei -> info@wolftei.com.ar).
   */
  login(credentials: {
    username: string;
    password: string;
  }): Observable<AuthResponse> {
    return from(this.executeFirebaseLogin(credentials));
  }

  private async executeFirebaseLogin(credentials: {
    username: string;
    password: string;
  }): Promise<AuthResponse> {
    const rawUsername = credentials.username.trim();
    // Resolver email: si ya tiene '@' usarlo; si es 'wolftei' o similar mapear al dominio oficial
    let email = rawUsername;
    if (!rawUsername.includes('@')) {
      if (rawUsername.toLowerCase() === 'wolftei') {
        email = 'info@wolftei.com.ar';
      } else {
        email = `${rawUsername}@wolftei.com.ar`;
      }
    }
    const password = credentials.password;

    try {
      // 1. Validar credenciales criptográficas en Firebase Auth
      const userCredential = await signInWithEmailAndPassword(
        this.firebaseService.auth,
        email,
        password
      );

      const fbUser = userCredential.user;

      const token = await fbUser.getIdToken();

      // 2. Control de Acceso en Backend Rust (RBAC / Whitelist): valida identidad y devuelve permisos autorizados
      const user = await this.sincronizarConBackendOStore(fbUser, token, rawUsername);

      if (!user) {
        await signOut(this.firebaseService.auth);
        throw {
          code: 'auth/user-not-authorized',
          message: 'Acceso denegado: el usuario no se encuentra dado de alta en la colección de usuarios autorizados.',
        };
      }

      if (!user.activo) {
        await signOut(this.firebaseService.auth);
        throw {
          code: 'auth/user-not-authorized',
          message: 'Acceso denegado: tu cuenta se encuentra deshabilitada por administración.',
        };
      }

      this.setSession(user, token);
      this.ultimaSyncTokenMs = Date.now();
      this.sesionBackendLista$.next(true);

      return {
        message: 'Login exitoso',
        token,
        user,
      };
    } catch (error: any) {
      console.warn('Error en autenticación Firebase:', error);
      let errorMsg = 'Error al iniciar sesión.';
      if (error.code === 'auth/configuration-not-found') {
        errorMsg = 'El método de autenticación Correo/Contraseña no está habilitado en Firebase Console.';
      } else if (error.code === 'auth/invalid-credential' || error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password') {
        errorMsg = 'Usuario o contraseña incorrectos.';
      } else if (error.code === 'auth/network-request-failed') {
        errorMsg = 'Error de conexión con los servidores de Firebase.';
      } else if (error.code === 'auth/user-not-authorized' || error.message) {
        errorMsg = error.message;
      }

      throw {
        status: error.code === 'auth/user-not-authorized' ? 403 : 401,
        error: { error: errorMsg },
      };
    }
  }

  /**
   * Actualiza la contraseña del usuario en Firebase Auth.
   */
  changePassword(data: {
    oldPassword: string;
    newPassword: string;
  }): Observable<any> {
    return from(this.executeChangePassword(data));
  }

  private async executeChangePassword(data: {
    oldPassword: string;
    newPassword: string;
  }): Promise<any> {
    const currentUser = this.firebaseService.auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw { error: { error: 'No hay usuario autenticado en Firebase' } };
    }

    try {
      // Re-autenticar al usuario antes de actualizar la contraseña (requerimiento de Firebase)
      const credential = EmailAuthProvider.credential(currentUser.email, data.oldPassword);
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, data.newPassword);

      return { message: 'Contraseña actualizada correctamente en Firebase' };
    } catch (error: any) {
      console.error('Error al cambiar contraseña:', error);
      throw {
        error: {
          error: error.message || 'Error al actualizar contraseña en Firebase',
        },
      };
    }
  }

  /**
   * Cierra la sesión en el backend Rust, Firebase y almacenamiento local.
   */
  async logout(): Promise<void> {
    try {
      if (this.esEntornoTauri) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('cerrar_sesion_backend').catch(() => {});
      }
      await signOut(this.firebaseService.auth);
    } catch (e) {
      console.warn('Error cerrando sesión en Firebase:', e);
    } finally {
      if (this.timerReintento) {
        clearTimeout(this.timerReintento);
        this.timerReintento = undefined;
      }
      this.ultimaSyncTokenMs = 0;
      this.permisosBackend.set(null);
      this.sesionBackendLista$.next(false);
      this.clearSession();
    }
  }

  /**
   * Obtiene las cabeceras con el token actual si se requiere para APIs REST externas.
   */
  getAuthHeaders(): { [header: string]: string } {
    const token = localStorage.getItem(this.TOKEN_KEY);
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  getUser(): User | null {
    return this.currentUser();
  }

  isLoggedIn(): boolean {
    return this.isAuthenticated();
  }

  /** Evalúa si el usuario actual cuenta con un permiso específico del sistema. */
  tienePermiso(permiso: PermisoSistema): boolean {
    const backendSet = this.permisosBackend();
    if (backendSet) {
      return !!this.currentUser()?.activo && backendSet.has(permiso);
    }
    return tienePermiso(this.currentUser(), permiso);
  }

  /** Evalúa si el usuario actual posee al menos uno de los permisos indicados. */
  tieneAlgunPermiso(permisos: readonly PermisoSistema[]): boolean {
    if (permisos.length === 0) return !!this.currentUser()?.activo;
    const backendSet = this.permisosBackend();
    if (backendSet) {
      return !!this.currentUser()?.activo && permisos.some((p) => backendSet.has(p));
    }
    return tieneAlgunPermiso(this.currentUser(), permisos);
  }

  /** Evalúa si el usuario puede operar sobre un departamento completo. */
  puedeVerDepartamento(departamentoId: DepartamentoCodigo): boolean {
    return puedeVerDepartamento(this.currentUser(), departamentoId);
  }

  /** Evalúa si el usuario puede ver y operar un área específica. */
  puedeVerArea(departamentoId: DepartamentoCodigo, areaId: AreaCodigo): boolean {
    return puedeVerArea(this.currentUser(), departamentoId, areaId);
  }

  /** Ruta inicial dedicada según jerarquía (transversal vs departamento/área). */
  rutaInicioUsuario(): string {
    return resolverRutaInicioUsuario(this.currentUser());
  }

  private setSession(user: User, token: string): void {
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    localStorage.setItem(this.TOKEN_KEY, token);
    this.currentUser.set(user);
    this.isAuthenticated.set(true);
  }

  private clearSession(): void {
    localStorage.removeItem(this.USER_KEY);
    localStorage.removeItem(this.TOKEN_KEY);
    this.currentUser.set(null);
    this.isAuthenticated.set(false);
  }

  private getStoredUser(): User | null {
    const userStr = localStorage.getItem(this.USER_KEY);
    if (!userStr) return null;
    try {
      const parsed = JSON.parse(userStr) as Record<string, unknown>;
      return normalizarUsuarioSistema(parsed);
    } catch {
      return null;
    }
  }
}
