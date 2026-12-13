import { Component, DestroyRef, effect, inject, NgZone, OnInit, signal, computed } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { AuthService } from '../../../service/auth.service';
import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { NotificationService } from '../../../service/notification.service';
import { WhatsAppService } from '../../../service/whatsapp.service';
import { CalendarioService, EventoPropioCalendario } from '../../../service/calendario.service';
import { StatusBarService } from '../../../service/status-bar.service';
import { FeriadoFecha } from '../../../utils/feriados-ar.util';
import { generarArchivoICS, HitoCalendario } from '../../../utils/ical-generator';
import {
  calcularDiasDesdeFecha,
  construirItemsAgenda,
  filtrarItemsAgendaPorTab,
  FiltroAgendaTab,
  formatearFechaLocal,
  ItemAgendaUnificado,
} from '../../../core/agenda/agenda-modelo.util';
import {
  EventoCalendarioDialogComponent,
  EventoCalendarioDialogData,
} from './evento-calendario-dialog/evento-calendario-dialog.component';

export type EventoCalendario = ItemAgendaUnificado;

export interface DiaCalendario {
  fecha: Date;
  numeroDia: number;
  esMesActual: boolean;
  esHoy: boolean;
  fechaStr: string; // YYYY-MM-DD
  feriadosDia: FeriadoFecha[];
  esFeriadoNacional: boolean;
  eventos: EventoCalendario[];
}

/**
 * Calendario de WolfTeI: combina agenda personal privada del usuario,
 * citas/entregas originadas dentro de Proyectos, recordatorios globales (por rol)
 * y feriados oficiales de Argentina.
 */
@Component({
  selector: 'app-calendario',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    RouterModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    MatDividerModule,
    MatDialogModule,
  ],
  templateUrl: './calendario.component.html',
  styleUrl: './calendario.component.scss',
})
export class CalendarioComponent implements OnInit {
  private authService = inject(AuthService);
  private proyectosService = inject(ProyectosService);
  private calendarioService = inject(CalendarioService);
  private notificationService = inject(NotificationService);
  private whatsAppService = inject(WhatsAppService);
  private snackBar = inject(MatSnackBar);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private ngZone = inject(NgZone);
  private statusBar = inject(StatusBarService);
  private destroyRef = inject(DestroyRef);

  constructor() {
    effect(() => {
      const anio = this.fechaVisualizada().getFullYear();
      const prox = this.proximosHitos().length;
      const fers = this.feriadosActivos().length;
      const proximoFer = this.proximosFeriados()[0];
      const proxFerTexto = proximoFer
        ? `${proximoFer.nombre} (${proximoFer.fecha.slice(8, 10)}/${proximoFer.fecha.slice(5, 7)})`
        : 'Sin próximos en 90 días';

      this.statusBar.setContexto([
        { id: 'cal-anio', label: `Año ${anio}`, value: `${fers} feriados/fest.`, icon: 'calendar_today', tone: 'neutral' },
        { id: 'cal-feriado', label: 'Próximo feriado', value: proxFerTexto, icon: 'event_busy', tone: 'info', tooltip: proximoFer?.nombre },
        { id: 'cal-prox', label: 'Próximos', value: `${prox} eventos/hitos`, icon: 'event_note', tone: prox > 0 ? 'ok' : 'neutral' },
      ]);
    });
  }

  private cacheFeriadosAnio = new Map<number, FeriadoFecha[]>();

  cargando = signal<boolean>(true);
  proyectos = signal<Proyecto[]>([]);
  eventosPropios = signal<EventoPropioCalendario[]>([]);
  feriadosActivos = signal<FeriadoFecha[]>([]);
  filtroTab = signal<FiltroAgendaTab>('todos');

  readonly filtrosDisponibles: ReadonlyArray<{ id: FiltroAgendaTab; label: string }> = [
    { id: 'todos', label: 'Todos' },
    { id: 'proyecto', label: 'Proyectos y Clientes' },
    { id: 'personal', label: 'Mi Agenda Personal' },
    { id: 'global', label: 'Globales' },
  ];

  // Fecha del mes actualmente visible
  fechaVisualizada = signal<Date>(new Date());

  tituloMes = computed<string>(() => {
    const raw = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(
      this.fechaVisualizada()
    );
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  });

  diasSemana = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

  /** Todos los hitos y eventos filtrados estrictamente según visibilidad y privacidad del usuario. */
  todosLosHitos = computed<EventoCalendario[]>(() =>
    construirItemsAgenda({
      proyectos: this.proyectos(),
      eventos: this.eventosPropios(),
      usuario: this.authService.currentUser(),
    })
  );

  /** Ítems filtrados por pestaña activa en la grilla y panel lateral. */
  itemsFiltrados = computed<EventoCalendario[]>(() =>
    filtrarItemsAgendaPorTab(this.todosLosHitos(), this.filtroTab())
  );

  proximosHitos = computed<EventoCalendario[]>(() =>
    this.itemsFiltrados().filter((h) => h.diasRestantes >= -2).slice(0, 10)
  );

  proximosFeriados = computed<Array<FeriadoFecha & { diasRestantes: number }>>(() => {
    return this.feriadosActivos()
      .map((fer) => ({ ...fer, diasRestantes: calcularDiasDesdeFecha(fer.fecha) }))
      .filter((fer) => fer.diasRestantes >= 0 && fer.diasRestantes <= 90)
      .slice(0, 5);
  });

  matrizMes = computed<DiaCalendario[]>(() => {
    const base = this.fechaVisualizada();
    const anio = base.getFullYear();
    const mes = base.getMonth();

    const primerDiaMes = new Date(anio, mes, 1);
    const ultimoDiaMes = new Date(anio, mes + 1, 0);

    let diaInicioSemana = primerDiaMes.getDay() - 1;
    if (diaInicioSemana === -1) diaInicioSemana = 6;

    const hoyStr = formatearFechaLocal(new Date());
    const hitosPorFecha = new Map<string, EventoCalendario[]>();
    for (const h of this.itemsFiltrados()) {
      let lista = hitosPorFecha.get(h.fecha);
      if (!lista) {
        lista = [];
        hitosPorFecha.set(h.fecha, lista);
      }
      lista.push(h);
    }

    const feriadosPorFecha = new Map<string, FeriadoFecha[]>();
    for (const f of this.feriadosActivos()) {
      let lista = feriadosPorFecha.get(f.fecha);
      if (!lista) {
        lista = [];
        feriadosPorFecha.set(f.fecha, lista);
      }
      lista.push(f);
    }

    const dias: DiaCalendario[] = [];

    const armarDia = (fecha: Date, esMesActual: boolean, fStrOverride?: string): DiaCalendario => {
      const fStr = fStrOverride || formatearFechaLocal(fecha);
      const feriadosDia = feriadosPorFecha.get(fStr) ?? [];
      const esFeriadoNacional = feriadosDia.some((f) => f.tipo === 'feriado' || f.tipo === 'puente');
      return {
        fecha,
        numeroDia: fecha.getDate(),
        esMesActual,
        esHoy: fStr === hoyStr,
        fechaStr: fStr,
        feriadosDia,
        esFeriadoNacional,
        eventos: hitosPorFecha.get(fStr) ?? [],
      };
    };

    for (let i = diaInicioSemana; i > 0; i--) {
      dias.push(armarDia(new Date(anio, mes, 1 - i), false));
    }

    for (let d = 1; d <= ultimoDiaMes.getDate(); d++) {
      const fStr = `${anio}-${String(mes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      dias.push(armarDia(new Date(anio, mes, d), true, fStr));
    }

    const restante = 7 - (dias.length % 7);
    if (restante < 7) {
      for (let i = 1; i <= restante; i++) {
        dias.push(armarDia(new Date(anio, mes + 1, i), false));
      }
    }

    return dias;
  });

  ngOnInit(): void {
    this.cargarDatos();
    this.cargarFeriadosAnio(this.fechaVisualizada().getFullYear());
  }

  cargarDatos(): void {
    this.cargando.set(true);

    this.proyectosService
      .listenProyectos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.ngZone.run(() => {
            this.proyectos.set(list);
            this.cargando.set(false);
          });
        },
        error: (e) => {
          console.error(e);
          this.ngZone.run(() => this.cargando.set(false));
        },
      });

    this.calendarioService
      .listenEventosPropios()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (evs) => {
          this.ngZone.run(() => this.eventosPropios.set(evs));
        },
        error: (e) => console.warn('Sin eventos propios aún o sin permisos:', e),
      });
  }

  async cargarFeriadosAnio(anio: number): Promise<void> {
    if (this.cacheFeriadosAnio.has(anio)) {
      this.feriadosActivos.set(this.cacheFeriadosAnio.get(anio)!);
      return;
    }

    const { feriados } = await this.calendarioService.obtenerFeriadosAnio(anio);
    this.cacheFeriadosAnio.set(anio, feriados);
    this.feriadosActivos.set(feriados);
  }

  cambiarMes(delta: number): void {
    const actual = this.fechaVisualizada();
    const nueva = new Date(actual.getFullYear(), actual.getMonth() + delta, 1);
    this.fechaVisualizada.set(nueva);
    this.cargarFeriadosAnio(nueva.getFullYear());
  }

  irAHoy(): void {
    const hoy = new Date();
    this.fechaVisualizada.set(hoy);
    this.cargarFeriadosAnio(hoy.getFullYear());
  }

  abrirNuevoEvento(fechaStr?: string): void {
    this.dialog.open(EventoCalendarioDialogComponent, {
      width: '500px',
      maxWidth: '94vw',
      data: { fechaInicial: fechaStr || formatearFechaLocal(new Date()) } as EventoCalendarioDialogData,
    });
  }

  abrirEventoOProyecto(ev: EventoCalendario, event?: MouseEvent): void {
    event?.stopPropagation();
    if (ev.esEventoPropio && ev.eventoPropio) {
      this.dialog.open(EventoCalendarioDialogComponent, {
        width: '500px',
        maxWidth: '94vw',
        data: { evento: ev.eventoPropio } as EventoCalendarioDialogData,
      });
      return;
    }
    if (ev.proyectoId) {
      this.router.navigate(['/dashboard/proyectos', ev.proyectoId]);
    }
  }

  abrirProyecto(proyectoId?: string): void {
    if (!proyectoId) return;
    this.router.navigate(['/dashboard/proyectos', proyectoId]);
  }

  async contactarWhatsApp(evento: EventoCalendario): Promise<void> {
    if (!evento.clienteTelefono) {
      this.snackBar.open('El cliente no tiene teléfono registrado.', 'Cerrar', { duration: 3000 });
      return;
    }
    const mensaje = `¡Hola ${evento.clienteNombre}! Te contacto desde WolfTeI para coordinar el hito "${evento.tipoEtiqueta}" del proyecto "${evento.tituloPrincipal}" estipulado para el ${evento.fecha}.`;
    await this.whatsAppService.abrirChat(evento.clienteTelefono, mensaje);
  }

  exportarCalendarioICS(): void {
    const hitos = this.itemsFiltrados();
    if (hitos.length === 0) {
      this.snackBar.open('No hay fechas ni eventos programados para exportar.', 'Cerrar', { duration: 3000 });
      return;
    }

    const payload: HitoCalendario[] = hitos.map((h) => ({
      titulo: `[WolfTeI] ${h.tipoEtiqueta}: ${h.tituloPrincipal}`,
      descripcion: `${h.tipoEtiqueta}\\nDetalle: ${h.clienteNombre}\\nAgenda Interna WolfTeI Autogestión.`,
      fecha: h.fecha,
      cliente: h.clienteNombre,
      proyecto: h.tituloPrincipal,
      tipo: h.esEventoPropio ? 'entrega' : (h.tipo as HitoCalendario['tipo']),
    }));

    generarArchivoICS(payload, 'WolfTeI_Agenda');
    this.snackBar.open('📅 Respaldo .ics exportado correctamente.', 'Cerrar', { duration: 3500 });
  }

  enviarRecordatorioWindows(): void {
    const proximos = this.proximosHitos();
    if (proximos.length === 0) {
      this.snackBar.open('No hay entregas ni eventos próximos para recordar.', '', { duration: 3000 });
      return;
    }

    const primero = proximos[0];
    const texto = `Próximo: ${primero.tipoEtiqueta} — "${primero.tituloPrincipal}" (${primero.fecha}).`;

    this.notificationService.send('📅 Recordatorio WolfTeI', texto);

    this.snackBar.open(`🔔 Notificación emitida: ${primero.tipoEtiqueta}.`, 'Cerrar', { duration: 3500 });
  }
}
