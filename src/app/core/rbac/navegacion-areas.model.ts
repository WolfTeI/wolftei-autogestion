import {
  AreaCodigo,
  CATALOGO_AREAS,
  CATALOGO_DEPARTAMENTOS,
  DepartamentoCodigo,
  UsuarioSistema,
} from './organizacion.model';
import { puedeVerArea, puedeVerDepartamento } from './politica-acceso.util';
import { obtenerTemaDepartamento } from '../theme/departamento-theme.model';

export interface NodoAreaMenu {
  readonly id: AreaCodigo;
  readonly departamentoId: DepartamentoCodigo;
  readonly nombre: string;
  readonly icono: string;
  readonly ruta: string;
  readonly resumen: string;
}

export interface NodoDepartamentoMenu {
  readonly id: DepartamentoCodigo;
  readonly nombre: string;
  readonly descripcion: string;
  readonly icono: string;
  readonly accent: string;
  readonly secondary: string;
  readonly etiquetaEstetica: string;
  readonly areas: readonly NodoAreaMenu[];
}

const ICONOS_POR_AREA: Record<AreaCodigo, string> = {
  DIR_GRAL: 'shield',
  LEG_COMP: 'gavel',
  COM_MKT: 'campaign',
  COM_VTA: 'point_of_sale',
  DES_ARQ: 'architecture',
  DES_DEV: 'terminal',
  DES_IMP: 'support_agent',
  ADM_FAC: 'receipt_long',
  ADM_PAG: 'shopping_cart_checkout',
  ADM_CON: 'account_balance',
  RH_SEL: 'person_add',
  RH_LIQ: 'badge',
  RH_CAP: 'school',
};

const RESUMEN_POR_AREA: Record<AreaCodigo, string> = {
  DIR_GRAL: 'Tablero ejecutivo transversal, estructura organizacional e histórico global.',
  LEG_COMP: 'Expedientes cerrados, contratos, garantías y cumplimiento normativo.',
  COM_MKT: 'Mensajes web entrantes, apps en tiendas y difusión digital de WolfTeI.',
  COM_VTA: 'Pipeline de presupuestos, cartera de clientes y seguimiento de cierres.',
  DES_ARQ: 'Informes técnicos diagnósticos, especificaciones y análisis de alcance.',
  DES_DEV: 'Sprints ágiles, tablero Kanban técnico, programación y pruebas QA.',
  DES_IMP: 'Implementaciones en cliente, entregas, soporte técnico y mesa de ayuda.',
  ADM_FAC: 'Emisión de recibos, seguimiento de cobranzas y conciliación de pagos.',
  ADM_PAG: 'Control de gastos operativos, egresos y compras de infraestructura.',
  ADM_CON: 'Balance consolidado, configuración fiscal y exportaciones contables.',
  RH_SEL: 'Altas de personal, perfiles de ingreso y asignaciones por área.',
  RH_LIQ: 'Agenda de equipo, asistencia y seguimiento operativo.',
  RH_CAP: 'Documentación interna, guías técnicas y onboarding de roles.',
};

/** Construye el árbol de navegación Departamento -> Área visible para un usuario dado. */
export function construirMenuOrganizacional(
  usuario: UsuarioSistema | null | undefined
): readonly NodoDepartamentoMenu[] {
  if (!usuario || !usuario.activo) return [];

  const salida: NodoDepartamentoMenu[] = [];

  for (const depto of CATALOGO_DEPARTAMENTOS) {
    if (!puedeVerDepartamento(usuario, depto.id)) continue;

    const areasVisibles = CATALOGO_AREAS.filter(
      (a) => a.departamentoId === depto.id && puedeVerArea(usuario, depto.id, a.id)
    ).map<NodoAreaMenu>((a) => ({
      id: a.id,
      departamentoId: depto.id,
      nombre: a.nombre,
      icono: ICONOS_POR_AREA[a.id],
      ruta: `/dashboard/area/${depto.id}/${a.id}`,
      resumen: RESUMEN_POR_AREA[a.id],
    }));

    if (areasVisibles.length === 0) continue;
    const tema = obtenerTemaDepartamento(depto.id);

    salida.push({
      id: depto.id,
      nombre: depto.nombre,
      descripcion: depto.descripcion,
      icono: tema.icono,
      accent: tema.accent,
      secondary: tema.secondary,
      etiquetaEstetica: tema.etiquetaEstetica,
      areas: areasVisibles,
    });
  }

  return salida;
}
