import { Component, computed, effect, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import {
  RouterOutlet,
  RouterLink,
  RouterLinkActive,
  Router,
} from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { AuthService } from '../../service/auth.service';
import { UpdaterService } from '../../service/updater.service';
import { NotificationService } from '../../service/notification.service';
import { StatusBarService } from '../../service/status-bar.service';
import { ThemeService } from '../../service/theme.service';
import { LegalesService } from '../../service/legales.service';
import { DepartamentoCodigo } from '../../core/rbac/organizacion.model';
import {
  construirMenuOrganizacional,
  NodoDepartamentoMenu,
} from '../../core/rbac/navegacion-areas.model';
import { AgendaNotificationsPanelComponent } from './agenda-notifications-panel/agenda-notifications-panel.component';
import { SystemSettingsDialogComponent } from './system-settings-dialog/system-settings-dialog.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatToolbarModule,
    MatTooltipModule,
    AgendaNotificationsPanelComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  authService = inject(AuthService);
  themeService = inject(ThemeService);
  legalesService = inject(LegalesService);
  router = inject(Router);
  dialog = inject(MatDialog);
  updaterService = inject(UpdaterService);
  notificationService = inject(NotificationService);
  statusBar = inject(StatusBarService);

  ahora = signal<Date>(new Date());
  panelAgendaAbierto = signal<boolean>(false);
  /** Departamento actualmente desplegado en el sidebar cuando el rol tiene vista múltiple. */
  deptoExpandido = signal<DepartamentoCodigo | null>(null);
  private relojTimer?: ReturnType<typeof setInterval>;

  /** Árbol Departamento -> Área filtrado estrictamente según RBAC del usuario. */
  readonly menuDepartamentos = computed<readonly NodoDepartamentoMenu[]>(() =>
    construirMenuOrganizacional(this.authService.currentUser())
  );

  constructor() {
    // Mantiene desplegado automáticamente el departamento en el que está parado el usuario
    effect(() => {
      const activo = this.themeService.departamentoActivo();
      this.deptoExpandido.set(activo);
    });
  }

  ngOnInit() {
    // Comprobar si hay una nueva versión disponible en GitHub Releases
    this.updaterService.checkForUpdates(true);

    // Inicializar listeners para notificaciones nativas y centro interno in-app
    this.notificationService.init();

    // Reloj en vivo para el extremo de la barra de estado
    this.relojTimer = setInterval(() => {
      this.ahora.set(new Date());
    }, 15000);
  }

  ngOnDestroy() {
    if (this.relojTimer) {
      clearInterval(this.relojTimer);
    }
  }

  togglePanelAgenda() {
    this.panelAgendaAbierto.update((v) => !v);
  }

  toggleDepartamento(id: DepartamentoCodigo) {
    this.deptoExpandido.update((actual) => (actual === id ? null : id));
  }

  esDeptoExpandido(depto: NodoDepartamentoMenu): boolean {
    if (!this.authService.esTransversal()) return true;
    return this.deptoExpandido() === depto.id;
  }

  abrirConfiguracionSistema() {
    this.panelAgendaAbierto.set(false);
    this.dialog.open(SystemSettingsDialogComponent, {
      width: '460px',
      maxWidth: '94vw',
      panelClass: 'custom-dark-dialog',
      backdropClass: 'dark-blur-backdrop',
    });
  }
}
