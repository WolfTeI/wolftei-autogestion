import {
  Component,
  EventEmitter,
  inject,
  NgZone,
  OnDestroy,
  OnInit,
  Output,
  signal,
  computed,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';
import {
  NotificationService,
  NotificacionInterna,
} from '../../../service/notification.service';
import { AuthService } from '../../../service/auth.service';
import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { CalendarioService, EventoPropioCalendario } from '../../../service/calendario.service';
import { FeriadoFecha } from '../../../utils/feriados-ar.util';
import {
  construirItemsAgenda,
  formatearFechaLocal,
} from '../../../core/agenda/agenda-modelo.util';
import {
  EventoCalendarioDialogComponent,
  EventoCalendarioDialogData,
} from '../calendario/evento-calendario-dialog/evento-calendario-dialog.component';

export interface ItemAgendaDia {
  id: string;
  titulo: string;
  subtitulo: string;
  color: string;
  icono: string;
  esFeriado?: boolean;
  proyectoId?: string;
  eventoPropio?: EventoPropioCalendario;
}

interface MiniDia {
  fechaStr: string;
  numeroDia: number;
  esMesActual: boolean;
  esHoy: boolean;
  tieneFeriado: boolean;
  tieneEvento: boolean;
}

/**
 * Panel lateral derecho inspirado en el Centro de Notificaciones y Calendario rápido de Windows 11.
 * Se despliega desde el reloj/fecha de la barra de estado global del Dashboard.
 */
@Component({
  selector: 'app-agenda-notifications-panel',
  standalone: true,
  imports: [CommonModule, DatePipe, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './agenda-notifications-panel.component.html',
  styleUrl: './agenda-notifications-panel.component.scss',
})
export class AgendaNotificationsPanelComponent implements OnInit, OnDestroy {
  @Output() cerrarPanel = new EventEmitter<void>();

  notificationService = inject(NotificationService);
  private authService = inject(AuthService);
  private proyectosService = inject(ProyectosService);
  private calendarioService = inject(CalendarioService);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private ngZone = inject(NgZone);

  private subProyectos?: Subscription;
  private subEventos?: Subscription;
  private cacheFeriados = new Map<number, FeriadoFecha[]>();

  calendarioExpandido = signal<boolean>(true);
  mesVisualizado = signal<Date>(new Date());
  fechaSeleccionada = signal<string>(formatearFechaLocal(new Date()));

  proyectos = signal<Proyecto[]>([]);
  eventosPropios = signal<EventoPropioCalendario[]>([]);
  feriadosAnio = signal<FeriadoFecha[]>([]);

  diasCortos = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

  cabeceraHoy = computed<string>(() => {
    const parts = this.fechaSeleccionada().split('-').map(Number);
    const fecha =
      parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
    return new Intl.DateTimeFormat('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(fecha);
  });

  tituloMes = computed<string>(() =>
    new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(
      this.mesVisualizado()
    )
  );

  /** Mapa indexado YYYY-MM-DD -> items agendados unificados (feriados + motor agenda). */
  agendaPorFecha = computed<Map<string, ItemAgendaDia[]>>(() => {
    const mapa = new Map<string, ItemAgendaDia[]>();
    const agregar = (fecha: string, item: ItemAgendaDia) => {
      const actual = mapa.get(fecha) || [];
      actual.push(item);
      mapa.set(fecha, actual);
    };

    for (const fer of this.feriadosAnio()) {
      agregar(fer.fecha, {
        id: `fer_${fer.fecha}_${fer.nombre}`,
        titulo: fer.nombre,
        subtitulo: fer.tipo === 'festividad' ? 'Festividad' : 'Feriado Nacional AR',
        color: fer.tipo === 'festividad' ? '#eab308' : '#f87171',
        icono: fer.tipo === 'festividad' ? 'celebration' : 'event_busy',
        esFeriado: true,
      });
    }

    const itemsAgenda = construirItemsAgenda({
      proyectos: this.proyectos(),
      eventos: this.eventosPropios(),
      usuario: this.authService.currentUser(),
    });

    for (const item of itemsAgenda) {
      agregar(item.fecha, {
        id: item.id,
        titulo: item.tituloPrincipal,
        subtitulo: `${item.tipoEtiqueta} · ${item.subtituloDetalle}`,
        color: item.color,
        icono: item.icono,
        proyectoId: item.proyectoId,
        eventoPropio: item.eventoPropio,
      });
    }

    return mapa;
  });

  /** Items agendados exclusivamente para la fecha seleccionada en el mini-calendario. */
  agendaDiaSeleccionado = computed<ItemAgendaDia[]>(() => {
    return this.agendaPorFecha().get(this.fechaSeleccionada()) || [];
  });

  /** Matriz compacta del mes visualizado (42 casillas / múltiplos de 7). */
  miniMatrizMes = computed<MiniDia[]>(() => {
    const base = this.mesVisualizado();
    const anio = base.getFullYear();
    const mes = base.getMonth();
    const primerDia = new Date(anio, mes, 1);
    const ultimoDia = new Date(anio, mes + 1, 0);

    let inicio = primerDia.getDay() - 1;
    if (inicio === -1) inicio = 6;

    const hoyStr = formatearFechaLocal(new Date());
    const mapa = this.agendaPorFecha();
    const dias: MiniDia[] = [];

    const pushDia = (d: Date, esMesActual: boolean, override?: string) => {
      const fStr = override || formatearFechaLocal(d);
      const items = mapa.get(fStr) || [];
      dias.push({
        fechaStr: fStr,
        numeroDia: d.getDate(),
        esMesActual,
        esHoy: fStr === hoyStr,
        tieneFeriado: items.some((i) => i.esFeriado),
        tieneEvento: items.some((i) => !i.esFeriado),
      });
    };

    for (let i = inicio; i > 0; i--) {
      pushDia(new Date(anio, mes, 1 - i), false);
    }
    for (let d = 1; d <= ultimoDia.getDate(); d++) {
      const fStr = `${anio}-${String(mes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      pushDia(new Date(anio, mes, d), true, fStr);
    }
    const resto = 7 - (dias.length % 7);
    if (resto < 7) {
      for (let i = 1; i <= resto; i++) {
        pushDia(new Date(anio, mes + 1, i), false);
      }
    }
    return dias;
  });

  ngOnInit(): void {
    this.notificationService.marcarTodasLeidas();
    this.cargarFeriados(this.mesVisualizado().getFullYear());

    this.subProyectos = this.proyectosService.listenProyectos().subscribe({
      next: (list) => this.ngZone.run(() => this.proyectos.set(list)),
      error: () => {},
    });

    this.subEventos = this.calendarioService.listenEventosPropios().subscribe({
      next: (evs) => this.ngZone.run(() => this.eventosPropios.set(evs)),
      error: () => {},
    });
  }

  ngOnDestroy(): void {
    this.subProyectos?.unsubscribe();
    this.subEventos?.unsubscribe();
  }

  private async cargarFeriados(anio: number): Promise<void> {
    if (this.cacheFeriados.has(anio)) {
      this.feriadosAnio.set(this.cacheFeriados.get(anio)!);
      return;
    }
    const { feriados } = await this.calendarioService.obtenerFeriadosAnio(anio, false);
    this.cacheFeriados.set(anio, feriados);
    this.feriadosAnio.set(feriados);
  }

  cambiarMes(delta: number): void {
    const actual = this.mesVisualizado();
    const nueva = new Date(actual.getFullYear(), actual.getMonth() + delta, 1);
    this.mesVisualizado.set(nueva);
    this.cargarFeriados(nueva.getFullYear());
  }

  seleccionarDia(fechaStr: string): void {
    this.fechaSeleccionada.set(fechaStr);
  }

  agendarEnDiaSeleccionado(): void {
    this.dialog.open(EventoCalendarioDialogComponent, {
      width: '500px',
      maxWidth: '94vw',
      data: { fechaInicial: this.fechaSeleccionada() } as EventoCalendarioDialogData,
    });
  }

  abrirItemAgenda(item: ItemAgendaDia): void {
    if (item.eventoPropio) {
      this.dialog.open(EventoCalendarioDialogComponent, {
        width: '500px',
        maxWidth: '94vw',
        data: { evento: item.eventoPropio } as EventoCalendarioDialogData,
      });
      return;
    }
    if (item.proyectoId) {
      this.router.navigate(['/dashboard/proyectos', item.proyectoId]);
      this.cerrarPanel.emit();
    }
  }

  abrirCalendarioCompleto(): void {
    this.router.navigate(['/dashboard/calendario']);
    this.cerrarPanel.emit();
  }

  irANotificacion(notif: NotificacionInterna): void {
    if (notif.ruta) {
      this.router.navigateByUrl(notif.ruta);
      this.cerrarPanel.emit();
    }
  }
}
