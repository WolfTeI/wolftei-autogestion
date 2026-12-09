import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, from } from 'rxjs';
import { AuthService } from './auth.service';
import { esEntornoTauri, invocarBackend } from '../core/ipc/tauri-ipc.util';

export interface Settings {
  promoActive: boolean;
  promoEndDate?: string | null;
  discountPercentage?: number;
}

/**
 * Fachada de configuración comercial (`settings/global`) delegada al backend Rust (`commands/tiendas.rs`).
 */
@Injectable({
  providedIn: 'root',
})
export class SettingsService {
  private authService = inject(AuthService);

  private settingsSubject = new BehaviorSubject<Settings>({
    promoActive: false,
    discountPercentage: 15,
  });

  settings$ = this.settingsSubject.asObservable();

  constructor() {
    this.fetchSettings();
  }

  fetchSettings(): void {
    if (!esEntornoTauri()) return;
    invocarBackend<Settings | null>(
      this.authService.sesionBackendLista$,
      'obtener_settings_global_backend'
    )
      .then((res) => {
        if (res) this.settingsSubject.next(res);
      })
      .catch((err) => console.warn('Error cargando settings desde Rust:', err));
  }

  updateSettings(settings: Settings): Observable<{ message: string; data: Settings }> {
    if (!esEntornoTauri()) {
      return from(Promise.reject(new Error('Requiere aplicación de escritorio Tauri.')));
    }
    return from(
      invocarBackend<{ message: string; data: Settings }>(
        this.authService.sesionBackendLista$,
        'actualizar_settings_global_backend',
        { settings }
      ).then((res) => {
        this.settingsSubject.next(res.data || settings);
        return res;
      })
    );
  }

  getDiscountedPrice(originalPrice: number): number {
    const current = this.settingsSubject.value;
    if (!current.promoActive || !current.discountPercentage) return originalPrice;
    const discount = originalPrice * (current.discountPercentage / 100);
    return Math.floor(originalPrice - discount);
  }
}
