import { Component, inject, NgZone, OnDestroy, OnInit, signal, computed } from '@angular/core';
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
import { Subscription } from 'rxjs';
import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { NotificationService } from '../../../service/notification.service';
import { WhatsAppService } from '../../../service/whatsapp.service';
import {
  CalendarioService,
  CategoriaEventoPropio,
  EventoPropioCalendario,
} from '../../../service/calendario.service';
import { FeriadoFecha } from '../../../utils/feriados-ar.util';
import { generarArchivoICS, HitoCalendario } from '../../../utils/ical-generator';
import {
  EventoCalendarioDialogComponent,
  EventoCalendarioDialogData,
} from './evento-calendario-dialog/evento-calendario-dialog.component';

export interface EventoCalendario {
  id: string;
  proyectoId?: string;
  eventoPropio?: EventoPropioCalendario;
  proyectoTitulo: string;
  clienteNombre: string;
  clienteTelefono?: string;
  fecha: string; // YYYY-MM-DD
  hora?: string;
  tipo: 'vista_previa' | 'demo' | 'mvp' | 'entrega' | CategoriaEventoPropio;
  tipoEtiqueta: string;
  color: string;
  icono: string;
  diasRestantes: number;
  esEventoPropio?: boolean;
}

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
 * Calendario soberano cerrado de WolfTeI: combina cronograma de proyectos,
 * agenda interna en tiempo real (Firestore) y motor híbrido de feriados/festividades AR.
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
export class CalendarioComponent implements OnInit, OnDestroy {
  private proyectosService = inject(ProyectosService);
  private calendarioService = inject(CalendarioService);
  private notificationService = inject(NotificationService);
  private whatsAppService = inject(WhatsAppService);
  private snackBar = inject(MatSnackBar);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private ngZone = inject(NgZone);

  private subProyectos?: Subscription;
  private subEventos?: Subscription;
  private cacheFeriadosAnio = new Map<number, FeriadoFecha[]>();

  cargando = signal<boolean>(true);
  sincronizandoFeriados = signal<boolean>(false);
  origenFeriadosTexto = signal<string>('Cálculo local offline');
  proyectos = signal<Proyecto[]>([]);
  eventosPropios = signal<EventoPropioCalendario[]>([]);
  feriadosActivos = signal<FeriadoFecha[]>([]);

  // Fecha del mes actualmente visible
  fechaVisualizada = signal<Date>(new Date());

  // Título legible en español rioplatense sin depender de pipes locales frágiles
  tituloMes = computed<string>(() => {
    const raw = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(
      this.fechaVisualizada()
    );
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  });

  diasSemana = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

  /** Formatea una fecha en horario local como `YYYY-MM-DD` sin desfasaje UTC. */
  private formatearFechaLocal(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /** Normaliza strings ISO/fecha a `YYYY-MM-DD` válidos. */
  private normalizarFechaISO(raw?: string | null): string | null {
    if (!raw || typeof raw !== 'string') return null;
    const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : null;
  }

  private calcularDiasDesdeHoy(fStr: string): number {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const d = new Date(fStr + 'T00:00:00');
    const diff = d.getTime() - hoy.getTime();
    return Number.isFinite(diff) ? Math.round(diff / (1000 * 60 * 60 * 24)) : 0;
  }

  // Todos los hitos de proyectos + eventos propios de la agenda cerrada
  todosLosHitos = computed<EventoCalendario[]>(() => {
    const list: EventoCalendario[] = [];
    const projs = this.proyectos().filter((p) => p.status !== 'archivado' && p.status !== 'cancelado');

    for (const p of projs) {
      const pid = p.id || '';
      const ptitle = p.title;
      const cname = p.clientName || 'Cliente';
      const cphone = p.clientPhone;

      const vp = this.normalizarFechaISO(p.fechaVistaPrevia);
      if (vp) {
        list.push({
          id: `${pid}_vp`,
          proyectoId: pid,
          proyectoTitulo: ptitle,
          clienteNombre: cname,
          clienteTelefono: cphone,
          fecha: vp,
          tipo: 'vista_previa',
          tipoEtiqueta: 'Vista Previa / Wireframe',
          color: '#f59e0b',
          icono: 'design_services',
          diasRestantes: this.calcularDiasDesdeHoy(vp),
        });
      }

      const demo = this.normalizarFechaISO(p.fechaDemo);
      if (demo) {
        list.push({
          id: `${pid}_demo`,
          proyectoId: pid,
          proyectoTitulo: ptitle,
          clienteNombre: cname,
          clienteTelefono: cphone,
          fecha: demo,
          tipo: 'demo',
          tipoEtiqueta: 'Demo de Avance',
          color: '#8b5cf6',
          icono: 'live_tv',
          diasRestantes: this.calcularDiasDesdeHoy(demo),
        });
      }

      const mvp = this.normalizarFechaISO(p.fechaMvp);
      if (mvp) {
        list.push({
          id: `${pid}_mvp`,
          proyectoId: pid,
          proyectoTitulo: ptitle,
          clienteNombre: cname,
          clienteTelefono: cphone,
          fecha: mvp,
          tipo: 'mvp',
          tipoEtiqueta: 'Entrega MVP',
          color: '#38bdf8',
          icono: 'rocket_launch',
          diasRestantes: this.calcularDiasDesdeHoy(mvp),
        });
      }

      const fEntrega = this.normalizarFechaISO(p.fechaEntrega || p.endDate);
      if (fEntrega) {
        list.push({
          id: `${pid}_entrega`,
          proyectoId: pid,
          proyectoTitulo: ptitle,
          clienteNombre: cname,
          clienteTelefono: cphone,
          fecha: fEntrega,
          tipo: 'entrega',
          tipoEtiqueta: 'Puesta en Producción',
          color: '#10b981',
          icono: 'task_alt',
          diasRestantes: this.calcularDiasDesdeHoy(fEntrega),
        });
      }
    }

    // Incorporar eventos propios creados en WolfTeI
    const metaCategorias: Record<CategoriaEventoPropio, { label: string; color: string; icono: string }> = {
      reunion: { label: 'Reunión WolfTeI', color: '#ec4899', icono: 'groups' },
      recordatorio: { label: 'Recordatorio', color: '#60a5fa', icono: 'alarm' },
      festividad: { label: 'Festividad Propia', color: '#eab308', icono: 'celebration' },
      puente_extra: { label: 'Feriado / No Laborable', color: '#f87171', icono: 'event_busy' },
    };

    for (const ev of this.eventosPropios()) {
      const f = this.normalizarFechaISO(ev.fecha);
      if (!f) continue;
      const meta = metaCategorias[ev.categoria] || metaCategorias.reunion;
      list.push({
        id: `ev_${ev.id || f + ev.titulo}`,
        eventoPropio: ev,
        proyectoTitulo: ev.hora ? `${ev.hora} · ${ev.titulo}` : ev.titulo,
        clienteNombre: ev.descripcion || meta.label,
        fecha: f,
        hora: ev.hora,
        tipo: ev.categoria,
        tipoEtiqueta: meta.label,
        color: meta.color,
        icono: meta.icono,
        diasRestantes: this.calcularDiasDesdeHoy(f),
        esEventoPropio: true,
      });
    }

    return list.sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());
  });

  // Hitos y eventos próximos (ordenados por fecha futura)
  proximosHitos = computed<EventoCalendario[]>(() => {
    return this.todosLosHitos().filter((h) => h.diasRestantes >= -2).slice(0, 10);
  });

  // Próximos feriados/festividades en los siguientes 60 días
  proximosFeriados = computed<Array<FeriadoFecha & { diasRestantes: number }>>(() => {
    return this.feriadosActivos()
      .map((fer) => ({ ...fer, diasRestantes: this.calcularDiasDesdeHoy(fer.fecha) }))
      .filter((fer) => fer.diasRestantes >= 0 && fer.diasRestantes <= 90)
      .slice(0, 5);
  });

  // Matriz de días del mes visualizado
  matrizMes = computed<DiaCalendario[]>(() => {
    const base = this.fechaVisualizada();
    const anio = base.getFullYear();
    const mes = base.getMonth();

    const primerDiaMes = new Date(anio, mes, 1);
    const ultimoDiaMes = new Date(anio, mes + 1, 0);

    let diaInicioSemana = primerDiaMes.getDay() - 1;
    if (diaInicioSemana === -1) diaInicioSemana = 6;

    const hoyStr = this.formatearFechaLocal(new Date());
    const hitos = this.todosLosHitos();
    const feriados = this.feriadosActivos();
    const dias: DiaCalendario[] = [];

    const armarDia = (fecha: Date, esMesActual: boolean, fStrOverride?: string): DiaCalendario => {
      const fStr = fStrOverride || this.formatearFechaLocal(fecha);
      const feriadosDia = feriados.filter((f) => f.fecha === fStr);
      const esFeriadoNacional = feriadosDia.some((f) => f.tipo === 'feriado' || f.tipo === 'puente');
      return {
        fecha,
        numeroDia: fecha.getDate(),
        esMesActual,
        esHoy: fStr === hoyStr,
        fechaStr: fStr,
        feriadosDia,
        esFeriadoNacional,
        eventos: hitos.filter((h) => h.fecha === fStr),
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

  ngOnDestroy(): void {
    this.subProyectos?.unsubscribe();
    this.subEventos?.unsubscribe();
  }

  cargarDatos(): void {
    this.cargando.set(true);
    this.subProyectos?.unsubscribe();
    this.subEventos?.unsubscribe();

    this.subProyectos = this.proyectosService.listenProyectos().subscribe({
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

    this.subEventos = this.calendarioService.listenEventosPropios().subscribe({
      next: (evs) => {
        this.ngZone.run(() => this.eventosPropios.set(evs));
      },
      error: (e) => console.warn('Sin eventos propios aún o sin permisos:', e),
    });
  }

  async cargarFeriadosAnio(anio: number, forzar = false): Promise<void> {
    if (!forzar && this.cacheFeriadosAnio.has(anio)) {
      this.feriadosActivos.set(this.cacheFeriadosAnio.get(anio)!);
      return;
    }

    this.sincronizandoFeriados.set(true);
    try {
      const { feriados, origenTexto } = await this.calendarioService.obtenerFeriadosAnio(anio, forzar);
      this.cacheFeriadosAnio.set(anio, feriados);
      this.feriadosActivos.set(feriados);
      this.origenFeriadosTexto.set(origenTexto);
      if (forzar) {
        this.snackBar.open(`📅 Feriados ${anio} sincronizados (${origenTexto}).`, '', { duration: 3500 });
      }
    } finally {
      this.sincronizandoFeriados.set(false);
    }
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
      data: { fechaInicial: fechaStr || this.formatearFechaLocal(new Date()) } as EventoCalendarioDialogData,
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
    const mensaje = `¡Hola ${evento.clienteNombre}! Te contacto desde WolfTeI para coordinar el hito "${evento.tipoEtiqueta}" del proyecto "${evento.proyectoTitulo}" estipulado para el ${evento.fecha}.`;
    await this.whatsAppService.abrirChat(evento.clienteTelefono, mensaje);
  }

  exportarCalendarioICS(): void {
    const hitos = this.todosLosHitos();
    if (hitos.length === 0) {
      this.snackBar.open('No hay fechas ni eventos programados para exportar.', 'Cerrar', { duration: 3000 });
      return;
    }

    const payload: HitoCalendario[] = hitos.map((h) => ({
      titulo: `[WolfTeI] ${h.tipoEtiqueta}: ${h.proyectoTitulo}`,
      descripcion: `${h.tipoEtiqueta}\\nDetalle: ${h.clienteNombre}\\nAgenda Interna WolfTeI Autogestión.`,
      fecha: h.fecha,
      cliente: h.clienteNombre,
      proyecto: h.proyectoTitulo,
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
    const texto = `Próximo: ${primero.tipoEtiqueta} — "${primero.proyectoTitulo}" (${primero.fecha}).`;

    this.notificationService.send('📅 Recordatorio WolfTeI', texto);

    this.snackBar.open(`🔔 Notificación emitida: ${primero.tipoEtiqueta}.`, 'Cerrar', { duration: 3500 });
  }
}
