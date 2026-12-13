/**
 * Utilidades de tipado, fusión y sanitización estricta para métricas detalladas
 * incrustadas (`metricasDetalladas`) provenientes de Microsoft Partner Center o Google Play Console.
 * Garantiza seguridad OWASP A03 y compatibilidad con Firestore (sin `undefined` ni claves peligrosas).
 */

export type EsquemaMetricas = 'microsoft_store' | 'google_play';

export type FilaTablaMetrica = Record<string, string | number | boolean> | Array<string | number>;

export interface MicrosoftSummaryMetrics {
  mad?: number;
  sesiones?: number;
  duracionMediaMin?: number;
  tasaBloqueosPct?: number;
  tasaBloqueoPct?: number;
  puntuacionClasificacion?: number;
  valoracionesTotales?: number;
  adquisicionesDuracion?: number;
  distribucionVersiones?: FilaTablaMetrica[];
}

export interface MicrosoftAcquisitionsMetrics {
  vistasPagina?: number;
  instalaciones?: number;
  tasaConversionPct?: number;
  tasaExitoInstalacionPct?: number;
  canalAdquisicion?: {
    intentosInstalacion?: number;
    primerosLanzamientos?: number;
    instalacionesCorrectas?: number;
  };
  expansionGeografica?: FilaTablaMetrica[];
}

export interface MicrosoftUsageMetrics {
  madPromedio?: number;
  nuevosDispositivosMensuales?: number;
  dadPromedio?: number;
  nuevosDispositivosDiarios?: number;
  dadMadPct?: number;
  sesionesTotales?: number;
  duracionMediaMin?: number;
  duracionTotalHoras?: number;
  distribucionVersiones?: FilaTablaMetrica[];
  distribucionPaises?: FilaTablaMetrica[];
  cohorte90Dias?: FilaTablaMetrica[];
}

export interface MicrosoftHealthMetrics {
  bloqueos?: number;
  tasaBloqueosPct?: number;
  tasaBloqueoPct?: number;
  totalColgar?: number;
  dispositivosAfectados?: number;
  errores?: FilaTablaMetrica[];
  versionPaquete?: FilaTablaMetrica[];
  erroresGeograficos?: FilaTablaMetrica[];
}

export interface MicrosoftReviewsMetrics {
  promedio?: number;
  valoracionesTotales?: number;
  clasificacionOriginal?: number;
  clasificacionRevisada?: number;
  desgloseEstrellas?: Record<string, string>;
  resenas?: FilaTablaMetrica[];
  expansionGeografica?: FilaTablaMetrica[];
}

export interface MicrosoftPartnerMetrics {
  summary?: MicrosoftSummaryMetrics;
  acquisitions?: MicrosoftAcquisitionsMetrics;
  usage?: MicrosoftUsageMetrics;
  health?: MicrosoftHealthMetrics;
  reviews?: MicrosoftReviewsMetrics;
  highlights?: Record<string, unknown>;
  experiments?: Record<string, unknown>;
}

export interface GooglePlaySeccionMetrics {
  urlSeccion?: string;
  tituloSeccion?: string;
  descargas?: number;
  usuariosActivos?: number;
  ingresosEstimados?: number;
  calificacionPromedio?: number;
  totalResenas?: number;
  tablas?: Array<{
    titulo?: string;
    headers?: string[];
    rows?: FilaTablaMetrica[];
  }>;
}

export interface MetricasDetalladasApp {
  esquema: EsquemaMetricas;
  ultimaSincronizacion: string;
  seccionesCapturadas: string[];
  microsoft?: MicrosoftPartnerMetrics;
  google?: Record<string, GooglePlaySeccionMetrics>;
}

const CLAVES_PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_PROFUNDIDAD = 6;
const MAX_ITEMS_ARRAY = 60;
const MAX_CLAVES_OBJETO = 40;
const MAX_STRING_LEN = 320;

/**
 * Sanitiza recursivamente un valor arbitrario proveniente del JSON externo,
 * eliminando `undefined`, claves peligrosas y acotando longitudes para Firestore.
 */
function sanitizarValorSeguro(valor: unknown, profundidad = 0): unknown {
  if (profundidad > MAX_PROFUNDIDAD) return null;

  if (valor === null || valor === undefined) return undefined;
  if (typeof valor === 'boolean') return valor;

  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor >= 0 ? Math.round(valor * 100) / 100 : undefined;
  }

  if (typeof valor === 'string') {
    const limpio = valor.replace(/\u00A0/g, ' ').trim();
    return limpio ? limpio.slice(0, MAX_STRING_LEN) : undefined;
  }

  if (Array.isArray(valor)) {
    const arrLimpio = valor
      .slice(0, MAX_ITEMS_ARRAY)
      .map((item) => sanitizarValorSeguro(item, profundidad + 1))
      .filter((item) => item !== undefined);
    return arrLimpio;
  }

  if (typeof valor === 'object') {
    const objLimpio: Record<string, unknown> = {};
    let contador = 0;
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      if (contador >= MAX_CLAVES_OBJETO) break;
      const clave = String(k).trim().slice(0, 80);
      if (!clave || CLAVES_PROHIBIDAS.has(clave)) continue;

      const valorSeguro = sanitizarValorSeguro(v, profundidad + 1);
      if (valorSeguro !== undefined) {
        objLimpio[clave] = valorSeguro;
        contador++;
      }
    }
    return Object.keys(objLimpio).length > 0 ? objLimpio : undefined;
  }

  return undefined;
}

/**
 * Valida y normaliza el bloque `metricasDetalladas` garantizando el esquema
 * específico (`microsoft_store` o `google_play`) sin propiedades `undefined`.
 */
export function sanitizarMetricasDetalladas(
  raw: unknown,
  plataformaHint?: string
): MetricasDetalladasApp | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }

  const src = raw as Record<string, unknown>;
  const esquema: EsquemaMetricas =
    src['esquema'] === 'google_play' || plataformaHint === 'google_play'
      ? 'google_play'
      : 'microsoft_store';

  const seccionesRaw = Array.isArray(src['seccionesCapturadas']) ? src['seccionesCapturadas'] : [];
  const seccionesSet = new Set<string>();
  for (const s of seccionesRaw) {
    if (typeof s !== 'string') continue;
    const norm = s.trim().toLowerCase().slice(0, 40);
    if (norm) {
      seccionesSet.add(norm);
      if (seccionesSet.size >= 15) break;
    }
  }
  const seccionesCapturadas = Array.from(seccionesSet);

  const salida: MetricasDetalladasApp = {
    esquema,
    ultimaSincronizacion:
      typeof src['ultimaSincronizacion'] === 'string' && src['ultimaSincronizacion'].trim()
        ? src['ultimaSincronizacion'].trim().slice(0, 40)
        : new Date().toISOString(),
    seccionesCapturadas,
  };

  if (esquema === 'microsoft_store' && src['microsoft'] && typeof src['microsoft'] === 'object') {
    const msLimpio = sanitizarValorSeguro(src['microsoft'], 1) as MicrosoftPartnerMetrics | undefined;
    if (msLimpio) {
      salida.microsoft = msLimpio;
    }
  } else if (esquema === 'google_play' && src['google'] && typeof src['google'] === 'object') {
    const gLimpio = sanitizarValorSeguro(src['google'], 1) as
      | Record<string, GooglePlaySeccionMetrics>
      | undefined;
    if (gLimpio) {
      salida.google = gLimpio;
    }
  }

  return salida.microsoft || salida.google || seccionesCapturadas.length > 0 ? salida : undefined;
}

/**
 * Combina dos bloques `metricasDetalladas` acumulando secciones capturadas de la misma app
 * sin perder lo ya recolectado de pestañas anteriores.
 */
export function fusionarMetricasDetalladas(
  actual?: MetricasDetalladasApp,
  entrante?: MetricasDetalladasApp
): MetricasDetalladasApp | undefined {
  if (!actual) return entrante;
  if (!entrante) return actual;

  const esquema = entrante.esquema || actual.esquema;
  const seccionesCapturadas = Array.from(
    new Set([...(actual.seccionesCapturadas || []), ...(entrante.seccionesCapturadas || [])])
  );

  const resultado: MetricasDetalladasApp = {
    esquema,
    ultimaSincronizacion: entrante.ultimaSincronizacion || new Date().toISOString(),
    seccionesCapturadas,
  };

  if (esquema === 'microsoft_store') {
    resultado.microsoft = {
      ...(actual.microsoft || {}),
      ...(entrante.microsoft || {}),
    };
  } else {
    resultado.google = {
      ...(actual.google || {}),
      ...(entrante.google || {}),
    };
  }

  return resultado;
}
