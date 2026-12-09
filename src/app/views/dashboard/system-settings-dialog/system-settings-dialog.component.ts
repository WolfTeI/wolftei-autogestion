import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatDividerModule } from '@angular/material/divider';

import { AutostartService } from '../../../service/autostart.service';
import { UpdaterService } from '../../../service/updater.service';
import { AuthService } from '../../../service/auth.service';
import { ChangePasswordDialogComponent } from '../change-password-dialog/change-password-dialog.component';

/**
 * Modal centralizado de Configuración del Sistema y Cuenta.
 * Reúne Autostart con Windows, Actualizaciones, Cambio de Clave y Cierre de Sesión
 * fuera del sidebar para evitar toques accidentales.
 */
@Component({
  selector: 'app-system-settings-dialog',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    MatDividerModule,
  ],
  template: `
    <div class="sys-settings-dialog">
      <header class="sys-head">
        <div class="head-left">
          <div class="gear-badge">
            <mat-icon>settings</mat-icon>
          </div>
          <div>
            <h2>Sistema y Cuenta</h2>
            <p>Preferencias de escritorio WolfTeI y seguridad de sesión</p>
          </div>
        </div>
        <button mat-icon-button type="button" (click)="cerrar()">
          <mat-icon>close</mat-icon>
        </button>
      </header>

      <div class="sys-body">
        <div class="sys-row">
          <div class="row-info">
            <mat-icon>power_settings_new</mat-icon>
            <div>
              <strong>Iniciar automáticamente con Windows</strong>
              <small>Abre WolfTeI Autogestión al iniciar tu sesión del sistema</small>
            </div>
          </div>
          <mat-slide-toggle
            [checked]="autostartService.autostartEnabled()"
            (change)="toggleAutostart()"
          ></mat-slide-toggle>
        </div>

        <button type="button" class="sys-action-btn" (click)="buscarActualizaciones()">
          <mat-icon>system_update</mat-icon>
          <div>
            <strong>Buscar Actualizaciones</strong>
            <small>Comprobar nuevas versiones oficiales en GitHub Releases</small>
          </div>
          <mat-icon class="arrow">chevron_right</mat-icon>
        </button>

        <button type="button" class="sys-action-btn" (click)="cambiarClave()">
          <mat-icon>lock_reset</mat-icon>
          <div>
            <strong>Cambiar Contraseña</strong>
            <small>Actualizar tu clave de acceso en Firebase Authentication</small>
          </div>
          <mat-icon class="arrow">chevron_right</mat-icon>
        </button>

        <mat-divider></mat-divider>

        <button type="button" class="sys-action-btn danger" (click)="cerrarSesion()">
          <mat-icon>logout</mat-icon>
          <div>
            <strong>Cerrar Sesión</strong>
            <small>Finalizar sesión activa en esta terminal</small>
          </div>
          <mat-icon class="arrow">chevron_right</mat-icon>
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .sys-settings-dialog {
        background: #141b2d;
        color: #f8fafc;
        border: 1px solid var(--dept-border, rgba(148, 163, 184, 0.35));
        border-radius: 16px;
        overflow: hidden;
      }
      .sys-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 16px 20px;
        background: #1b243b;
        border-bottom: 1px solid rgba(255, 255, 255, 0.12);
      }
      .head-left {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .gear-badge {
        width: 40px;
        height: 40px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(99, 102, 241, 0.16);
        color: #818cf8;
      }
      h2 {
        margin: 0;
        font-size: 1.05rem;
      }
      p {
        margin: 2px 0 0;
        font-size: 0.78rem;
        color: #94a3b8;
      }
      .sys-body {
        padding: 16px 20px 20px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .sys-row,
      .sys-action-btn {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: #f1f5f9;
        text-align: left;
      }
      .sys-action-btn {
        cursor: pointer;
        justify-content: flex-start;
        transition: background 0.18s ease, border-color 0.18s ease;

        &:hover {
          background: rgba(255, 255, 255, 0.07);
          border-color: rgba(255, 255, 255, 0.18);
        }

        > div {
          flex: 1 1 auto;
        }

        .arrow {
          color: #64748b;
        }

        &.danger {
          border-color: rgba(244, 63, 94, 0.3);
          background: rgba(244, 63, 94, 0.06);

          mat-icon:first-child {
            color: #fb7185;
          }

          &:hover {
            background: rgba(244, 63, 94, 0.14);
          }
        }
      }
      .row-info {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      strong {
        display: block;
        font-size: 0.88rem;
      }
      small {
        display: block;
        font-size: 0.75rem;
        color: #94a3b8;
      }
    `,
  ],
})
export class SystemSettingsDialogComponent {
  public autostartService = inject(AutostartService);
  private updaterService = inject(UpdaterService);
  private authService = inject(AuthService);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  private dialogRef = inject(MatDialogRef<SystemSettingsDialogComponent>);

  toggleAutostart(): void {
    this.autostartService.setAutostart(!this.autostartService.autostartEnabled());
  }

  buscarActualizaciones(): void {
    this.dialogRef.close();
    this.updaterService.checkForUpdates(false);
  }

  cambiarClave(): void {
    this.dialogRef.close();
    this.dialog.open(ChangePasswordDialogComponent, {
      width: '400px',
      panelClass: 'custom-dark-dialog',
    });
  }

  cerrarSesion(): void {
    this.dialogRef.close();
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}
