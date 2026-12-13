/**
 * Motor puro contable de WolfTeI:
 * Calcula balances separados por mes (AAAA-MM) o acumulados, distinguiendo:
 *  - Ingresos reales cobrados
 *  - Gastos Operativos (OPEX)
 *  - Sueldos y Honorarios abonados
 *  - Ganancia Operativa Real = Ingresos - OPEX - Sueldos
 *  - Inversiones en Activos (CAPEX)
 *  - Retiros de Ganancias / Capital (no contaminan el gasto operativo)
 *  - Caja Neta Líquida = Ganancia Operativa - CAPEX - Retiros
 * Las órdenes en estado `pendiente_pago` emitidas por Liquidaciones se reportan aparte como compromisos hasta que Tesorería las acredite.
 */

export type TipoDestinoContable =
  | 'gasto_operativo'
  | 'sueldo_honorario'
  | 'inversion'
  | 'retiro_capital';

export type EstadoPagoEgreso = 'pendiente_pago' | 'pagado';

export interface TotalesPeriodoMoneda {
  cajaInicialUSD: number;
  cajaInicialARS: number;
  ingresosUSD: number;
  ingresosARS: number;
  opexUSD: number;
  opexARS: number;
  sueldosUSD: number;
  sueldosARS: number;
  gananciaOperativaUSD: number;
  gananciaOperativaARS: number;
  capexUSD: number;
  capexARS: number;
  retirosCapitalUSD: number;
  retirosCapitalARS: number;
  cajaNetaUSD: number;
  cajaNetaARS: number;
  cajaCierreUSD: number;
  cajaCierreARS: number;
  margenOperativoPercent: number;
}

export interface FilaBalanceMensual extends TotalesPeriodoMoneda {
  periodo: string; // YYYY-MM
  etiqueta: string;
}

export interface BalanceContableConsolidado {
  periodoSeleccionado: string;
  periodosDisponibles: string[];
  cajaGlobalActual: TotalesPeriodoMoneda;
  resumenPeriodo: TotalesPeriodoMoneda;
  evolucionMensual: FilaBalanceMensual[];
  cobrosDelPeriodo: any[];
  ordenesPendientes: any[];
  compromisosPendientesUSD: number;
  compromisosPendientesARS: number;
  compromisosTotalesPendientesUSD: number;
  compromisosTotalesPendientesARS: number;
}

const MESES_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** Convierte un monto pagado en `monedaPago` hacia la moneda del contrato usando `exchangeRate`. */
export function convertirAMonedaContrato(
  monto: number,
  monedaPago: string | undefined,
  monedaContrato: string | undefined,
  exchangeRate?: number
): number {
  const mPago = monedaPago === 'ARS' ? 'ARS' : 'USD';
  const mContrato = monedaContrato === 'ARS' ? 'ARS' : 'USD';
  if (mPago === mContrato) return monto;
  const tc = Number(exchangeRate);
  if (!Number.isFinite(tc) || tc <= 1) return monto;
  if (mContrato === 'USD' && mPago === 'ARS') {
    return Math.round((monto / tc) * 100) / 100;
  }
  return Math.round(monto * tc * 100) / 100;
}

export function extraerPeriodoMes(fechaIso?: string, periodoExplicito?: string): string {
  if (periodoExplicito && /^\d{4}-\d{2}$/.test(periodoExplicito.trim())) {
    return periodoExplicito.trim();
  }
  if (fechaIso && fechaIso.length >= 7 && /^\d{4}-\d{2}/.test(fechaIso)) {
    return fechaIso.slice(0, 7);
  }
  return new Date().toISOString().slice(0, 7);
}

export function formatearEtiquetaMes(periodo: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(periodo);
  if (!m) return periodo;
  const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${MESES_ES[idx]} ${m[1]}`;
}

function nuevoAcumulador(periodo: string): FilaBalanceMensual {
  return {
    periodo,
    etiqueta: formatearEtiquetaMes(periodo),
    cajaInicialUSD: 0,
    cajaInicialARS: 0,
    ingresosUSD: 0,
    ingresosARS: 0,
    opexUSD: 0,
    opexARS: 0,
    sueldosUSD: 0,
    sueldosARS: 0,
    gananciaOperativaUSD: 0,
    gananciaOperativaARS: 0,
    capexUSD: 0,
    capexARS: 0,
    retirosCapitalUSD: 0,
    retirosCapitalARS: 0,
    cajaNetaUSD: 0,
    cajaNetaARS: 0,
    cajaCierreUSD: 0,
    cajaCierreARS: 0,
    margenOperativoPercent: 0,
  };
}

function cerrarTotales(row: TotalesPeriodoMoneda, cajaInicialUSD = 0, cajaInicialARS = 0): void {
  row.cajaInicialUSD = cajaInicialUSD;
  row.cajaInicialARS = cajaInicialARS;
  row.gananciaOperativaUSD = row.ingresosUSD - row.opexUSD - row.sueldosUSD;
  row.gananciaOperativaARS = row.ingresosARS - row.opexARS - row.sueldosARS;
  row.cajaNetaUSD = row.gananciaOperativaUSD - row.capexUSD - row.retirosCapitalUSD;
  row.cajaNetaARS = row.gananciaOperativaARS - row.capexARS - row.retirosCapitalARS;
  row.cajaCierreUSD = cajaInicialUSD + row.cajaNetaUSD;
  row.cajaCierreARS = cajaInicialARS + row.cajaNetaARS;
  row.margenOperativoPercent =
    row.ingresosUSD > 0
      ? Math.round((row.gananciaOperativaUSD / row.ingresosUSD) * 100)
      : row.ingresosARS > 0
        ? Math.round((row.gananciaOperativaARS / row.ingresosARS) * 100)
        : 0;
}

export function calcularBalanceContable(
  pagos: readonly any[],
  egresos: readonly any[],
  periodoFiltro = 'todos',
  mesActualOverride?: string
): BalanceContableConsolidado {
  const mesActual = mesActualOverride || new Date().toISOString().slice(0, 7);
  const mapaMeses = new Map<string, FilaBalanceMensual>();
  mapaMeses.set(mesActual, nuevoAcumulador(mesActual));

  const obtenerFila = (per: string): FilaBalanceMensual => {
    let f = mapaMeses.get(per);
    if (!f) {
      f = nuevoAcumulador(per);
      mapaMeses.set(per, f);
    }
    return f;
  };

  const cobrosDelPeriodo: any[] = [];
  for (const pg of pagos) {
    const monto = Number(pg?.amount) || 0;
    if (monto <= 0) continue;
    const per = extraerPeriodoMes(pg?.fechaCobro || pg?.fecha || pg?.createdAt, pg?.periodoMes);
    const fila = obtenerFila(per);
    if (pg?.currency === 'ARS') fila.ingresosARS += monto;
    else fila.ingresosUSD += monto;
    if (periodoFiltro === 'todos' || per === periodoFiltro) {
      cobrosDelPeriodo.push({
        ...pg,
        fechaEfectiva: (pg?.fechaCobro || pg?.fecha || pg?.createdAt || '').slice(0, 10),
        periodoEfectivo: per,
      });
    }
  }
  cobrosDelPeriodo.sort((a, b) => (b.fechaEfectiva || '').localeCompare(a.fechaEfectiva || ''));

  const ordenesPendientes: any[] = [];
  let compromisosPendientesUSD = 0;
  let compromisosPendientesARS = 0;
  let compromisosTotalesPendientesUSD = 0;
  let compromisosTotalesPendientesARS = 0;

  for (const eg of egresos) {
    const monto = Number(eg?.monto) || 0;
    if (monto <= 0) continue;
    const per = extraerPeriodoMes(eg?.fechaPago || eg?.fecha || eg?.createdAt, eg?.periodoMes);
    const fila = obtenerFila(per);

    if (eg?.estadoPago === 'pendiente_pago') {
      if (eg?.currency === 'ARS') compromisosTotalesPendientesARS += monto;
      else compromisosTotalesPendientesUSD += monto;
      if (periodoFiltro === 'todos' || per === periodoFiltro) {
        ordenesPendientes.push(eg);
        if (eg?.currency === 'ARS') compromisosPendientesARS += monto;
        else compromisosPendientesUSD += monto;
      }
      continue;
    }

    const esArs = eg?.currency === 'ARS';
    switch (eg?.tipoDestino) {
      case 'inversion':
        if (esArs) fila.capexARS += monto;
        else fila.capexUSD += monto;
        break;
      case 'sueldo_honorario':
        if (esArs) fila.sueldosARS += monto;
        else fila.sueldosUSD += monto;
        break;
      case 'retiro_capital':
        if (esArs) fila.retirosCapitalARS += monto;
        else fila.retirosCapitalUSD += monto;
        break;
      default:
        if (esArs) fila.opexARS += monto;
        else fila.opexUSD += monto;
        break;
    }
  }

  // Recorrido cronológico ascendente para arrastrar Saldo Inicial y consolidar Caja Global en una sola pasada
  const ordenCronologico = Array.from(mapaMeses.values()).sort((a, b) =>
    a.periodo.localeCompare(b.periodo)
  );
  const cajaGlobalActual = nuevoAcumulador('todos');
  let acumuladoUSD = 0;
  let acumuladoARS = 0;
  for (const f of ordenCronologico) {
    cerrarTotales(f, acumuladoUSD, acumuladoARS);
    acumuladoUSD = f.cajaCierreUSD;
    acumuladoARS = f.cajaCierreARS;
    cajaGlobalActual.ingresosUSD += f.ingresosUSD;
    cajaGlobalActual.ingresosARS += f.ingresosARS;
    cajaGlobalActual.opexUSD += f.opexUSD;
    cajaGlobalActual.opexARS += f.opexARS;
    cajaGlobalActual.sueldosUSD += f.sueldosUSD;
    cajaGlobalActual.sueldosARS += f.sueldosARS;
    cajaGlobalActual.capexUSD += f.capexUSD;
    cajaGlobalActual.capexARS += f.capexARS;
    cajaGlobalActual.retirosCapitalUSD += f.retirosCapitalUSD;
    cajaGlobalActual.retirosCapitalARS += f.retirosCapitalARS;
  }
  cerrarTotales(cajaGlobalActual, 0, 0);

  const evolucionMensual = ordenCronologico.reverse();
  const periodosDisponibles = evolucionMensual.map((f) => f.periodo);

  const resumenPeriodo: TotalesPeriodoMoneda =
    periodoFiltro !== 'todos'
      ? (mapaMeses.get(periodoFiltro) ?? nuevoAcumulador(periodoFiltro))
      : cajaGlobalActual;

  return {
    periodoSeleccionado: periodoFiltro,
    periodosDisponibles,
    cajaGlobalActual,
    resumenPeriodo,
    evolucionMensual,
    cobrosDelPeriodo,
    ordenesPendientes,
    compromisosPendientesUSD,
    compromisosPendientesARS,
    compromisosTotalesPendientesUSD,
    compromisosTotalesPendientesARS,
  };
}
