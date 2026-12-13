import { Component, computed, inject, Input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';

import { PagosService, Pago } from '../../../service/pagos.service';
import { GastosService, Gasto, TipoDestinoGasto } from '../../../service/gastos.service';
import { PropuestasService, Propuesta } from '../../../service/propuestas.service';
import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { ClientesService, Cliente } from '../../../service/clientes.service';
import { FiscalService, FiscalSettings, FISCAL_DEFAULTS } from '../../../service/fiscal.service';
import { generateReceiptPDF, ReceiptData } from '../../../utils/receipt-pdf-generator';
import {
  calcularBalanceContable,
  convertirAMonedaContrato,
  BalanceContableConsolidado,
  extraerPeriodoMes,
  formatearEtiquetaMes,
} from '../../../core/finanzas/balance-mensual.util';
import {
  RegistrarPagoDialogComponent,
  RegistrarPagoDialogData,
} from '../propuestas/detalle-propuesta/registrar-pago-dialog/registrar-pago-dialog.component';
import { RegistrarGastoDialogComponent } from './registrar-gasto-dialog/registrar-gasto-dialog.component';
import { ConfiguracionFiscalDialogComponent } from './configuracion-fiscal-dialog/configuracion-fiscal-dialog.component';

export type ModoVistaFinanzas = 'completo' | 'cobranzas' | 'gastos' | 'contabilidad';

export interface CuentaPorCobrar {
  propuestaId: string;
  proyectoId?: string;
  proyectoStatus?: string;
  ordenCobroTipo?: string;
  clientId?: string;
  clientName: string;
  projectTitle: string;
  currency: 'ARS' | 'USD';
  totalAmount: number;
  totalCobrado: number;
  saldoPendiente: number;
  porcentajeCobrado: number;
  estado: string;
}

export interface MovimientoContableRow {
  fecha: string;
  periodo: string;
  tipo: 'Ingreso' | 'OPEX' | 'Sueldo / Honorario' | 'CAPEX' | 'Retiro Capital';
  esIngreso: boolean;
  concepto: string;
  origen: string;
  estado: string;
  metodoPago: string;
  currency: string;
  monto: number;
}

/**
 * Estación financiera segmentada por responsabilidad:
 * - `cobranzas` (`ADM_FAC`): Cuentas por cobrar y recibos de ingresos.
 * - `gastos` (`ADM_PAG`): Órdenes pendientes de RRHH Liquidaciones, gastos OPEX y compras CAPEX.
 * - `contabilidad` (`ADM_CON`): Visión total de movimientos, balances por mes, retiros de capital y ARCA.
 */
@Component({
  selector: 'app-finanzas',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    DatePipe,
    FormsModule,
    MatCardModule,
    MatTabsModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatChipsModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    MatDialogModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  templateUrl: './finanzas.component.html',
  styleUrl: './finanzas.component.scss',
})
export class FinanzasComponent {
  @Input() tabInicial = 0;
  @Input() modoVista: ModoVistaFinanzas = 'completo';

  private pagosService = inject(PagosService);
  private gastosService = inject(GastosService);
  private propuestasService = inject(PropuestasService);
  private proyectosService = inject(ProyectosService);
  private clientesService = inject(ClientesService);
  private fiscalService = inject(FiscalService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);

  cargando = signal<boolean>(true);
  pagos = toSignal(
    this.pagosService.listenPagos().pipe(
      tap(() => this.cargando.set(false)),
      catchError(() => {
        this.cargando.set(false);
        return of([] as Pago[]);
      })
    ),
    { initialValue: [] as Pago[] }
  );
  gastos = toSignal(this.gastosService.listenGastos().pipe(catchError(() => of([] as Gasto[]))), {
    initialValue: [] as Gasto[],
  });
  propuestas = toSignal(this.propuestasService.listenPropuestas().pipe(catchError(() => of([] as Propuesta[]))), {
    initialValue: [] as Propuesta[],
  });
  proyectos = toSignal(this.proyectosService.listenProyectos().pipe(catchError(() => of([] as Proyecto[]))), {
    initialValue: [] as Proyecto[],
  });
  clientes = toSignal(this.clientesService.listenClientes().pipe(catchError(() => of([] as Cliente[]))), {
    initialValue: [] as Cliente[],
  });
  fiscalSettings = toSignal(
    this.fiscalService.listenFiscalSettings().pipe(catchError(() => of(FISCAL_DEFAULTS))),
    { initialValue: FISCAL_DEFAULTS }
  );

  filtroTipoGasto = signal<'todos' | TipoDestinoGasto>('todos');
  periodoContable = signal<string>('todos');
  filtroLibroMayor = signal<'todos' | 'ingresos' | 'egresos' | 'sueldos_retiros'>('todos');
  metodosPagoOrden: Record<string, Gasto['metodoPago']> = {};
  comprobantesOrden: Record<string, string> = {};

  columnasPagos: string[] = ['fecha', 'recibo', 'cliente', 'concepto', 'metodo', 'monto', 'acciones'];
  columnasPendientes: string[] = ['cliente', 'proyecto', 'total', 'cobrado', 'saldo', 'acciones'];
  columnasGastos: string[] = ['fecha', 'concepto', 'categoria', 'tipoDestino', 'estadoPago', 'comprobanteRef', 'monto', 'acciones'];

  // ── Encabezado contextual según área ──
  readonly tituloArea = computed(() => {
    switch (this.modoVista) {
      case 'cobranzas': return 'Facturación y Cobranzas';
      case 'gastos': return 'Pagos, Gastos y Compras';
      case 'contabilidad': return 'Contabilidad y Balances Mensuales';
      default: return 'Administración, Finanzas y Contabilidad';
    }
  });

  readonly subtituloArea = computed(() => {
    switch (this.modoVista) {
      case 'cobranzas': return 'Control exclusivo de señas, saldos finales por Demo aprobada y emisión de recibos REC-*.';
      case 'gastos': return 'Tesorería de salida: pago de órdenes liquidadas por RRHH, gastos operativos (OPEX) y compras (CAPEX).';
      case 'contabilidad': return 'Consolidado integral mes a mes de ingresos, OPEX, sueldos, inversiones CAPEX y retiros de ganancias.';
      default: return 'Gestión segmentada de cobranzas, tesorería de egresos y contabilidad mensual.';
    }
  });

  // ── Balance Contable por Mes y Acumulado (Fuente única DRY) ──
  readonly balanceContable = computed<BalanceContableConsolidado>(() =>
    calcularBalanceContable(this.pagos(), this.gastos(), this.periodoContable())
  );

  // ── Cobranzas ──
  readonly totalCobradoUSD = computed(() => this.balanceContable().resumenPeriodo.ingresosUSD);
  readonly totalCobradoARS = computed(() => this.balanceContable().resumenPeriodo.ingresosARS);

  // ── Tesorería / Gastos & Órdenes pendientes ──
  readonly ordenesPendientesTesoreria = computed<Gasto[]>(() =>
    this.gastos().filter((g) => g.estadoPago === 'pendiente_pago')
  );

  readonly gastosPagados = computed<Gasto[]>(() =>
    this.gastos().filter((g) => g.estadoPago !== 'pendiente_pago')
  );

  readonly gastosFiltrados = computed(() => {
    const f = this.filtroTipoGasto();
    const lista = this.gastosPagados();
    if (f === 'todos') return lista;
    return lista.filter((g) => g.tipoDestino === f);
  });

  readonly totalGastosUSD = computed(() => this.balanceContable().cajaGlobalActual.opexUSD);
  readonly totalInversionUSD = computed(() => this.balanceContable().cajaGlobalActual.capexUSD);
  readonly totalSueldosYRetirosUSD = computed(
    () =>
      this.balanceContable().cajaGlobalActual.sueldosUSD +
      this.balanceContable().cajaGlobalActual.retirosCapitalUSD
  );
  readonly totalEgresosARS = computed(() => {
    const c = this.balanceContable().cajaGlobalActual;
    return c.opexARS + c.sueldosARS + c.capexARS + c.retirosCapitalARS;
  });

  readonly cuentasPorCobrar = computed<CuentaPorCobrar[]>(() => {
    const props = this.propuestas().filter(
      (p) => p.status === 'aceptado' || p.status === 'en_desarrollo' || p.status === 'finalizado'
    );
    const pagosList = this.pagos();
    const proysList = this.proyectos();

    return props
      .map((prop) => {
        const monedaContrato = (prop.currency as 'ARS' | 'USD') || 'USD';
        const pagosDeProp = pagosList.filter((pg) => pg.propuestaId === prop.id);
        const totalCobrado = pagosDeProp.reduce(
          (acc, curr) =>
            acc +
            convertirAMonedaContrato(
              Number(curr.amount) || 0,
              curr.currency,
              monedaContrato,
              curr.exchangeRate
            ),
          0
        );
        const totalAmount = Number(prop.totalAmount) || 0;
        const saldoPendiente = Math.max(0, Math.round((totalAmount - totalCobrado) * 100) / 100);
        const porcentajeCobrado = totalAmount > 0 ? Math.round((totalCobrado / totalAmount) * 100) : 0;

        const proy = proysList.find((pj) => pj.propuestaId === prop.id || pj.id === prop.id);
        let ordenCobroTipo = 'Cuota / Saldo en Curso';
        if (proy?.status === 'esperando_anticipo') {
          ordenCobroTipo = 'Seña Inicial (Libera a Desarrollo)';
        } else if (proy?.status === 'pago_final_pendiente') {
          ordenCobroTipo = 'Saldo Final (Demo Aprobada → Entrega)';
        } else if (proy?.status === 'demo_cliente') {
          ordenCobroTipo = 'Demo con Cliente (Pre-Entrega)';
        }

        return {
          propuestaId: prop.id || '',
          proyectoId: proy?.id,
          proyectoStatus: proy?.status,
          ordenCobroTipo,
          clientId: prop.clientId,
          clientName: prop.clientPreviewName || 'Cliente',
          projectTitle: prop.title || 'Proyecto sin título',
          currency: (prop.currency as 'ARS' | 'USD') || 'USD',
          totalAmount,
          totalCobrado,
          saldoPendiente,
          porcentajeCobrado,
          estado: prop.status || 'aceptado',
        };
      })
      .filter((c) => c.saldoPendiente > 0);
  });

  private readonly resumenPorCobrar = computed(() => {
    let usd = 0;
    let ars = 0;
    let senasUsd = 0;
    let senasArs = 0;
    for (const c of this.cuentasPorCobrar()) {
      const esSena =
        !c.proyectoStatus || c.proyectoStatus === 'esperando_anticipo' || c.proyectoStatus === 'pendiente';
      if (c.currency === 'ARS') {
        ars += c.saldoPendiente;
        if (esSena) senasArs += c.saldoPendiente;
      } else {
        usd += c.saldoPendiente;
        if (esSena) senasUsd += c.saldoPendiente;
      }
    }
    return {
      usd,
      ars,
      senasUsd,
      saldosUsd: Math.max(0, usd - senasUsd),
      senasArs,
      saldosArs: Math.max(0, ars - senasArs),
    };
  });

  readonly saldoPendienteUSD = computed(() => this.resumenPorCobrar().usd);
  readonly saldoPendienteARS = computed(() => this.resumenPorCobrar().ars);
  readonly porCobrarSenasUSD = computed(() => this.resumenPorCobrar().senasUsd);
  readonly porCobrarSaldosUSD = computed(() => this.resumenPorCobrar().saldosUsd);
  readonly porCobrarSenasARS = computed(() => this.resumenPorCobrar().senasArs);
  readonly porCobrarSaldosARS = computed(() => this.resumenPorCobrar().saldosArs);

  readonly cajaProyectadaUSD = computed(
    () =>
      this.balanceContable().cajaGlobalActual.cajaCierreUSD +
      this.saldoPendienteUSD() -
      this.balanceContable().compromisosTotalesPendientesUSD
  );
  readonly cajaProyectadaARS = computed(
    () =>
      this.balanceContable().cajaGlobalActual.cajaCierreARS +
      this.saldoPendienteARS() -
      this.balanceContable().compromisosTotalesPendientesARS
  );

  // ── Libro Mayor Unificado para Contabilidad ──
  readonly libroMayor = computed<MovimientoContableRow[]>(() => {
    const perSel = this.periodoContable();
    const filtroTipo = this.filtroLibroMayor();
    const out: MovimientoContableRow[] = [];

    for (const p of this.pagos()) {
      const per = extraerPeriodoMes(p.fechaCobro || p.createdAt, p.periodoMes);
      if (perSel !== 'todos' && per !== perSel) continue;
      if (filtroTipo === 'egresos' || filtroTipo === 'sueldos_retiros') continue;
      out.push({
        fecha: p.fechaCobro || (p.createdAt || '').slice(0, 10),
        periodo: per,
        tipo: 'Ingreso',
        esIngreso: true,
        concepto: `Cobro ${p.concept} · ${this.getNombreClienteDePago(p)} · ${this.getProyectoTituloDePago(p)}`,
        origen: 'ADM_FAC',
        estado: p.receiptNumber || 'Acreditado',
        metodoPago: p.paymentMethod,
        currency: p.currency,
        monto: Number(p.amount) || 0,
      });
    }

    for (const g of this.gastos()) {
      const per = extraerPeriodoMes(g.fechaPago || g.fecha || g.createdAt, g.periodoMes);
      if (perSel !== 'todos' && per !== perSel) continue;
      if (filtroTipo === 'ingresos') continue;
      if (
        filtroTipo === 'sueldos_retiros' &&
        g.tipoDestino !== 'sueldo_honorario' &&
        g.tipoDestino !== 'retiro_capital'
      ) {
        continue;
      }

      const tipoLabel: MovimientoContableRow['tipo'] =
        g.tipoDestino === 'inversion'
          ? 'CAPEX'
          : g.tipoDestino === 'sueldo_honorario'
            ? 'Sueldo / Honorario'
            : g.tipoDestino === 'retiro_capital'
              ? 'Retiro Capital'
              : 'OPEX';

      out.push({
        fecha: g.fechaPago || g.fecha,
        periodo: per,
        tipo: tipoLabel,
        esIngreso: false,
        concepto: g.beneficiario ? `${g.concepto} (${g.beneficiario})` : g.concepto,
        origen: g.origenArea || 'ADM_PAG',
        estado: g.estadoPago === 'pendiente_pago' ? 'Pendiente Tesorería' : 'Pagado',
        metodoPago: g.metodoPago,
        currency: g.currency,
        monto: Number(g.monto) || 0,
      });
    }

    return out.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  });

  etiquetaMes(periodo: string): string {
    return periodo === 'todos' ? 'Todos los Meses (Acumulado)' : formatearEtiquetaMes(periodo);
  }

  etiquetaDestino(destino: string): string {
    switch (destino) {
      case 'inversion': return 'CAPEX (Activo)';
      case 'sueldo_honorario': return 'Sueldo / Honorario';
      case 'retiro_capital': return 'Retiro Capital';
      default: return 'OPEX (Operativo)';
    }
  }

  getNombreClientePorId(clientId?: string | null): string {
    if (!clientId) return 'Cliente General';
    const c = this.clientes().find((cli) => cli.id === clientId);
    return c ? c.name : 'Cliente';
  }

  getNombreClienteDePago(pago: Pago): string {
    if (pago.clientId) {
      const c = this.clientes().find((cli) => cli.id === pago.clientId);
      if (c) return c.name;
    }
    if (pago.propuestaId) {
      const prop = this.propuestas().find((pr) => pr.id === pago.propuestaId);
      if (prop?.clientPreviewName) return prop.clientPreviewName;
    }
    return 'Cliente General';
  }

  getProyectoTituloDePago(pago: Pago): string {
    if (pago.propuestaId) {
      const prop = this.propuestas().find((pr) => pr.id === pago.propuestaId);
      if (prop?.title) return prop.title;
      const proy = this.proyectos().find((pj) => pj.propuestaId === pago.propuestaId || pj.id === pago.propuestaId);
      if (proy?.title) return proy.title;
    }
    return 'Servicios Digitales';
  }

  descargarRecibo(pago: Pago): void {
    const propuesta = this.propuestas().find((p) => p.id === pago.propuestaId);
    const cliente = this.clientes().find((c) => c.id === pago.clientId || c.id === propuesta?.clientId);
    const clientName = cliente?.name || propuesta?.clientPreviewName || this.getNombreClienteDePago(pago);

    let saldoRestante: number | undefined;
    if (propuesta && propuesta.totalAmount) {
      const monContrato = propuesta.currency || 'USD';
      const totalPagado = this.pagos()
        .filter((p) => p.propuestaId === propuesta.id)
        .reduce(
          (acc, curr) =>
            acc +
            convertirAMonedaContrato(Number(curr.amount) || 0, curr.currency, monContrato, curr.exchangeRate),
          0
        );
      saldoRestante = Math.max(0, Math.round((Number(propuesta.totalAmount) - totalPagado) * 100) / 100);
    }

    const data: ReceiptData = {
      pago,
      clientName,
      clientTaxId: cliente?.taxId || '',
      projectTitle: propuesta?.title || 'Servicios Digitales y Desarrollo de Software',
      totalAmount: propuesta?.totalAmount || pago.amount,
      saldoRestante,
      fiscal: this.fiscalSettings(),
    };
    generateReceiptPDF(data);
    this.snackBar.open(`📄 Recibo oficial ${pago.receiptNumber || ''} descargado.`, 'Cerrar', { duration: 3000 });
  }

  cobrarCuentaPendiente(cuenta: CuentaPorCobrar): void {
    const dialogRef = this.dialog.open(RegistrarPagoDialogComponent, {
      width: '540px',
      data: {
        propuestaId: cuenta.propuestaId,
        clientId: cuenta.clientId,
        clientName: cuenta.clientName,
        currency: cuenta.currency,
        totalAmount: cuenta.totalAmount,
        saldoPendiente: cuenta.saldoPendiente,
      } as RegistrarPagoDialogData,
    });
    dialogRef.afterClosed().subscribe();
  }

  eliminarCobro(pago: Pago): void {
    if (!pago.id || !window.confirm(`¿Anular el recibo ${pago.receiptNumber || ''}?`)) return;
    this.pagosService.eliminar(pago.id).subscribe({
      next: () => this.snackBar.open('Recibo anulado y cobro eliminado.', '', { duration: 2800 }),
      error: () => this.snackBar.open('Error al anular el cobro.', 'Cerrar', { duration: 3000 }),
    });
  }

  abrirConfiguracionFiscal(): void {
    this.dialog.open(ConfiguracionFiscalDialogComponent, { width: '680px' });
  }

  abrirRegistrarGasto(tipoInicial: TipoDestinoGasto = 'gasto_operativo'): void {
    const dialogRef = this.dialog.open(RegistrarGastoDialogComponent, {
      width: '580px',
      data: {
        permitirRetiroDirecto: this.modoVista === 'contabilidad' || this.modoVista === 'completo',
        tipoInicial,
      },
    });
    dialogRef.afterClosed().subscribe((res) => {
      if (res) this.snackBar.open('✅ Movimiento registrado y computado.', 'OK', { duration: 3000 });
    });
  }

  acreditarOrdenLiquidacion(orden: Gasto): void {
    if (!orden.id) return;
    const metodoPago = this.metodosPagoOrden[orden.id] || orden.metodoPago || 'transferencia';
    const comprobanteRef = (this.comprobantesOrden[orden.id] || '').trim();
    this.gastosService.confirmarPagoOrden(orden.id, { metodoPago, comprobanteRef }).subscribe({
      next: () => {
        this.snackBar.open('✅ Orden abonada desde Tesorería y descontada de Caja.', 'OK', { duration: 3500 });
      },
      error: (err) => {
        this.snackBar.open(typeof err === 'string' ? err : 'No se pudo confirmar el pago.', 'Cerrar', { duration: 3500 });
      },
    });
  }

  eliminarGasto(gasto: Gasto): void {
    if (!gasto.id || !window.confirm(`¿Eliminar "${gasto.concepto}" por ${gasto.monto} ${gasto.currency}?`)) return;
    this.gastosService.eliminar(gasto.id).subscribe({
      next: () => this.snackBar.open('Registro eliminado.', '', { duration: 2600 }),
      error: () => this.snackBar.open('Error al eliminar registro.', 'Cerrar', { duration: 3000 }),
    });
  }

  setFiltroTipoGasto(tipo: 'todos' | TipoDestinoGasto): void {
    this.filtroTipoGasto.set(tipo);
  }

  getCategoriaInfo(categoria: string): { label: string; icon: string; color: string } {
    switch (categoria) {
      case 'infraestructura': return { label: 'Infraestructura', icon: 'cloud', color: '#38bdf8' };
      case 'licencias_software': return { label: 'Licencias / IDEs', icon: 'terminal', color: '#818cf8' };
      case 'equipamiento_hardware': return { label: 'Hardware / Equipos', icon: 'devices', color: '#34d399' };
      case 'impuestos': return { label: 'Impuestos / ARCA', icon: 'account_balance', color: '#fbbf24' };
      case 'servicios_profesionales': return { label: 'Haberes / Honorarios', icon: 'badge', color: '#c084fc' };
      case 'marketing': return { label: 'Marketing', icon: 'campaign', color: '#f472b6' };
      case 'viaticos': return { label: 'Viáticos', icon: 'commute', color: '#fb923c' };
      default: return { label: 'Otros / Retiros', icon: 'account_balance_wallet', color: '#94a3b8' };
    }
  }

  exportarLibroCobranzasCSV(): void {
    const lista = this.pagos();
    if (lista.length === 0) {
      this.snackBar.open('No hay cobranzas para exportar.', 'Cerrar', { duration: 2500 });
      return;
    }
    const headers = ['Fecha', 'Recibo Nro', 'Cliente', 'Concepto', 'Metodo', 'Moneda', 'Monto'];
    const rows = lista.map((p) =>
      [
        p.createdAt ? new Date(p.createdAt).toLocaleDateString('es-AR') : '-',
        p.receiptNumber || '-',
        `"${this.getNombreClienteDePago(p).replace(/"/g, '""')}"`,
        p.concept || '-',
        p.paymentMethod || '-',
        p.currency || 'USD',
        p.amount || 0,
      ].join(';')
    );
    this.descargarCSV(`WolfTeI_Cobranzas_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  }

  exportarLibroContableCSV(): void {
    const rowsData = this.libroMayor();
    if (rowsData.length === 0) {
      this.snackBar.open('No hay movimientos contables en este período.', 'Cerrar', { duration: 2500 });
      return;
    }
    const headers = ['Fecha', 'Periodo', 'Tipo', 'Concepto', 'Origen', 'Estado', 'Metodo', 'Moneda', 'Monto'];
    const rows = rowsData.map((r) =>
      [
        r.fecha,
        r.periodo,
        r.tipo,
        `"${r.concepto.replace(/"/g, '""')}"`,
        r.origen,
        r.estado,
        r.metodoPago,
        r.currency,
        r.esIngreso ? r.monto : -r.monto,
      ].join(';')
    );
    this.descargarCSV(`WolfTeI_Libro_Contable_${this.periodoContable()}.csv`, headers, rows);
  }

  private descargarCSV(filename: string, headers: string[], rows: string[]): void {
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    this.snackBar.open('📊 Archivo CSV exportado con éxito.', 'OK', { duration: 2500 });
  }
}
