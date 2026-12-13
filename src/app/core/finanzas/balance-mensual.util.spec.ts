import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularBalanceContable,
  convertirAMonedaContrato,
  formatearEtiquetaMes,
} from './balance-mensual.util';

describe('Motor de Balances Mensuales y Retiros WolfTeI', () => {
  it('separa balance por mes y descuenta sueldos/retiros sin ensuciar ganancia operativa con retiros ni impagos', () => {
    const pagos = [
      { amount: 2000, currency: 'USD', createdAt: '2026-11-10T12:00:00Z' },
      { amount: 1500, currency: 'USD', createdAt: '2026-12-05T12:00:00Z' },
    ];
    const egresos = [
      { monto: 200, currency: 'USD', tipoDestino: 'gasto_operativo', estadoPago: 'pagado', fecha: '2026-12-01' },
      { monto: 300, currency: 'USD', tipoDestino: 'sueldo_honorario', estadoPago: 'pagado', periodoMes: '2026-12', fecha: '2026-12-02' },
      { monto: 400, currency: 'USD', tipoDestino: 'retiro_capital', estadoPago: 'pagado', periodoMes: '2026-12', fecha: '2026-12-03' },
      { monto: 500, currency: 'USD', tipoDestino: 'sueldo_honorario', estadoPago: 'pendiente_pago', periodoMes: '2026-12', fecha: '2026-12-04' },
    ];

    const dic = calcularBalanceContable(pagos, egresos, '2026-12', '2026-12');
    assert.equal(dic.resumenPeriodo.ingresosUSD, 1500);
    assert.equal(dic.resumenPeriodo.opexUSD, 200);
    assert.equal(dic.resumenPeriodo.sueldosUSD, 300);
    // Ganancia Operativa = 1500 - 200 - 300 = 1000 (no incluye retiro ni orden pendiente!)
    assert.equal(dic.resumenPeriodo.gananciaOperativaUSD, 1000);
    assert.equal(dic.resumenPeriodo.retirosCapitalUSD, 400);
    // Variación propia de diciembre = 1000 - 400 = +600; arrastrando 2000 de noviembre -> caja al cierre = 2600
    assert.equal(dic.resumenPeriodo.cajaInicialUSD, 2000);
    assert.equal(dic.resumenPeriodo.cajaNetaUSD, 600);
    assert.equal(dic.resumenPeriodo.cajaCierreUSD, 2600);
    assert.equal(dic.compromisosPendientesUSD, 500);
    assert.equal(dic.ordenesPendientes.length, 1);

    const nov = calcularBalanceContable(pagos, egresos, '2026-11', '2026-12');
    assert.equal(nov.resumenPeriodo.ingresosUSD, 2000);
    assert.equal(nov.resumenPeriodo.cajaInicialUSD, 0);
    assert.equal(nov.resumenPeriodo.cajaCierreUSD, 2000);
    assert.equal(formatearEtiquetaMes('2026-12'), 'Dic 2026');
  });

  it('mantiene caja al cierre en 0 cuando se retira en diciembre todo el saldo acumulado de meses previos', () => {
    const pagos = [
      { amount: 500, currency: 'USD', fechaCobro: '2026-10-15', createdAt: '2026-12-08T10:00:00Z' },
      { amount: 1002, currency: 'USD', fechaCobro: '2026-11-16', createdAt: '2026-12-08T10:00:00Z' },
    ];
    const egresos = [
      { monto: 1502, currency: 'USD', tipoDestino: 'retiro_capital', estadoPago: 'pagado', periodoMes: '2026-12', fecha: '2026-12-08' },
      { monto: 200, currency: 'USD', tipoDestino: 'sueldo_honorario', estadoPago: 'pendiente_pago', periodoMes: '2026-12', fecha: '2026-12-08' },
    ];

    const dic = calcularBalanceContable(pagos, egresos, '2026-12', '2026-12');
    assert.equal(dic.resumenPeriodo.cajaInicialUSD, 1502);
    assert.equal(dic.resumenPeriodo.cajaNetaUSD, -1502);
    assert.equal(dic.resumenPeriodo.cajaCierreUSD, 0);
    assert.equal(dic.cajaGlobalActual.cajaCierreUSD, 0);
    assert.equal(dic.cobrosDelPeriodo.length, 0);
    assert.equal(dic.compromisosTotalesPendientesUSD, 200);

    const nov = calcularBalanceContable(pagos, egresos, '2026-11', '2026-12');
    assert.equal(nov.cobrosDelPeriodo.length, 1);
    assert.equal(nov.cobrosDelPeriodo[0].fechaEfectiva, '2026-11-16');
    assert.equal(convertirAMonedaContrato(600000, 'ARS', 'USD', 1200), 500);
    assert.equal(convertirAMonedaContrato(500, 'USD', 'ARS', 1200), 600000);
  });
});
