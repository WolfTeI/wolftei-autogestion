import { Injectable, inject, NgZone } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { AuthService } from './auth.service';
import {
  crearStreamDesdeBackend,
  esEntornoTauri,
  invocarBackend,
} from '../core/ipc/tauri-ipc.util';

export interface Mail {
  id?: string;
  email: string;
  subject: string;
  name: string;
  message: string;
  source?: string;
  createdAt?: string;
}

/**
 * Fachada de Mensajería Web delegada al backend nativo en Rust (`commands/contacto.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class ContactoService {
  private authService = inject(AuthService);
  private ngZone = inject(NgZone);

  sendMail(message: Mail): Observable<{ id: string; message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ id: string; message: string }>(
        this.authService.sesionBackendLista$,
        'enviar_mensaje_backend',
        { message }
      )
    );
  }

  private readonly messages$ = crearStreamDesdeBackend<Mail[]>({
    sesionLista$: this.authService.sesionBackendLista$,
    ngZone: this.ngZone,
    eventoActualizacion: 'contacto://actualizado',
    comandoLista: 'listar_mensajes_backend',
    fallbackSinTauri: [],
    pollIntervalMs: 30000,
  });

  listenMessages(): Observable<Mail[]> {
    return this.messages$;
  }

  getMessages(): Observable<Mail[]> {
    if (!esEntornoTauri()) return of([]);
    return from(
      invocarBackend<Mail[]>(this.authService.sesionBackendLista$, 'listar_mensajes_backend')
    );
  }

  deleteMessage(id: string): Observable<{ message: string }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ message: string }>(
        this.authService.sesionBackendLista$,
        'eliminar_mensaje_backend',
        { id }
      )
    );
  }
}
