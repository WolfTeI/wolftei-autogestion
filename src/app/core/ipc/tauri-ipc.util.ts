import { NgZone } from '@angular/core';
import { BehaviorSubject, Observable, Subscription, of } from 'rxjs';
import { filter, shareReplay } from 'rxjs/operators';

/** Indica si la aplicación se está ejecutando dentro del contenedor nativo Tauri v2. */
export function esEntornoTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Espera hasta que el backend Rust haya recibido y validado la sesión Firebase activa. */
export async function esperarBackendListo(sesionLista$: BehaviorSubject<boolean>): Promise<void> {
  if (sesionLista$.value) return;
  await new Promise<void>((resolve) => {
    const sub = sesionLista$.pipe(filter((ok) => ok)).subscribe(() => {
      sub.unsubscribe();
      resolve();
    });
  });
}

/**
 * Invoca un comando Tauri asegurando previamente que la sesión del backend Rust esté hidratada.
 */
export async function invocarBackend<T>(
  sesionLista$: BehaviorSubject<boolean>,
  comando: string,
  args?: Record<string, unknown>
): Promise<T> {
  await esperarBackendListo(sesionLista$);
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(comando, args);
}

/**
 * Construye un `Observable` reactivo que recarga datos desde un comando Rust
 * al sincronizar sesión, ante cada evento IPC del backend y con refresco opcional.
 */
export function crearStreamDesdeBackend<T>(params: {
  sesionLista$: BehaviorSubject<boolean>;
  ngZone: NgZone;
  eventoActualizacion: string;
  comandoLista: string;
  fallbackSinTauri: T;
  pollIntervalMs?: number;
}): Observable<T> {
  if (!esEntornoTauri()) {
    return of(params.fallbackSinTauri);
  }

  return new Observable<T>((observer) => {
    let cerrado = false;
    let unlistenTauri: (() => void) | null = null;
    let subSesion: Subscription | undefined;
    let pollTimer: ReturnType<typeof setInterval> | undefined;

    const recargar = async () => {
      if (cerrado || !params.sesionLista$.value) return;
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const data = await invoke<T>(params.comandoLista);
        if (!cerrado) {
          params.ngZone.run(() => observer.next(data));
        }
      } catch (err) {
        if (!cerrado) {
          console.warn(`Error consultando ${params.comandoLista} en Rust:`, err);
          params.ngZone.run(() => observer.error(err));
        }
      }
    };

    (async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event');
        const unlisten = await listen(params.eventoActualizacion, () => {
          recargar();
        });
        if (cerrado) {
          unlisten();
        } else {
          unlistenTauri = unlisten;
        }
      } catch {
        // Listener opcional fuera de Tauri
      }

      subSesion = params.sesionLista$.subscribe((lista) => {
        if (lista) {
          recargar();
        }
      });

      if (params.pollIntervalMs && params.pollIntervalMs >= 5000) {
        pollTimer = setInterval(() => {
          if (params.sesionLista$.value) {
            recargar();
          }
        }, params.pollIntervalMs);
      }
    })();

    return () => {
      cerrado = true;
      subSesion?.unsubscribe();
      if (pollTimer) clearInterval(pollTimer);
      if (unlistenTauri) unlistenTauri();
    };
  }).pipe(shareReplay({ bufferSize: 1, refCount: true }));
}
