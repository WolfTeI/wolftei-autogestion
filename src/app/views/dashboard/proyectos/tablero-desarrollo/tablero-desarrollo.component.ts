import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Input,
  OnChanges,
  OnInit,
  signal,
  SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subscription } from 'rxjs';
import {
  AreaDesarrollo,
  DefinicionAreaTablero,
  DesarrolloService,
  PrioridadTarea,
  SprintProyecto,
  TableroProyectoDto,
  TareaDesarrollo,
  TipoTarea,
} from '../../../../service/desarrollo.service';
import { StatusBarService } from '../../../../service/status-bar.service';
import { formatearFechaLocal } from '../../../../core/agenda/agenda-modelo.util';

/**
 * Tablero estilo Jira dentro del expediente de un Proyecto:
 * gestiona Backlog de pendientes, Sprints y tableros independientes por cada área de Desarrollo y Soporte.
 */
@Component({
  selector: 'app-tablero-desarrollo',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatTooltipModule,
    MatSnackBarModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './tablero-desarrollo.component.html',
  styleUrl: './tablero-desarrollo.component.scss',
})
export class TableroDesarrolloComponent implements OnInit, OnChanges {
  @Input({ required: true }) proyectoId!: string;
  @Input() proyectoTitulo = '';
  @Input() areaInicial?: AreaDesarrollo;

  private fb = inject(FormBuilder);
  private desarrolloService = inject(DesarrolloService);
  private snackBar = inject(MatSnackBar);
  private statusBar = inject(StatusBarService);
  private destroyRef = inject(DestroyRef);

  private subTablero?: Subscription;

  cargando = signal<boolean>(true);
  subVista = signal<'tablero' | 'backlog'>('tablero');
  areaActiva = signal<AreaDesarrollo>('programacion_qa');
  soloSprintActivo = signal<boolean>(false);

  tablero = signal<TableroProyectoDto>({
    sprints: [],
    tareas: [],
    catalogoAreas: [],
  });

  formTarea!: FormGroup;
  formSprint!: FormGroup;

  readonly tiposTarea: ReadonlyArray<{ id: TipoTarea; label: string }> = [
    { id: 'feature', label: 'Funcionalidad' },
    { id: 'tecnica', label: 'Tarea Técnica' },
    { id: 'bug', label: 'Bug' },
    { id: 'cambio_alcance', label: 'Cambio de Alcance' },
  ];

  readonly prioridades: ReadonlyArray<{ id: PrioridadTarea; label: string }> = [
    { id: 'alta', label: 'Alta' },
    { id: 'media', label: 'Media' },
    { id: 'baja', label: 'Baja' },
  ];

  sprintActivo = computed<SprintProyecto | null>(
    () => this.tablero().sprints.find((s) => s.estado === 'activo') || null
  );

  definicionAreaActual = computed<DefinicionAreaTablero | null>(
    () => this.tablero().catalogoAreas.find((a) => a.area === this.areaActiva()) || null
  );

  tareasBacklog = computed<TareaDesarrollo[]>(() =>
    this.tablero().tareas.filter((t) => !t.sprintId)
  );

  tareasAreaVisible = computed<TareaDesarrollo[]>(() => {
    const spActivo = this.sprintActivo();
    const filtrarSprint = this.soloSprintActivo() && !!spActivo;
    return this.tablero().tareas.filter(
      (t) => t.area === this.areaActiva() && (!filtrarSprint || t.sprintId === spActivo?.id)
    );
  });

  constructor() {
    effect(() => {
      const backlogCount = this.tareasBacklog().length;
      const sp = this.sprintActivo();
      const totalTareas = this.tablero().tareas.length;
      this.statusBar.setContexto([
        {
          id: 'dev-sprint',
          label: 'Sprint',
          value: sp ? sp.nombre : 'Sin sprint activo',
          icon: 'bolt',
          tone: sp ? 'ok' : 'neutral',
        },
        {
          id: 'dev-backlog',
          label: 'Backlog',
          value: `${backlogCount} pendientes`,
          icon: 'list_alt',
          tone: backlogCount > 0 ? 'info' : 'neutral',
        },
        {
          id: 'dev-total',
          label: 'Tareas',
          value: String(totalTareas),
          icon: 'view_kanban',
          tone: 'neutral',
        },
      ]);
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['areaInicial'] && this.areaInicial) {
      this.areaActiva.set(this.areaInicial);
      this.formTarea?.patchValue({ area: this.areaInicial });
    }
    if (changes['proyectoId'] && !changes['proyectoId'].firstChange && this.proyectoId) {
      this.suscribirTablero();
    }
  }

  ngOnInit(): void {
    const hoy = new Date();
    const enDosSemanas = new Date(hoy.getTime() + 14 * 86_400_000);
    const areaBase = this.areaInicial || 'programacion_qa';
    this.areaActiva.set(areaBase);

    this.formTarea = this.fb.group({
      titulo: ['', [Validators.required, Validators.maxLength(140)]],
      area: [areaBase, [Validators.required]],
      tipo: ['feature', [Validators.required]],
      prioridad: ['media', [Validators.required]],
      estimacionHoras: [null],
      asignarASprintActivo: [false],
      descripcion: ['', [Validators.maxLength(500)]],
    });

    this.formSprint = this.fb.group({
      nombre: ['', [Validators.required, Validators.maxLength(100)]],
      objetivo: ['', [Validators.maxLength(300)]],
      fechaInicio: [formatearFechaLocal(hoy), [Validators.required]],
      fechaFin: [formatearFechaLocal(enDosSemanas), [Validators.required]],
      activarAhora: [!this.sprintActivo()],
      agendarCierreEnCalendario: [true],
    });

    this.suscribirTablero();
  }

  private suscribirTablero(): void {
    this.subTablero?.unsubscribe();
    this.cargando.set(true);
    this.subTablero = this.desarrolloService
      .listenTablerosProyecto(this.proyectoId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dto) => {
          this.tablero.set(dto);
          this.cargando.set(false);
        },
        error: () => {
        this.cargando.set(false);
      },
    });
  }

  ngOnDestroy(): void {
    this.subTablero?.unsubscribe();
  }

  tareasEnColumna(colId: string): TareaDesarrollo[] {
    return this.tareasAreaVisible().filter((t) => t.estado === colId);
  }

  crearTarea(): void {
    if (this.formTarea.invalid) {
      this.formTarea.markAllAsTouched();
      return;
    }

    const v = this.formTarea.value;
    const spActivo = this.sprintActivo();

    this.desarrolloService
      .crearTarea({
        proyectoId: this.proyectoId,
        sprintId: v.asignarASprintActivo && spActivo?.id ? spActivo.id : null,
        area: v.area,
        titulo: v.titulo,
        descripcion: v.descripcion || undefined,
        tipo: v.tipo,
        prioridad: v.prioridad,
        estimacionHoras: v.estimacionHoras ? Number(v.estimacionHoras) : undefined,
      })
      .subscribe({
        next: () => {
          this.formTarea.reset({
            area: this.areaActiva(),
            tipo: 'feature',
            prioridad: 'media',
            asignarASprintActivo: false,
          });
          this.snackBar.open('Tarea registrada desde Rust.', '', { duration: 2500 });
        },
        error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 4000 }),
      });
  }

  moverColumnaPaso(tarea: TareaDesarrollo, delta: -1 | 1): void {
    if (!tarea.id) return;
    const cols = this.definicionAreaActual()?.columnas || [];
    const idx = cols.findIndex((c) => c.id === tarea.estado);
    const destino = cols[idx + delta];
    if (!destino) return;

    let falla: string | undefined;
    if (tarea.area === 'programacion_qa' && tarea.estado === 'en_qa' && destino.id !== 'aprobado_qa') {
      const obs = window.prompt('Motivo de devolución desde QA (opcional):');
      if (obs === null) return;
      falla = obs;
    }

    this.desarrolloService
      .moverTarea({
        tareaId: tarea.id,
        nuevoEstado: destino.id,
        reporteFalla: falla,
      })
      .subscribe({
        error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 4000 }),
      });
  }

  asignarASprintActivo(tarea: TareaDesarrollo): void {
    const sp = this.sprintActivo();
    if (!tarea.id || !sp?.id) {
      this.snackBar.open('Primero activá un Sprint para asignarle tareas.', 'Cerrar', {
        duration: 3000,
      });
      return;
    }
    this.desarrolloService
      .moverTarea({ tareaId: tarea.id, cambiarSprint: true, nuevoSprintId: sp.id })
      .subscribe({
        next: () => this.snackBar.open(`Enviada a ${sp.nombre}.`, '', { duration: 2200 }),
        error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 4000 }),
      });
  }

  devolverABacklog(tarea: TareaDesarrollo): void {
    if (!tarea.id) return;
    this.desarrolloService
      .moverTarea({ tareaId: tarea.id, cambiarSprint: true, nuevoSprintId: null })
      .subscribe({
        next: () => this.snackBar.open('Devuelta al Backlog.', '', { duration: 2200 }),
        error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 4000 }),
      });
  }

  eliminarTarea(tarea: TareaDesarrollo): void {
    if (!tarea.id) return;
    if (!window.confirm(`¿Eliminar "${tarea.titulo}"?`)) return;
    this.desarrolloService.eliminarTarea(tarea.id).subscribe({
      error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 3500 }),
    });
  }

  crearSprint(): void {
    if (this.formSprint.invalid) {
      this.formSprint.markAllAsTouched();
      return;
    }
    const v = this.formSprint.value;
    this.desarrolloService
      .crearSprint({
        proyectoId: this.proyectoId,
        proyectoTitulo: this.proyectoTitulo,
        nombre: v.nombre,
        objetivo: v.objetivo || undefined,
        fechaInicio: v.fechaInicio,
        fechaFin: v.fechaFin,
        activarAhora: !!v.activarAhora,
        agendarCierreEnCalendario: !!v.agendarCierreEnCalendario,
      })
      .subscribe({
        next: () => {
          this.formSprint.patchValue({ nombre: '', objetivo: '', activarAhora: false });
          this.snackBar.open('Sprint creado en Rust.', '', { duration: 2800 });
        },
        error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 4500 }),
      });
  }

  cambiarEstadoSprint(sp: SprintProyecto, estado: 'activo' | 'cerrado'): void {
    if (!sp.id) return;
    this.desarrolloService
      .cambiarEstadoSprint(sp.id, this.proyectoId, estado, estado === 'cerrado')
      .subscribe({
        next: () =>
          this.snackBar.open(
            estado === 'activo'
              ? `Sprint "${sp.nombre}" activado.`
              : `Sprint "${sp.nombre}" cerrado (pendientes devueltos al Backlog).`,
            '',
            { duration: 3200 }
          ),
        error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 4000 }),
      });
  }

  nombreArea(area: AreaDesarrollo): string {
    return this.tablero().catalogoAreas.find((a) => a.area === area)?.nombre || area;
  }
}
