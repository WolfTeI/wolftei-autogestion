import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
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
    FormsModule,
    ReactiveFormsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatSnackBarModule,
  ],
  templateUrl: './rrhh-liquidacion.component.html',
  styleUrl: './rrhh-liquidacion.component.scss',
})
export class RrhhLiquidacionComponent {
  private organizacionService = inject(OrganizacionService);
  private gastosService = inject(GastosService);
  private authService = inject(AuthService);
  private legalesService = inject(LegalesService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);

  usuarios = toSignal(
    this.organizacionService.listenEstructura().pipe(
      map((dto) => dto.usuarios ?? []),
      catchError(() => of([] as UsuarioSistema[]))
    ),
    { initialValue: [] as UsuarioSistema[] }
  );
  liquidaciones = toSignal(
    this.authService.tieneAlgunPermiso(['finanzas:ver_area', 'finanzas:ver_global'])
      ? this.gastosService.listenGastos().pipe(
          map((lista) =>
            lista.filter(
              (g) =>
                g.tipoDestino === 'sueldo_honorario' ||
                g.tipoDestino === 'retiro_capital' ||
                g.categoria === 'servicios_profesionales' ||
                (g.concepto || '').toLowerCase().includes('liquidación')
            )
          ),
          catchError(() => of([] as Gasto[]))
        )
      : of([] as Gasto[]),
    { initialValue: [] as Gasto[] }
  );
  guardando = signal<boolean>(false);
  periodoFiltro = signal<string>(new Date().toISOString().slice(0, 7));

  readonly usuariosActivos = computed(() => this.usuarios().filter((u) => u.activo));

  readonly liquidacionesDelPeriodo = computed(() => {
    const p = this.periodoFiltro().trim();
    const todas = this.liquidaciones();
    if (!p || p === 'todos') return todas;
    return todas.filter((g) => (g.periodoMes || (g.fecha || '').slice(0, 7)) === p);
  });

  private readonly resumenMontos = computed(() => {
    let liquidadoArs = 0;
    let liquidadoUsd = 0;
    let retirosUsd = 0;
    let retirosArs = 0;
    for (const g of this.liquidacionesDelPeriodo()) {
      const m = Number(g.monto) || 0;
      const esRetiro = g.tipoDestino === 'retiro_capital';
      if (g.currency === 'ARS') {
        if (esRetiro) retirosArs += m;
        else liquidadoArs += m;
      } else if (g.currency === 'USD') {
        if (esRetiro) retirosUsd += m;
        else liquidadoUsd += m;
      }
    }
    return { liquidadoArs, liquidadoUsd, retirosUsd, retirosArs };
  });

  readonly totalLiquidadoARS = computed(() => this.resumenMontos().liquidadoArs);
  readonly totalLiquidadoUSD = computed(() => this.resumenMontos().liquidadoUsd);
  readonly totalRetirosCapitalUSD = computed(() => this.resumenMontos().retirosUsd);
  readonly totalRetirosCapitalARS = computed(() => this.resumenMontos().retirosArs);

  formLiquidacion = this.fb.group({
    tipoOrden: ['sueldo_honorario' as 'sueldo_honorario' | 'retiro_capital', [Validators.required]],
    colaborador: ['', [Validators.maxLength(120)]],
    titularRetiro: ['Carlos Alberto Prost', [Validators.maxLength(120)]],
    periodo: [new Date().toISOString().slice(0, 7), [Validators.required]],
    monto: [null as number | null, [Validators.required, Validators.min(1)]],
    currency: ['ARS' as 'ARS' | 'USD', [Validators.required]],
    metodoPago: ['transferencia' as Gasto['metodoPago'], [Validators.required]],
    marcarPagadoDirecto: [false],
    asistenciaNotas: ['Asistencia completa sin novedades', [Validators.maxLength(240)]],
  });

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

  esRolDirectivo(): boolean {
    return this.authService.esTransversal();
  }

  registrarLiquidacion(): void {
    if (this.formLiquidacion.invalid) {
      this.formLiquidacion.markAllAsTouched();
      return;
    }

    const v = this.formLiquidacion.value;
    const esRetiro = v.tipoOrden === 'retiro_capital';
    const beneficiario = (esRetiro ? v.titularRetiro : v.colaborador)?.trim() || '';
    if (!beneficiario) {
      this.snackBar.open(
        esRetiro ? 'Indicá quién realiza el retiro de capital.' : 'Seleccioná un colaborador.',
        'Cerrar',
        { duration: 3000 }
      );
      return;
    }

    const pagadoDirecto = this.esRolDirectivo() && !!v.marcarPagadoDirecto;
    const nuevoGasto: Gasto = {
      fecha: formatearFechaLocal(new Date()),
      periodoMes: (v.periodo || new Date().toISOString().slice(0, 7)).slice(0, 7),
      concepto: esRetiro
        ? `Retiro de Ganancias ${v.periodo} - ${beneficiario}`
        : `Liquidación Sueldo ${v.periodo} - ${beneficiario}`,
      monto: Number(v.monto),
      currency: (v.currency || 'ARS') as 'ARS' | 'USD',
      categoria: esRetiro ? 'otro' : 'servicios_profesionales',
      tipoDestino: esRetiro ? 'retiro_capital' : 'sueldo_honorario',
      estadoPago: pagadoDirecto ? 'pagado' : 'pendiente_pago',
      beneficiario,
      origenArea: 'RH_LIQ',
      metodoPago: (v.metodoPago || 'transferencia') as Gasto['metodoPago'],
      notas: v.asistenciaNotas || undefined,
    };

    this.guardando.set(true);
    this.gastosService.registrar(nuevoGasto).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open(
          pagadoDirecto
            ? 'Orden registrada e impactada directamente en Caja.'
            : 'Orden emitida a Tesorería (Pagos/Gastos) en estado Pendiente de Pago.',
          'OK',
          { duration: 3500 }
        );
        this.formLiquidacion.patchValue({ monto: null, marcarPagadoDirecto: false });
      },
      error: () => {
        this.guardando.set(false);
        this.snackBar.open('No se pudo registrar la orden de liquidación.', 'Cerrar', { duration: 3500 });
      },
    });
  }
}
