import { Component, computed, DestroyRef, inject, Input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormArray, FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { combineLatest, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  FlujoService,
  ModuloEstimado,
  ReferenciaCostoTercero,
  SolicitudEstimacion,
} from '../../../service/flujo.service';
import { ClientesService, Cliente } from '../../../service/clientes.service';

/**
 * Componente compartido del circuito Preventa:
 * - Modo `ventas`: relevamiento de necesidades + negociación de descuento sobre cotización de Arquitectura.
 * - Modo `arquitectura`: plan técnico, módulos, horas y cálculo automático de precio base.
 */
@Component({
  selector: 'app-estimaciones-flujo',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatSnackBarModule,
  ],
  templateUrl: './estimaciones-flujo.component.html',
  styleUrl: './estimaciones-flujo.component.scss',
})
export class EstimacionesFlujoComponent implements OnInit {
  @Input() modo: 'ventas' | 'arquitectura' = 'ventas';

  private flujoService = inject(FlujoService);
  private clientesService = inject(ClientesService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);
  private destroyRef = inject(DestroyRef);

  estimaciones = signal<SolicitudEstimacion[]>([]);
  clientes = signal<Cliente[]>([]);
  catalogoTerceros = signal<ReferenciaCostoTercero[]>([]);
  seleccionada = signal<SolicitudEstimacion | null>(null);
  serviciosSeleccionados = signal<ReadonlySet<string>>(new Set());
  guardando = signal<boolean>(false);

  // Negociación comercial desde Ventas
  descuentoPercent = signal<number>(0);
  motivoDescuento = signal<string>('');
  paymentTerms = signal<string>('50% Seña para inicio en Desarrollo · 50% Contra Demo aprobada');

  readonly pendientesArquitectura = computed(() =>
    this.estimaciones().filter((e) => e.estado === 'pendiente_arquitectura')
  );

  readonly cotizadasParaVentas = computed(() =>
    this.estimaciones().filter((e) => e.estado === 'cotizado_arquitectura')
  );

  readonly reglasBloqueadas = computed(() =>
    this.catalogoTerceros().filter((i) => i.activo !== false && i.tipoRegla === 'bloqueado')
  );

  readonly costosYExclusiones = computed(() =>
    this.catalogoTerceros().filter((i) => i.activo !== false && i.tipoRegla !== 'bloqueado')
  );

  readonly precioFinalNegociado = computed(() => {
    const sel = this.seleccionada();
    const base = sel?.precioBaseSugerido ?? 0;
    const desc = Math.min(50, Math.max(0, Number(this.descuentoPercent()) || 0));
    return Math.max(1, Math.round(base * (1 - desc / 100)));
  });

  formVentas = this.fb.group({
    clientId: [''],
    clientName: ['', [Validators.required]],
    clientEmail: [''],
    clientPhone: [''],
    tituloProyecto: ['', [Validators.required, Validators.maxLength(160)]],
    problemaRaiz: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(1200)]],
    objetivoNegocio: ['', [Validators.maxLength(600)]],
    presupuestoCliente: [''],
    plazoDeseado: ['30 días'],
    plataforma: ['Fullstack', [Validators.required]],
    notasVentas: ['', [Validators.maxLength(600)]],
  });

  formArquitectura = this.fb.group({
    stackRecomendado: ['Angular + Rust Tauri / Cloud Firestore', [Validators.required]],
    requerimientos: ['', [Validators.required, Validators.maxLength(1500)]],
    tarifaHoraBase: [25, [Validators.required, Validators.min(1)]],
    margenRiesgoPercent: [15, [Validators.required, Validators.min(0), Validators.max(60)]],
    costosInfraIncluidos: [0, [Validators.min(0)]],
    currency: ['USD' as 'USD' | 'ARS', [Validators.required]],
    observacionesArquitectura: ['', [Validators.maxLength(800)]],
    modulos: this.fb.array([
      this.fb.group({
        name: ['Módulo Principal', [Validators.required]],
        description: ['Lógica core, UI e integración de datos', [Validators.required]],
        horasEstimadas: [20, [Validators.required, Validators.min(1)]],
      }),
    ]),
  });

  get modulosArray(): FormArray {
    return this.formArquitectura.get('modulos') as FormArray;
  }

  get horasCalculadas(): number {
    return this.modulosArray.controls.reduce(
      (acc, c) => acc + (Number(c.get('horasEstimadas')?.value) || 0),
      0
    );
  }

  get precioBaseCalculado(): number {
    const tarifa = Number(this.formArquitectura.value.tarifaHoraBase) || 0;
    const riesgo = Number(this.formArquitectura.value.margenRiesgoPercent) || 0;
    const infra = Number(this.formArquitectura.value.costosInfraIncluidos) || 0;
    const subtotal = this.horasCalculadas * tarifa;
    return Math.round(subtotal * (1 + riesgo / 100) + infra);
  }

  ngOnInit(): void {
    combineLatest({
      estimaciones: this.flujoService.listenEstimaciones().pipe(catchError(() => of([]))),
      clientes: this.clientesService.listenClientes().pipe(catchError(() => of([]))),
      catalogo: this.flujoService.listenBlacklist().pipe(catchError(() => of([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ estimaciones, clientes, catalogo }) => {
        this.estimaciones.set(estimaciones);
        this.clientes.set(clientes);
        this.catalogoTerceros.set(catalogo);

        if (!this.seleccionada()) {
          const listaModo =
            this.modo === 'arquitectura' ? this.pendientesArquitectura() : this.cotizadasParaVentas();
          if (listaModo.length > 0) {
            this.seleccionar(listaModo[0]);
          }
        }
      });
  }

  onClienteSeleccionado(clientId: string): void {
    const cli = this.clientes().find((c) => c.id === clientId);
    if (!cli) return;
    this.formVentas.patchValue({
      clientName: cli.name,
      clientEmail: cli.email || '',
      clientPhone: cli.phone || '',
    });
  }

  toggleServicioTercero(codigo: string): void {
    this.serviciosSeleccionados.update((prev) => {
      const next = new Set(prev);
      if (next.has(codigo)) next.delete(codigo);
      else next.add(codigo);
      return next;
    });
  }

  enviarSolicitudArquitectura(): void {
    if (this.formVentas.invalid) {
      this.formVentas.markAllAsTouched();
      return;
    }

    const v = this.formVentas.value;
    this.guardando.set(true);
    this.flujoService
      .crearEstimacionVentas({
        clientId: v.clientId || '',
        clientName: v.clientName || '',
        clientEmail: v.clientEmail || '',
        clientPhone: v.clientPhone || '',
        tituloProyecto: v.tituloProyecto || '',
        problemaRaiz: v.problemaRaiz || '',
        objetivoNegocio: v.objetivoNegocio || '',
        presupuestoCliente: v.presupuestoCliente || '',
        plazoDeseado: v.plazoDeseado || '',
        plataforma: v.plataforma || 'Fullstack',
        serviciosTerceros: Array.from(this.serviciosSeleccionados()),
        notasVentas: v.notasVentas || '',
      })
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.formVentas.reset({ plataforma: 'Fullstack', plazoDeseado: '30 días' });
          this.serviciosSeleccionados.set(new Set());
          this.snackBar.open(
            'Relevamiento enviado a Análisis y Arquitectura para armado técnico y cálculo de presupuesto.',
            'OK',
            { duration: 3500 }
          );
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(typeof err === 'string' ? err : 'Error enviando solicitud.', 'Cerrar', {
            duration: 3500,
          });
        },
      });
  }

  seleccionar(est: SolicitudEstimacion): void {
    this.seleccionada.set(est);
    this.descuentoPercent.set(0);
    this.motivoDescuento.set('');
  }

  agregarModuloArquitectura(): void {
    this.modulosArray.push(
      this.fb.group({
        name: ['', [Validators.required]],
        description: ['', [Validators.required]],
        horasEstimadas: [10, [Validators.required, Validators.min(1)]],
      })
    );
  }

  quitarModuloArquitectura(idx: number): void {
    if (this.modulosArray.length > 1) {
      this.modulosArray.removeAt(idx);
    }
  }

  devolverCotizacionAVentas(): void {
    const sel = this.seleccionada();
    if (!sel?.id || this.formArquitectura.invalid) {
      this.formArquitectura.markAllAsTouched();
      return;
    }

    const v = this.formArquitectura.value;
    const modulos = this.modulosArray.controls.map<ModuloEstimado>((c) => ({
      name: c.value.name || 'Módulo',
      description: c.value.description || '',
      horasEstimadas: Number(c.value.horasEstimadas) || 1,
    }));

    this.guardando.set(true);
    this.flujoService
      .cotizarDesdeArquitectura(sel.id, {
        stackRecomendado: v.stackRecomendado || 'Web / Cloud',
        requerimientos: v.requerimientos || '',
        modulos,
        horasTotales: this.horasCalculadas,
        tarifaHoraBase: Number(v.tarifaHoraBase) || 25,
        margenRiesgoPercent: Number(v.margenRiesgoPercent) || 15,
        costosInfraIncluidos: Number(v.costosInfraIncluidos) || 0,
        currency: (v.currency || 'USD') as 'USD' | 'ARS',
        observacionesArquitectura: v.observacionesArquitectura || '',
      })
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open(
            'Plan técnico y precio base devueltos a Ventas para negociación con el cliente.',
            'OK',
            { duration: 3500 }
          );
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('Error al enviar estimación a Ventas.', 'Cerrar', { duration: 3500 });
        },
      });
  }

  generarPresupuestoCliente(): void {
    const sel = this.seleccionada();
    if (!sel?.id) return;

    this.guardando.set(true);
    this.flujoService
      .convertirAPropuesta({
        id: sel.id,
        descuentoPercent: this.descuentoPercent(),
        motivoDescuento: this.motivoDescuento(),
        paymentTerms: this.paymentTerms(),
        validDays: 15,
        warrantyDays: 30,
      })
      .subscribe({
        next: (res) => {
          this.guardando.set(false);
          this.snackBar.open(
            `Presupuesto emitido (${res.token}) y listo en Propuestas para enviar al cliente.`,
            'OK',
            { duration: 4000 }
          );
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(typeof err === 'string' ? err : 'No se pudo emitir presupuesto.', 'Cerrar', {
            duration: 3500,
          });
        },
      });
  }
}
