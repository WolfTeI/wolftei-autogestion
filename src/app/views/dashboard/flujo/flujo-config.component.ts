import { Component, computed, DestroyRef, inject, Input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { FormArray, FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { combineLatest, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import {
  FlujoService,
  ModuloEstimado,
  PlantillaPropuestaComercial,
  ReferenciaCostoTercero,
  TipoReglaBlacklist,
} from '../../../service/flujo.service';
import { ClientesService, Cliente } from '../../../service/clientes.service';

/**
 * Gestión editable de Blacklist comercial, costos externos de terceros
 * y Plantillas rápidas prearmadas para acelerar ventas.
 */
@Component({
  selector: 'app-flujo-config',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    FormsModule,
    ReactiveFormsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatSlideToggleModule,
    MatSnackBarModule,
  ],
  templateUrl: './flujo-config.component.html',
  styleUrl: './flujo-config.component.scss',
})
export class FlujoConfigComponent implements OnInit {
  @Input() modo: 'ventas' | 'arquitectura' = 'ventas';

  private flujoService = inject(FlujoService);
  private clientesService = inject(ClientesService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);
  private destroyRef = inject(DestroyRef);

  blacklist = signal<ReferenciaCostoTercero[]>([]);
  plantillas = signal<PlantillaPropuestaComercial[]>([]);
  clientes = signal<Cliente[]>([]);
  guardando = signal<boolean>(false);

  editandoBlacklistId = signal<string | undefined>(undefined);
  editandoPlantillaId = signal<string | undefined>(undefined);
  plantillaVentaSel = signal<PlantillaPropuestaComercial | null>(null);
  tercerosRapidos = signal<ReadonlySet<string>>(new Set());

  readonly reglasBloqueadas = computed(() =>
    this.blacklist().filter((b) => b.activo !== false && b.tipoRegla === 'bloqueado')
  );
  readonly reglasCostosYExclusiones = computed(() =>
    this.blacklist().filter((b) => b.activo !== false && b.tipoRegla !== 'bloqueado')
  );

  // Venta rápida en 1 clic
  formVentaRapida = this.fb.group({
    clientId: [''],
    clientName: ['', [Validators.required]],
    clientEmail: [''],
    tituloProyecto: [''],
    descuentoPercent: [0, [Validators.min(0), Validators.max(50)]],
    motivoDescuento: [''],
  });

  // Editor de Blacklist (Arquitectura / Dirección)
  formBlacklist = this.fb.group({
    codigo: [''],
    categoria: ['Restricción Comercial', [Validators.required]],
    tipoRegla: ['bloqueado' as TipoReglaBlacklist, [Validators.required]],
    titulo: ['', [Validators.required, Validators.minLength(4)]],
    reglaAlcance: ['', [Validators.required, Validators.minLength(4)]],
    costoAdicionalTipo: ['No realizable bajo política WolfTeI', [Validators.required]],
    activo: [true],
  });

  // Editor de Plantillas rápidas (Arquitectura / Dirección)
  formPlantilla = this.fb.group({
    codigo: [''],
    titulo: ['', [Validators.required, Validators.minLength(4)]],
    plataforma: ['Web', [Validators.required]],
    stackRecomendado: ['Angular + Cloud Firestore', [Validators.required]],
    requerimientos: ['', [Validators.required]],
    tarifaHoraBase: [25, [Validators.required, Validators.min(1)]],
    margenRiesgoPercent: [10, [Validators.required, Validators.min(0), Validators.max(60)]],
    currency: ['USD' as 'USD' | 'ARS', [Validators.required]],
    deliveryDays: [20, [Validators.required, Validators.min(3)]],
    warrantyDays: [30, [Validators.required, Validators.min(15)]],
    paymentTerms: ['50% Seña al aprobar · 50% Contra Demo aprobada'],
    modulos: this.fb.array([
      this.fb.group({
        name: ['Módulo Base', [Validators.required]],
        description: ['Configuración inicial y puesta en producción', [Validators.required]],
        horasEstimadas: [20, [Validators.required, Validators.min(1)]],
      }),
    ]),
  });

  get modulosTplArray(): FormArray {
    return this.formPlantilla.get('modulos') as FormArray;
  }

  get precioVentaRapida(): number {
    const p = this.plantillaVentaSel();
    if (!p) return 0;
    const desc = Math.min(50, Math.max(0, Number(this.formVentaRapida.value.descuentoPercent) || 0));
    return Math.max(1, Math.round(p.precioBaseSugerido * (1 - desc / 100)));
  }

  ngOnInit(): void {
    combineLatest({
      blacklist: this.flujoService.listenBlacklist().pipe(catchError(() => of([]))),
      plantillas: this.flujoService.listenPlantillasPropuesta().pipe(catchError(() => of([]))),
      clientes: this.clientesService.listenClientes().pipe(catchError(() => of([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ blacklist, plantillas, clientes }) => {
        this.blacklist.set(blacklist);
        this.plantillas.set(plantillas);
        this.clientes.set(clientes);
        if (!this.plantillaVentaSel() && plantillas.length > 0) {
          this.seleccionarPlantillaVenta(plantillas[0]);
        }
      });
  }

  onClienteRapido(clientId: string): void {
    const cli = this.clientes().find((c) => c.id === clientId);
    if (!cli) return;
    this.formVentaRapida.patchValue({
      clientName: cli.name,
      clientEmail: cli.email || '',
    });
  }

  seleccionarPlantillaVenta(tpl: PlantillaPropuestaComercial): void {
    this.plantillaVentaSel.set(tpl);
    this.formVentaRapida.patchValue({ tituloProyecto: tpl.titulo });
  }

  toggleTerceroRapido(etiqueta: string): void {
    this.tercerosRapidos.update((prev) => {
      const next = new Set(prev);
      if (next.has(etiqueta)) next.delete(etiqueta);
      else next.add(etiqueta);
      return next;
    });
  }

  emitirPropuestaRapida(): void {
    const tpl = this.plantillaVentaSel();
    if (!tpl || this.formVentaRapida.invalid) {
      this.formVentaRapida.markAllAsTouched();
      return;
    }
    const v = this.formVentaRapida.value;
    this.guardando.set(true);
    this.flujoService
      .crearPropuestaDesdePlantilla({
        plantillaId: tpl.id || tpl.codigo,
        clientId: v.clientId || '',
        clientName: v.clientName || '',
        clientEmail: v.clientEmail || '',
        tituloProyecto: v.tituloProyecto || tpl.titulo,
        descuentoPercent: Number(v.descuentoPercent) || 0,
        motivoDescuento: v.motivoDescuento || '',
        costosTercerosExcluidos: Array.from(this.tercerosRapidos()),
      })
      .subscribe({
        next: (res) => {
          this.guardando.set(false);
          navigator.clipboard?.writeText(res.link).catch(() => {});
          this.snackBar.open(`Propuesta rápida emitida (${res.token}) y enlace copiado.`, 'OK', {
            duration: 4000,
          });
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(typeof err === 'string' ? err : 'No se pudo emitir propuesta.', 'Cerrar', {
            duration: 3500,
          });
        },
      });
  }

  editarBlacklist(item: ReferenciaCostoTercero): void {
    this.editandoBlacklistId.set(item.esDefault ? undefined : item.id);
    this.formBlacklist.patchValue({
      codigo: item.codigo,
      categoria: item.categoria,
      tipoRegla: item.tipoRegla || 'costo_tercero',
      titulo: item.titulo,
      reglaAlcance: item.reglaAlcance,
      costoAdicionalTipo: item.costoAdicionalTipo,
      activo: item.activo !== false,
    });
  }

  guardarBlacklist(): void {
    if (this.formBlacklist.invalid) {
      this.formBlacklist.markAllAsTouched();
      return;
    }
    const v = this.formBlacklist.value;
    this.guardando.set(true);
    this.flujoService
      .guardarItemBlacklist(
        {
          codigo: v.codigo || '',
          categoria: v.categoria || 'General',
          tipoRegla: (v.tipoRegla || 'bloqueado') as TipoReglaBlacklist,
          titulo: v.titulo || '',
          reglaAlcance: v.reglaAlcance || '',
          costoAdicionalTipo: v.costoAdicionalTipo || '',
          activo: !!v.activo,
        },
        this.editandoBlacklistId()
      )
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.editandoBlacklistId.set(undefined);
          this.formBlacklist.reset({ tipoRegla: 'bloqueado', activo: true });
          this.snackBar.open('Regla de Blacklist / Tercero guardada.', 'OK', { duration: 3000 });
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('Error al guardar regla de Blacklist.', 'Cerrar', { duration: 3000 });
        },
      });
  }

  eliminarBlacklist(item: ReferenciaCostoTercero): void {
    if (!item.id || item.esDefault) return;
    this.flujoService.eliminarItemBlacklist(item.id).subscribe({
      next: () => this.snackBar.open('Regla eliminada.', 'OK', { duration: 2500 }),
    });
  }

  agregarModuloTpl(): void {
    this.modulosTplArray.push(
      this.fb.group({
        name: ['', [Validators.required]],
        description: ['', [Validators.required]],
        horasEstimadas: [10, [Validators.required, Validators.min(1)]],
      })
    );
  }

  quitarModuloTpl(i: number): void {
    if (this.modulosTplArray.length > 1) this.modulosTplArray.removeAt(i);
  }

  guardarPlantilla(): void {
    if (this.formPlantilla.invalid) {
      this.formPlantilla.markAllAsTouched();
      return;
    }
    const v = this.formPlantilla.value;
    const modulos = this.modulosTplArray.controls.map<ModuloEstimado>((c) => ({
      name: c.value.name || 'Módulo',
      description: c.value.description || '',
      horasEstimadas: Number(c.value.horasEstimadas) || 1,
    }));

    this.guardando.set(true);
    this.flujoService
      .guardarPlantillaPropuesta(
        {
          codigo: v.codigo || '',
          titulo: v.titulo || '',
          plataforma: v.plataforma || 'Web',
          stackRecomendado: v.stackRecomendado || '',
          requerimientos: v.requerimientos || '',
          tarifaHoraBase: Number(v.tarifaHoraBase) || 25,
          margenRiesgoPercent: Number(v.margenRiesgoPercent) || 10,
          currency: (v.currency || 'USD') as 'USD' | 'ARS',
          deliveryDays: Number(v.deliveryDays) || 20,
          warrantyDays: Number(v.warrantyDays) || 30,
          paymentTerms: v.paymentTerms || '',
          modulos,
        },
        this.editandoPlantillaId()
      )
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.editandoPlantillaId.set(undefined);
          this.snackBar.open('Plantilla rápida guardada para Ventas.', 'OK', { duration: 3000 });
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('Error al guardar plantilla rápida.', 'Cerrar', { duration: 3000 });
        },
      });
  }
}
