import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPulsoEjecutivo } from './pulso-ejecutivo.util';

describe('Motor de Pulso Ejecutivo WolfTeI', () => {
  it('calcula flujo de caja real (cobrado, egresos, neto y saldo pendiente) separado por moneda', () => {
    const pulso = calcularPulsoEjecutivo({
      propuestas: [
        { id: 'p1', status: 'aceptado', totalAmount: 1000, currency: 'USD' },
        { id: 'p2', status: 'aceptado', totalAmount: 500000, currency: 'ARS' },
        { id: 'p3', status: 'visto', totalAmount: 800, currency: 'USD' },
      ],
      pagos: [
        { propuestaId: 'p1', amount: 500, currency: 'USD' },
        { propuestaId: 'p2', amount: 200000, currency: 'ARS' },
      ],
      gastos: [
        { monto: 100, currency: 'USD' },
        { monto: 50000, currency: 'ARS' },
      ],
    });

    assert.equal(pulso.cobradoUSD, 500);
    assert.equal(pulso.gastosUSD, 100);
    assert.equal(pulso.netoUSD, 400);
    assert.equal(pulso.pendienteCobroUSD, 500);

    assert.equal(pulso.cobradoARS, 200000);
    assert.equal(pulso.gastosARS, 50000);
    assert.equal(pulso.netoARS, 150000);
    assert.equal(pulso.pendienteCobroARS, 300000);
    assert.equal(pulso.tasaConversion, 67);
  });

  it('detecta cuellos de botella por etapa y clasifica severidad', () => {
    const pulso = calcularPulsoEjecutivo({
      proyectos: [
        { id: 'pr1', status: 'esperando_anticipo', clientId: 'c1' },
        { id: 'pr2', status: 'pago_final_pendiente', clientId: 'c2' },
        { id: 'pr3', status: 'demo_cliente', clientId: 'c3' },
        { id: 'pr4', status: 'archivado', clientId: 'c4' },
      ],
      estimaciones: [
        { id: 'e1', estado: 'pendiente_arquitectura' },
      ],
      propuestas: [{ id: 'p1', status: 'visto', totalAmount: 400 }],
      mensajes: [{ id: 'm1' }],
    });

    assert.equal(pulso.proyectosActivos, 3);
    assert.equal(pulso.alertasCuelloBotella.some((a) => a.id === 'alerta_pago_final' && a.severidad === 'alta'), true);
    assert.equal(pulso.alertasCuelloBotella.some((a) => a.id === 'alerta_anticipo' && a.severidad === 'alta'), true);
    assert.equal(pulso.alertasCuelloBotella.some((a) => a.id === 'alerta_arq'), true);
    assert.equal(pulso.alertasCuelloBotella.some((a) => a.id === 'alerta_vistas'), true);
    assert.equal(pulso.alertasCuelloBotella.some((a) => a.id === 'alerta_leads'), true);
  });
});
