import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { combineLatest, of, Subscription } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { PropuestasService, Propuesta } from '../../../service/propuestas.service';
import { PagosService, Pago } from '../../../service/pagos.service';
import { GastosService, Gasto } from '../../../service/gastos.service';
import {
  FlujoService,
  PlantillaPropuestaComercial,
  ReferenciaCostoTercero,
  SolicitudEstimacion,
} from '../../../service/flujo.service';
import { DossierLegalClienteDto, LegalesService, PlantillaLegal } from '../../../service/legales.service';
import { EstructuraOrganizacionDto, OrganizacionService } from '../../../service/organizacion.service';
import { CalendarioService } from '../../../service/calendario.service';
import { calcularPulsoEjecutivo, PulsoEjecutivo } from '../../../core/direccion/pulso-ejecutivo.util';
import { HistoricoComponent } from '../historico/historico.component';

const ESTADOS_PROYECTO_DIR = [
  { id: 'esperando_anticipo', label: 'Esperando Seña' },
  { id: 'en_progreso', label: 'En Desarrollo' },
  { id: 'testing', label: 'QA / Testing' },
  { id: 'demo_cliente', label: 'Demo con Cliente' },
  { id: 'pago_final_pendiente', label: 'Cobro Final / Entrega' },
  { id: 'entregado', label: 'Entregado' },
];

/**
 * Estación integral de Dirección General (`DIR -> DIR_GRAL`).
 * Separada del Resumen Ejecutivo: concentra supervisión de traspasos y bitácora de proyectos,
 * auditoría transversal (Finanzas, Comercial/Arquitectura y Legales), gobierno mediante comunicados
 * globales y estructura orgánica, además del Histórico de expedientes cerrados.
 */
@Component({
  selector: 'app-direccion-workspace',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    MatTabsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    HistoricoComponent,
  ],
  templateUrl: './direccion-workspace.component.html',
  styleUrl: './direccion-workspace.component.scss',
})
export class DireccionWorkspaceComponent implements OnInit, OnDestroy {
  private proyectosService = inject(ProyectosService);
  private propuestasService = inject(PropuestasService);
  private pagosService = inject(PagosService);
  private gastosService = inject(GastosService);
  private flujoService = inject(FlujoService);
  private legalesService = inject(LegalesService);
  private orgService = inject(OrganizacionService);
  private calendarioService = inject(CalendarioService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);

  private sub?: Subscription;

  readonly estadosProyecto = ESTADOS_PROYECTO_DIR;

  proyectos = signal<Proyecto[]>([]);
  propuestas = signal<Propuesta[]>([]);
  pagos = signal<Pago[]>([]);
  gastos = signal<Gasto[]>([]);
  estimaciones = signal<SolicitudEstimacion[]>([]);
  blacklist = signal<ReferenciaCostoTercero[]>([]);
  plantillasRapidas = signal<PlantillaPropuestaComercial[]>([]);
  plantillasLegales = signal<PlantillaLegal[]>([]);
  dossiersLegales = signal<DossierLegalClienteDto[]>([]);
  estructura = signal<EstructuraOrganizacionDto>({ departamentos: [], areas: [], usuarios: [] });

  filtroProyecto = signal<string>('');
  filtroEstado = signal<string>('todos');
  enviandoComunicado = signal<boolean>(false);

  formComunicado = this.fb.group({
    titulo: ['', [Validators.required, Validators.maxLength(120)]],
    fecha: [new Date().toISOString().slice(0, 10), [Validators.required]],
    descripcion: ['', [Validators.required, Validators.maxLength(800)]],
  });

  readonly pulso = computed<PulsoEjecutivo>(() =>
    calcularPulsoEjecutivo({
      propuestas: this.propuestas(),
      proyectos: this.proyectos(),
      pagos: this.pagos(),
      gastos: this.gastos(),
      estimaciones: this.estimaciones(),
    })
  );

  readonly proyectosActivosFiltrados = computed<Proyecto[]>(() => {
    const q = this.filtroProyecto().trim().toLowerCase();
    const st = this.filtroEstado();
    return this.proyectos()
      .filter((p) => p.status !== 'archivado' && p.status !== 'cancelado')
      .filter((p) => (st === 'todos' ? true : p.status === st))
      .filter(
        (p) =>
          !q ||
          (p.title || '').toLowerCase().includes(q) ||
          (p.clientName || '').toLowerCase().includes(q) ||
          (p.currentPhase || '').toLowerCase().includes(q)
      );
  });

  readonly reclamosLegalesAbiertos = computed(() =>
    this.dossiersLegales().filter((d) => d.tieneReclamoAbierto).length
  );

  readonly firmasAuditoria = computed(() => {
    const lista = this.dossiersLegales();
    return {
      totalWeb: lista.reduce((acc, d) => acc + (d.totalWeb || 0), 0),
      totalPresencial: lista.reduce((acc, d) => acc + (d.totalPresenciales || 0), 0),
      clientesConDossier: lista.length,
    };
  });

  readonly descuentoPromedioComercial = computed<number>(() => {
    const conDescuento = this.propuestas().filter((p) => (Number(p.discountPercent) || 0) > 0);
    if (conDescuento.length === 0) return 0;
    const sum = conDescuento.reduce((acc, p) => acc + (Number(p.discountPercent) || 0), 0);
    return Math.round((sum / conDescuento.length) * 10) / 10;
  });

  readonly usuariosActivosCount = computed(
    () => this.estructura().usuarios.filter((u) => u.activo).length
  );

  ngOnInit(): void {
    this.sub = combineLatest({
      proyectos: this.proyectosService.listenProyectos().pipe(catchError(() => of([]))),
      propuestas: this.propuestasService.listenPropuestas().pipe(catchError(() => of([]))),
      pagos: this.pagosService.listenPagos().pipe(catchError(() => of([]))),
      gastos: this.gastosService.listenGastos().pipe(catchError(() => of([]))),
      estimaciones: this.flujoService.listenEstimaciones().pipe(catchError(() => of([]))),
      blacklist: this.flujoService.listenBlacklist().pipe(catchError(() => of([]))),
      plantillasRapidas: this.flujoService.listenPlantillasPropuesta().pipe(catchError(() => of([]))),
      plantillasLegales: this.legalesService.listenPlantillas().pipe(catchError(() => of([]))),
      dossiers: this.legalesService.buscarDossiers('').pipe(catchError(() => of([]))),
      estructura: this.orgService
        .listenEstructura()
        .pipe(catchError(() => of({ departamentos: [], areas: [], usuarios: [] }))),
    }).subscribe((res) => {
      this.proyectos.set(res.proyectos);
      this.propuestas.set(res.propuestas);
      this.pagos.set(res.pagos);
      this.gastos.set(res.gastos);
      this.estimaciones.set(res.estimaciones);
      this.blacklist.set(res.blacklist);
      this.plantillasRapidas.set(res.plantillasRapidas);
      this.plantillasLegales.set(res.plantillasLegales);
      this.dossiersLegales.set(res.dossiers);
      this.estructura.set(res.estructura);
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  ultimoHitoBitacora(p: any): { areaOrigen: string; areaDestino: string; titulo: string; fechaIso: string } | null {
    const lista = Array.isArray(p?.bitacoraDocumentos) ? p.bitacoraDocumentos : [];
    return lista.length > 0 ? lista[0] : null;
  }

  destrabarEstadoProyecto(p: Proyecto, nuevoEstado: string): void {
    if (!p.id || p.status === nuevoEstado) return;
    this.proyectosService.actualizarProyecto(p.id, { status: nuevoEstado as any }).subscribe({
      next: () => {
        this.snackBar.open(`Estado de "${p.title}" actualizado por Dirección.`, 'OK', { duration: 2800 });
      },
      error: () => {
        this.snackBar.open('No se pudo actualizar el estado del proyecto.', 'Cerrar', { duration: 3000 });
      },
    });
  }

  publicarComunicadoGlobal(): void {
    if (this.formComunicado.invalid) {
      this.formComunicado.markAllAsTouched();
      return;
    }

    const v = this.formComunicado.value;
    this.enviandoComunicado.set(true);
    this.calendarioService
      .crearEvento({
        titulo: v.titulo || 'Comunicado Directivo',
        fecha: v.fecha || new Date().toISOString().slice(0, 10),
        categoria: 'recordatorio',
        ambito: 'global',
        descripcion: v.descripcion || '',
        bloqueaAgenda: false,
      })
      .subscribe({
        next: () => {
          this.enviandoComunicado.set(false);
          this.formComunicado.reset({ fecha: new Date().toISOString().slice(0, 10) });
          this.snackBar.open('Comunicado global publicado en la agenda de toda la empresa.', 'OK', {
            duration: 3500,
          });
        },
        error: () => {
          this.enviandoComunicado.set(false);
          this.snackBar.open('No se pudo publicar el comunicado global.', 'Cerrar', { duration: 3500 });
        },
      });
  }

  etiquetaEstado(status: string): string {
    return ESTADOS_PROYECTO_DIR.find((e) => e.id === status)?.label || status;
  }
}
