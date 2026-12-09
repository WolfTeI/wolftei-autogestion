import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Subscription } from 'rxjs';
import { OrganizacionService } from '../../../service/organizacion.service';
import { Gasto, GastosService } from '../../../service/gastos.service';
import { AuthService } from '../../../service/auth.service';
import { LegalesService } from '../../../service/legales.service';
import { generatePlantillaGeneralPDF } from '../../../utils/contract-pdf-generator';
import { CATALOGO_AREAS, CATALOGO_DEPARTAMENTOS, UsuarioSistema } from '../../../core/rbac/organizacion.model';
import { formatearFechaLocal } from '../../../core/agenda/agenda-modelo.util';

/**
 * Estación operativa de RRHH -> Liquidación y Asistencia (`RH_LIQ`).
 * Consolida nómina de personal activo y registro de honorarios/liquidaciones en el backend Rust.
 */
@Component({
  selector: 'app-rrhh-liquidacion',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    ReactiveFormsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
  ],
  templateUrl: './rrhh-liquidacion.component.html',
  styleUrl: './rrhh-liquidacion.component.scss',
})
export class RrhhLiquidacionComponent implements OnInit, OnDestroy {
  private organizacionService = inject(OrganizacionService);
  private gastosService = inject(GastosService);
  private authService = inject(AuthService);
  private legalesService = inject(LegalesService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);

  private subOrg?: Subscription;
  private subGastos?: Subscription;

  usuarios = signal<UsuarioSistema[]>([]);
  liquidaciones = signal<Gasto[]>([]);
  guardando = signal<boolean>(false);

  readonly usuariosActivos = computed(() => this.usuarios().filter((u) => u.activo));

  readonly totalLiquidadoARS = computed(() =>
    this.liquidaciones()
      .filter((g) => g.currency === 'ARS')
      .reduce((acc, g) => acc + (Number(g.monto) || 0), 0)
  );

  readonly totalLiquidadoUSD = computed(() =>
    this.liquidaciones()
      .filter((g) => g.currency === 'USD')
      .reduce((acc, g) => acc + (Number(g.monto) || 0), 0)
  );

  formLiquidacion = this.fb.group({
    colaborador: ['', [Validators.required, Validators.maxLength(120)]],
    periodo: [new Date().toISOString().slice(0, 7), [Validators.required]],
    monto: [null as number | null, [Validators.required, Validators.min(1)]],
    currency: ['ARS' as 'ARS' | 'USD', [Validators.required]],
    metodoPago: ['transferencia' as Gasto['metodoPago'], [Validators.required]],
    asistenciaNotas: ['Asistencia completa sin novedades', [Validators.maxLength(240)]],
  });

  ngOnInit(): void {
    this.subOrg = this.organizacionService.listenEstructura().subscribe({
      next: (dto) => this.usuarios.set(dto.usuarios ?? []),
      error: () => this.usuarios.set([]),
    });

    if (this.authService.tieneAlgunPermiso(['finanzas:ver_area', 'finanzas:ver_global'])) {
      this.subGastos = this.gastosService.listenGastos().subscribe({
        next: (lista) =>
          this.liquidaciones.set(
            lista.filter(
              (g) =>
                g.categoria === 'servicios_profesionales' ||
                (g.concepto || '').toLowerCase().includes('liquidación')
            )
          ),
        error: () => this.liquidaciones.set([]),
      });
    }
  }

  ngOnDestroy(): void {
    this.subOrg?.unsubscribe();
    this.subGastos?.unsubscribe();
  }

  nombreDepartamento(id: string | null): string {
    if (!id) return 'Transversal';
    return CATALOGO_DEPARTAMENTOS.find((d) => d.id === id)?.nombre ?? id;
  }

  nombreArea(id: string | null): string {
    if (!id) return 'Todas las áreas';
    return CATALOGO_AREAS.find((a) => a.id === id)?.nombre ?? id;
  }

  descargarContratoColaborador(u: UsuarioSistema): void {
    const plantilla = this.legalesService.obtenerVigentePorCodigo('CONTRATO_EMPLEADO');
    if (!plantilla) {
      this.snackBar.open(
        'Legales aún no habilitó una plantilla vigente para CONTRATO_EMPLEADO.',
        'Cerrar',
        { duration: 3200 }
      );
      return;
    }

    generatePlantillaGeneralPDF(plantilla, {
      COLABORADOR_NOMBRE: u.nombreCompleto || u.username,
      COLABORADOR_DNI: '____________________',
      DEPARTAMENTO_NOMBRE: this.nombreDepartamento(u.departamentoId),
      AREA_NOMBRE: this.nombreArea(u.areaId),
    });
    this.snackBar.open('Contrato laboral descargado desde plantilla vigente de Legales.', 'OK', {
      duration: 2600,
    });
  }

  registrarLiquidacion(): void {
    if (this.formLiquidacion.invalid) {
      this.formLiquidacion.markAllAsTouched();
      return;
    }

    const v = this.formLiquidacion.value;
    const nuevoGasto: Gasto = {
      fecha: formatearFechaLocal(new Date()),
      concepto: `Liquidación ${v.periodo} - ${v.colaborador}`,
      monto: Number(v.monto),
      currency: (v.currency || 'ARS') as 'ARS' | 'USD',
      categoria: 'servicios_profesionales',
      tipoDestino: 'gasto_operativo',
      metodoPago: (v.metodoPago || 'transferencia') as Gasto['metodoPago'],
      notas: v.asistenciaNotas || undefined,
    };

    this.guardando.set(true);
    this.gastosService.registrar(nuevoGasto).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open('Liquidación registrada en backend financiero.', 'OK', { duration: 3000 });
        this.formLiquidacion.patchValue({ monto: null });
      },
      error: () => {
        this.guardando.set(false);
        this.snackBar.open('No se pudo registrar la liquidación.', 'Cerrar', { duration: 3500 });
      },
    });
  }
}
