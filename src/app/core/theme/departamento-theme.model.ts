import { AreaCodigo, DepartamentoCodigo } from '../rbac/organizacion.model';

/**
 * Configuración visual y psicológica de identidad por Departamento.
 * Permite que cada área operativa se sienta como un entorno dedicado e identificable de un vistazo.
 */
export interface DepartamentoTemaConfig {
  readonly id: DepartamentoCodigo;
  readonly nombreCorto: string;
  readonly etiquetaEstetica: string;
  readonly claseCss: string;
  readonly icono: string;
  readonly accent: string;
  readonly secondary: string;
  readonly dangerAccent: string;
  readonly glow: string;
  readonly bgCanvas: string;
  readonly surfaceSidebar: string;
  readonly surfaceToolbar: string;
  readonly borderAccent: string;
  readonly textAccent: string;
  readonly esCyberpunk?: boolean;
}

/**
 * Paleta oficial por Departamento para WolfTeI Autogestión (6 colores claramente diferenciados):
 * - DIR: Comando Ejecutivo (Azul Eléctrico #3b82f6 + Índigo #6366f1)
 * - LEG: Rigor Institucional (Rojo Carmesí #e11d48 + Titanio #cbd5e1)
 * - COM: Tracción Comercial (Naranja Ámbar #ff7a18 + Cobalto #38bdf8)
 * - DES: Cyberpunk / Hacker (Verde Neón #00ff9c + Cian Neón #00e5ff + Glitch Magenta)
 * - ADM: Solvencia Financiera (Dorado Oro #eab308 + Ámbar Cálido #f59e0b)
 * - RRHH: Cultura & Personas (Violeta Orquídea #a855f7 + Magenta Suave #e879f9)
 */
export const TEMAS_DEPARTAMENTO: Record<DepartamentoCodigo, DepartamentoTemaConfig> = {
  DIR: {
    id: 'DIR',
    nombreCorto: 'Dirección',
    etiquetaEstetica: 'COMANDO GLOBAL',
    claseCss: 'dept-theme-dir',
    icono: 'shield',
    accent: '#3b82f6',
    secondary: '#93c5fd',
    dangerAccent: '#f43f5e',
    glow: 'rgba(59, 130, 246, 0.24)',
    bgCanvas: '#070b14',
    surfaceSidebar: '#0e1526',
    surfaceToolbar: '#111a2e',
    borderAccent: 'rgba(59, 130, 246, 0.42)',
    textAccent: '#93c5fd',
  },
  COM: {
    id: 'COM',
    nombreCorto: 'Comercial',
    etiquetaEstetica: 'TRACCIÓN & CIERRE',
    claseCss: 'dept-theme-com',
    icono: 'trending_up',
    accent: '#ff7a18',
    secondary: '#38bdf8',
    dangerAccent: '#ef4444',
    glow: 'rgba(255, 122, 24, 0.24)',
    bgCanvas: '#0d0b14',
    surfaceSidebar: '#171322',
    surfaceToolbar: '#1c1729',
    borderAccent: 'rgba(255, 122, 24, 0.42)',
    textAccent: '#ffb26b',
  },
  DES: {
    id: 'DES',
    nombreCorto: 'Desarrollo & Soporte',
    etiquetaEstetica: 'CYBERPUNK // TERMINAL HUD',
    claseCss: 'dept-theme-des',
    icono: 'terminal',
    accent: '#00ff9c',
    secondary: '#00e5ff',
    dangerAccent: '#ff2a85',
    glow: 'rgba(0, 255, 156, 0.24)',
    bgCanvas: '#05090e',
    surfaceSidebar: '#081018',
    surfaceToolbar: '#0a141f',
    borderAccent: 'rgba(0, 255, 156, 0.40)',
    textAccent: '#5bffbe',
    esCyberpunk: true,
  },
  ADM: {
    id: 'ADM',
    nombreCorto: 'Finanzas & Admin',
    etiquetaEstetica: 'SOLVENCIA & BALANCE',
    claseCss: 'dept-theme-adm',
    icono: 'account_balance',
    accent: '#eab308',
    secondary: '#fde047',
    dangerAccent: '#f97316',
    glow: 'rgba(234, 179, 8, 0.22)',
    bgCanvas: '#110f07',
    surfaceSidebar: '#1b180c',
    surfaceToolbar: '#221e0f',
    borderAccent: 'rgba(234, 179, 8, 0.42)',
    textAccent: '#fde047',
  },
  LEG: {
    id: 'LEG',
    nombreCorto: 'Legales',
    etiquetaEstetica: 'COMPLIANCE & CONTRATOS',
    claseCss: 'dept-theme-leg',
    icono: 'gavel',
    accent: '#e11d48',
    secondary: '#cbd5e1',
    dangerAccent: '#fb7185',
    glow: 'rgba(225, 29, 72, 0.22)',
    bgCanvas: '#11090d',
    surfaceSidebar: '#1d1016',
    surfaceToolbar: '#24131b',
    borderAccent: 'rgba(225, 29, 72, 0.40)',
    textAccent: '#fda4af',
  },
  RRHH: {
    id: 'RRHH',
    nombreCorto: 'Recursos Humanos',
    etiquetaEstetica: 'CULTURA & TALENTO',
    claseCss: 'dept-theme-rrhh',
    icono: 'groups',
    accent: '#a855f7',
    secondary: '#e879f9',
    dangerAccent: '#f43f5e',
    glow: 'rgba(168, 85, 247, 0.24)',
    bgCanvas: '#0e0914',
    surfaceSidebar: '#171022',
    surfaceToolbar: '#1d142b',
    borderAccent: 'rgba(168, 85, 247, 0.42)',
    textAccent: '#d8b4fe',
  },
};

/** Resuelve el tema correspondiente a un departamento, cayendo a Dirección por defecto. */
export function obtenerTemaDepartamento(
  deptoId: DepartamentoCodigo | string | null | undefined
): DepartamentoTemaConfig {
  if (deptoId && deptoId in TEMAS_DEPARTAMENTO) {
    return TEMAS_DEPARTAMENTO[deptoId as DepartamentoCodigo];
  }
  return TEMAS_DEPARTAMENTO.DIR;
}

/** Deduce departamento y área a partir de cualquier URL del dashboard (incluidas rutas clásicas). */
export function inferirContextoDeRuta(url: string): {
  departamentoId: DepartamentoCodigo | null;
  areaId: AreaCodigo | null;
} {
  const matchArea = url.match(/\/dashboard\/area\/([A-Z]+)\/([A-Z0-9_]+)/);
  if (matchArea) {
    return {
      departamentoId: matchArea[1] as DepartamentoCodigo,
      areaId: matchArea[2] as AreaCodigo,
    };
  }

  if (url.startsWith('/dashboard/propuestas')) {
    return { departamentoId: 'COM', areaId: 'COM_VTA' };
  }
  if (url.startsWith('/dashboard/clientes')) {
    return { departamentoId: 'COM', areaId: 'COM_VTA' };
  }
  if (url.startsWith('/dashboard/contacts') || url.startsWith('/dashboard/apps-stores')) {
    return { departamentoId: 'COM', areaId: 'COM_MKT' };
  }
  if (url.startsWith('/dashboard/informes')) {
    return { departamentoId: 'DES', areaId: 'DES_ARQ' };
  }
  if (url.startsWith('/dashboard/proyectos')) {
    return { departamentoId: 'DES', areaId: 'DES_DEV' };
  }
  if (url.startsWith('/dashboard/finanzas')) {
    return { departamentoId: 'ADM', areaId: 'ADM_FAC' };
  }
  if (url.startsWith('/dashboard/historico')) {
    return { departamentoId: 'LEG', areaId: 'LEG_COMP' };
  }
  if (url.startsWith('/dashboard/organizacion')) {
    return { departamentoId: 'DIR', areaId: 'DIR_GRAL' };
  }
  return { departamentoId: null, areaId: null };
}
