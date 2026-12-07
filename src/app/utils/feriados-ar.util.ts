/**
 * Motor matemático offline de feriados nacionales de Argentina (Ley 27.399),
 * Pascua/Carnaval (algoritmo gregoriano Computus) y festividades clave.
 * Garantiza funcionamiento 100% independiente sin requerir conexión ni servicios externos.
 */

export type TipoFeriado = 'feriado' | 'puente' | 'festividad';

export interface FeriadoFecha {
  fecha: string; // YYYY-MM-DD
  nombre: string;
  tipo: TipoFeriado;
  origen: 'offline' | 'oficial';
}

/** Formatea una fecha local como YYYY-MM-DD. */
function isoLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Suma días a una fecha local devolviendo un nuevo Date. */
function sumarDias(base: Date, delta: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
}

/**
 * Calcula la fecha exacta del Domingo de Pascua para cualquier año gregoriano (algoritmo de Butcher/Meeus).
 */
function calcularDomingoPascua(anio: number): Date {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31); // 3=Marzo, 4=Abril
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(anio, mes - 1, dia);
}

/**
 * Aplica la regla de traslado de la Ley 27.399 de Argentina:
 * Martes o miércoles -> lunes anterior; jueves o viernes -> lunes siguiente.
 */
function aplicarTrasladoLey27399(anio: number, mes1a12: number, dia: number): string {
  const base = new Date(anio, mes1a12 - 1, dia);
  const dow = base.getDay(); // 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
  if (dow === 2) return isoLocal(sumarDias(base, -1));
  if (dow === 3) return isoLocal(sumarDias(base, -2));
  if (dow === 4) return isoLocal(sumarDias(base, 4));
  if (dow === 5) return isoLocal(sumarDias(base, 3));
  return isoLocal(base);
}

/**
 * Genera el listado base offline de feriados nacionales de Argentina y festividades para un año dado.
 */
export function calcularFeriadosArgentinaOffline(anio: number): FeriadoFecha[] {
  const f = (m: number, d: number) =>
    `${anio}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const pascua = calcularDomingoPascua(anio);
  const carnavalLun = isoLocal(sumarDias(pascua, -48));
  const carnavalMar = isoLocal(sumarDias(pascua, -47));
  const juevesSanto = isoLocal(sumarDias(pascua, -3));
  const viernesSanto = isoLocal(sumarDias(pascua, -2));

  // Día 256 del año (Día del Programador)
  const diaProgramador = isoLocal(new Date(anio, 0, 256));

  return [
    // Inamovibles
    { fecha: f(1, 1), nombre: 'Año Nuevo', tipo: 'feriado', origen: 'offline' },
    { fecha: carnavalLun, nombre: 'Carnaval (Lunes)', tipo: 'feriado', origen: 'offline' },
    { fecha: carnavalMar, nombre: 'Carnaval (Martes)', tipo: 'feriado', origen: 'offline' },
    { fecha: f(3, 24), nombre: 'Día de la Memoria por la Verdad y la Justicia', tipo: 'feriado', origen: 'offline' },
    { fecha: juevesSanto, nombre: 'Jueves Santo (No laborable)', tipo: 'festividad', origen: 'offline' },
    { fecha: viernesSanto, nombre: 'Viernes Santo', tipo: 'feriado', origen: 'offline' },
    { fecha: f(4, 2), nombre: 'Día del Veterano y Caídos en Malvinas', tipo: 'feriado', origen: 'offline' },
    { fecha: f(5, 1), nombre: 'Día del Trabajador', tipo: 'feriado', origen: 'offline' },
    { fecha: f(5, 25), nombre: 'Día de la Revolución de Mayo', tipo: 'feriado', origen: 'offline' },
    { fecha: f(6, 20), nombre: 'Paso a la Inmortalidad del Gral. Belgrano', tipo: 'feriado', origen: 'offline' },
    { fecha: f(7, 9), nombre: 'Día de la Independencia', tipo: 'feriado', origen: 'offline' },
    { fecha: f(12, 8), nombre: 'Inmaculada Concepción de María', tipo: 'feriado', origen: 'offline' },
    { fecha: f(12, 25), nombre: 'Navidad', tipo: 'feriado', origen: 'offline' },

    // Trasladables (Ley 27.399)
    {
      fecha: aplicarTrasladoLey27399(anio, 6, 17),
      nombre: 'Paso a la Inmortalidad del Gral. Güemes',
      tipo: 'feriado',
      origen: 'offline',
    },
    {
      fecha: aplicarTrasladoLey27399(anio, 8, 17),
      nombre: 'Paso a la Inmortalidad del Gral. San Martín',
      tipo: 'feriado',
      origen: 'offline',
    },
    {
      fecha: aplicarTrasladoLey27399(anio, 10, 12),
      nombre: 'Día del Respeto a la Diversidad Cultural',
      tipo: 'feriado',
      origen: 'offline',
    },
    {
      fecha: aplicarTrasladoLey27399(anio, 11, 20),
      nombre: 'Día de la Soberanía Nacional',
      tipo: 'feriado',
      origen: 'offline',
    },

    // Festividades útiles para agenda comercial / dev
    { fecha: diaProgramador, nombre: 'Día del Programador', tipo: 'festividad', origen: 'offline' },
    { fecha: f(9, 21), nombre: 'Día de la Primavera / Estudiante', tipo: 'festividad', origen: 'offline' },
    { fecha: f(12, 24), nombre: 'Nochebuena', tipo: 'festividad', origen: 'offline' },
    { fecha: f(12, 31), nombre: 'Víspera de Año Nuevo', tipo: 'festividad', origen: 'offline' },
  ];
}

/**
 * Fusiona los feriados oficiales devueltos por API abierta (incluyendo puentes/turísticos decretados)
 * con las festividades locales sin duplicar fechas.
 */
export function fusionarFeriadosConOficiales(
  offline: FeriadoFecha[],
  oficiales: Array<{ fecha: string; nombre: string; tipo?: string }>
): FeriadoFecha[] {
  if (!oficiales || oficiales.length === 0) return offline;

  const mapa = new Map<string, FeriadoFecha>();
  // Conservar festividades culturales locales que las APIs de feriados nacionales no traen
  for (const item of offline) {
    if (item.tipo === 'festividad') {
      mapa.set(`${item.fecha}_${item.nombre.slice(0, 12)}`, item);
    }
  }

  for (const ofi of oficiales) {
    if (!ofi.fecha || ofi.fecha.length !== 10) continue;
    const tipoNorm: TipoFeriado =
      ofi.tipo?.toLowerCase().includes('puente') || ofi.tipo?.toLowerCase().includes('turist')
        ? 'puente'
        : 'feriado';

    mapa.set(`${ofi.fecha}_${ofi.nombre.slice(0, 12)}`, {
      fecha: ofi.fecha,
      nombre: ofi.nombre,
      tipo: tipoNorm,
      origen: 'oficial',
    });
  }

  return Array.from(mapa.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
}
