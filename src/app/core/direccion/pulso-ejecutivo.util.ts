/**
 * Motor puro de cálculo ejecutivo para WolfTeI.
 * Consolida finanzas reales (cobrado vs pendiente vs egresos), embudo operativo completo,
 * cuellos de botella accionables y semáforos departamentales.
 */

import { calcularBalanceContable, convertirAMonedaContrato } from '../finanzas/balance-mensual.util';

export interface PulsoInput {
  propuestas?: any[];
  proyectos?: any[];
  pagos?: any[];
  gastos?: any[];
  estimaciones?: any[];
  mensajes?: any[];
}

export interface EtapaEmbudo {
  id: string;
  grupo: 'preventa' | 'produccion' | 'cierre';
  label: string;
  count: number;
  color: string;
  ruta: string;
}

export interface AlertaCuelloBotella {
  id: string;
  severidad: 'alta' | 'media' | 'info';
  departamento: string;
  titulo: string;
  detalle: string;
  ruta: string;
  ctaLabel: string;
}

export interface SemaforoDepartamento {
  codigo: 'COM' | 'DES' | 'ADM' | 'LEG' | 'RH';
  nombre: string;
  icono: string;
  color: string;
  cargaLabel: string;
  estado: 'critico' | 'atencion' | 'estable';
  ruta: string;
}

export interface PulsoEjecutivo {
  cobradoUSD: number;
  cobradoARS: number;
  gastosUSD: number;
  gastosARS: number;
  netoUSD: number;
  netoARS: number;
  pendienteCobroUSD: number;
  pendienteCobroARS: number;
  tasaConversion: number;
  propuestasTotales: number;
  propuestasAceptadas: number;
  proyectosActivos: number;
  clientesUnicos: number;
  embudoEtapas: EtapaEmbudo[];
  alertasCuelloBotella: AlertaCuelloBotella[];
  semaforosDepartamentos: SemaforoDepartamento[];
}

export function calcularPulsoEjecutivo(input: PulsoInput): PulsoEjecutivo {
  const propuestas = input.propuestas ?? [];
  const proyectos = input.proyectos ?? [];
  const pagos = input.pagos ?? [];
  const gastos = input.gastos ?? [];
  const estimaciones = input.estimaciones ?? [];
  const mensajes = input.mensajes ?? [];

  const bal = calcularBalanceContable(pagos, gastos, 'todos').cajaGlobalActual;
  const cobradoUSD = bal.ingresosUSD;
  const cobradoARS = bal.ingresosARS;
  const gastosUSD = bal.opexUSD + bal.sueldosUSD + bal.capexUSD + bal.retirosCapitalUSD;
  const gastosARS = bal.opexARS + bal.sueldosARS + bal.capexARS + bal.retirosCapitalARS;

  const pagosPorPropuesta = new Map<string, any[]>();
  for (const pg of pagos) {
    const pid = pg?.propuestaId;
    if (!pid) continue;
    let lista = pagosPorPropuesta.get(pid);
    if (!lista) {
      lista = [];
      pagosPorPropuesta.set(pid, lista);
    }
    lista.push(pg);
  }

  let propuestasAceptadas = 0;
  let propuestasVigentes = 0;
  let cntNeg = 0;
  let cntVistas = 0;
  let pendienteCobroUSD = 0;
  let pendienteCobroARS = 0;

  for (const prop of propuestas) {
    const st = prop?.status;
    if (st !== 'cancelado') propuestasVigentes++;
    if (!st || st === 'borrador' || st === 'enviado' || st === 'visto') cntNeg++;
    if (st === 'visto') cntVistas++;

    if (st === 'aceptado' || st === 'en_desarrollo' || st === 'finalizado') {
      propuestasAceptadas++;
      const total = Number(prop?.totalAmount) || 0;
      const pgs = prop?.id ? pagosPorPropuesta.get(prop.id) : undefined;
      let pagadoProp = 0;
      if (pgs) {
        for (const pg of pgs) {
          pagadoProp += convertirAMonedaContrato(
            Number(pg?.amount) || 0,
            pg?.currency,
            prop?.currency,
            pg?.exchangeRate
          );
        }
      }
      const saldo = Math.max(0, total - pagadoProp);
      if (prop?.currency === 'ARS') pendienteCobroARS += saldo;
      else pendienteCobroUSD += saldo;
    }
  }

  const tasaConversion =
    propuestasVigentes > 0 ? Math.round((propuestasAceptadas / propuestasVigentes) * 100) : 0;

  let cntPendArq = 0;
  let cntCotVta = 0;
  for (const e of estimaciones) {
    if (e?.estado === 'pendiente_arquitectura') cntPendArq++;
    else if (e?.estado === 'cotizado_arquitectura') cntCotVta++;
  }

  let proyectosActivos = 0;
  let cntAnticipo = 0;
  let cntDes = 0;
  let cntQa = 0;
  let cntDemo = 0;
  let cntPagoFinal = 0;
  let cntEntregado = 0;
  const clientesSet = new Set<string>();

  for (const p of proyectos) {
    if (p?.clientId) clientesSet.add(p.clientId);
    const st = p?.status;
    if (st === 'archivado' || st === 'cancelado') continue;
    proyectosActivos++;
    if (st === 'esperando_anticipo' || st === 'pendiente') cntAnticipo++;
    else if (st === 'en_progreso') cntDes++;
    else if (st === 'testing') cntQa++;
    else if (st === 'demo_cliente') cntDemo++;
    else if (st === 'pago_final_pendiente') cntPagoFinal++;
    else if (st === 'entregado') cntEntregado++;
  }

  const embudoEtapas: EtapaEmbudo[] = [
    { id: 'arq', grupo: 'preventa', label: 'En Arquitectura', count: cntPendArq, color: '#00ff9c', ruta: '/dashboard/area/DES/DES_ARQ' },
    { id: 'vta_cot', grupo: 'preventa', label: 'Cotizadas (Ventas)', count: cntCotVta, color: '#ff7a18', ruta: '/dashboard/area/COM/COM_VTA' },
    { id: 'negociacion', grupo: 'preventa', label: 'Propuestas Activas', count: cntNeg, color: '#fb923c', ruta: '/dashboard/area/COM/COM_VTA' },
    { id: 'anticipo', grupo: 'produccion', label: 'Esperando Seña', count: cntAnticipo, color: '#eab308', ruta: '/dashboard/area/ADM/ADM_FAC' },
    { id: 'desarrollo', grupo: 'produccion', label: 'En Desarrollo', count: cntDes, color: '#3b82f6', ruta: '/dashboard/area/DES/DES_DEV' },
    { id: 'qa', grupo: 'produccion', label: 'QA / Testing', count: cntQa, color: '#8b5cf6', ruta: '/dashboard/area/DES/DES_DEV' },
    { id: 'demo', grupo: 'cierre', label: 'Demo con Cliente', count: cntDemo, color: '#06b6d4', ruta: '/dashboard/proyectos' },
    { id: 'pago_final', grupo: 'cierre', label: 'Cobro Final', count: cntPagoFinal, color: '#f59e0b', ruta: '/dashboard/area/ADM/ADM_FAC' },
    { id: 'entregado', grupo: 'cierre', label: 'Entregados', count: cntEntregado, color: '#10b981', ruta: '/dashboard/proyectos' },
  ];

  const alertasCuelloBotella: AlertaCuelloBotella[] = [];
  if (cntPagoFinal > 0) {
    alertasCuelloBotella.push({
      id: 'alerta_pago_final',
      severidad: 'alta',
      departamento: 'Finanzas',
      titulo: `${cntPagoFinal} proyecto(s) esperan Cobro Final para pasar a Entregado`,
      detalle: 'Ya tienen Demo aprobada; al acreditar el saldo se liberan automáticamente al Histórico y garantía 30d.',
      ruta: '/dashboard/area/ADM/ADM_FAC',
      ctaLabel: 'Ir a Cobranzas',
    });
  }
  if (cntAnticipo > 0) {
    alertasCuelloBotella.push({
      id: 'alerta_anticipo',
      severidad: 'alta',
      departamento: 'Finanzas',
      titulo: `${cntAnticipo} proyecto(s) frenados esperando Seña Inicial`,
      detalle: 'Desarrollo queda habilitado automáticamente en cuanto Administración acredita el anticipo.',
      ruta: '/dashboard/area/ADM/ADM_FAC',
      ctaLabel: 'Acreditar Señas',
    });
  }
  if (cntPendArq > 0) {
    alertasCuelloBotella.push({
      id: 'alerta_arq',
      severidad: 'media',
      departamento: 'Arquitectura',
      titulo: `${cntPendArq} relevamiento(s) de Ventas esperan cotización técnica`,
      detalle: 'Análisis y Arquitectura debe estimar módulos y horas para destrabar el cierre comercial.',
      ruta: '/dashboard/area/DES/DES_ARQ',
      ctaLabel: 'Abrir Arquitectura',
    });
  }
  if (cntVistas > 0) {
    alertasCuelloBotella.push({
      id: 'alerta_vistas',
      severidad: 'media',
      departamento: 'Ventas',
      titulo: `${cntVistas} propuesta(s) ya fueron abiertas por el cliente`,
      detalle: 'Oportunidad caliente para hacer seguimiento comercial y aplicar cierre o descuento.',
      ruta: '/dashboard/area/COM/COM_VTA',
      ctaLabel: 'Seguir en Ventas',
    });
  }
  if (mensajes.length > 0) {
    alertasCuelloBotella.push({
      id: 'alerta_leads',
      severidad: 'media',
      departamento: 'Marketing',
      titulo: `${mensajes.length} mensaje(s) web entrantes en bandeja`,
      detalle: 'Consultas desde wolftei.com.ar pendientes de lectura o derivación a Ventas.',
      ruta: '/dashboard/area/COM/COM_MKT',
      ctaLabel: 'Ver Marketing',
    });
  }

  const clientesUnicos = new Set(proyectos.map((p) => p?.clientId).filter(Boolean)).size;

  const semaforosDepartamentos: SemaforoDepartamento[] = [
    {
      codigo: 'COM',
      nombre: 'Comercial (MKT & Ventas)',
      icono: 'trending_up',
      color: '#ff7a18',
      cargaLabel: `${cntNeg} propuestas activas · ${cntVistas} vistas · ${mensajes.length} leads`,
      estado: cntVistas > 0 || cntCotVta > 0 ? 'atencion' : 'estable',
      ruta: '/dashboard/area/COM/COM_VTA',
    },
    {
      codigo: 'DES',
      nombre: 'Desarrollo y Soporte',
      icono: 'terminal',
      color: '#00ff9c',
      cargaLabel: `${cntPendArq} en Arq · ${cntDes} dev · ${cntQa} QA · ${cntDemo} demo`,
      estado: cntPendArq > 2 || cntQa > 2 ? 'atencion' : 'estable',
      ruta: '/dashboard/area/DES/DES_DEV',
    },
    {
      codigo: 'ADM',
      nombre: 'Administración y Finanzas',
      icono: 'account_balance',
      color: '#eab308',
      cargaLabel: `${cntAnticipo} señas · ${cntPagoFinal} saldos finales pendientes`,
      estado: cntAnticipo + cntPagoFinal > 0 ? 'critico' : 'estable',
      ruta: '/dashboard/area/ADM/ADM_FAC',
    },
    {
      codigo: 'LEG',
      nombre: 'Legales & Compliance',
      icono: 'gavel',
      color: '#e11d48',
      cargaLabel: `${propuestasAceptadas} contratos aceptados · ${cntEntregado} garantías activas`,
      estado: 'estable',
      ruta: '/dashboard/area/LEG/LEG_COMP',
    },
    {
      codigo: 'RH',
      nombre: 'Recursos Humanos',
      icono: 'groups',
      color: '#a855f7',
      cargaLabel: 'Estructura, agenda y capacitaciones operativas',
      estado: 'estable',
      ruta: '/dashboard/area/RH/RH_SEL',
    },
  ];

  return {
    cobradoUSD,
    cobradoARS,
    gastosUSD,
    gastosARS,
    netoUSD: cobradoUSD - gastosUSD,
    netoARS: cobradoARS - gastosARS,
    pendienteCobroUSD,
    pendienteCobroARS,
    tasaConversion,
    propuestasTotales: propuestas.length,
    propuestasAceptadas,
    proyectosActivos,
    clientesUnicos: clientesSet.size,
    embudoEtapas,
    alertasCuelloBotella,
    semaforosDepartamentos,
  };
}
