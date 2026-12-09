/**
 * Catálogo organizacional oficial y modelo base de identidad RBAC para WolfTeI Autogestión.
 * Centraliza Departamentos, Áreas, Roles y Permisos para garantizar consistencia (DRY)
 * entre reglas de negocio, guards de rutas y componentes.
 */

export type RolUsuario = 'admin' | 'director' | 'ejecutivo' | 'empleado';

export type DepartamentoCodigo = 'DIR' | 'LEG' | 'COM' | 'DES' | 'ADM' | 'RRHH';

export type AreaCodigo =
  | 'DIR_GRAL'
  | 'LEG_COMP'
  | 'COM_MKT'
  | 'COM_VTA'
  | 'DES_ARQ'
  | 'DES_DEV'
  | 'DES_IMP'
  | 'ADM_FAC'
  | 'ADM_PAG'
  | 'ADM_CON'
  | 'RH_SEL'
  | 'RH_LIQ'
  | 'RH_CAP';

export type PermisoSistema =
  | 'dashboard:ver'
  | 'mensajes:ver'
  | 'clientes:gestionar'
  | 'informes:gestionar'
  | 'propuestas:gestionar'
  | 'proyectos:ver'
  | 'proyectos:gestionar'
  | 'calendario:ver'
  | 'calendario:publicar_area'
  | 'calendario:publicar_global'
  | 'finanzas:ver_area'
  | 'finanzas:ver_global'
  | 'apps_stores:gestionar'
  | 'historico:ver'
  | 'boveda:acceder'
  | 'legales:gestionar'
  | 'organizacion:gestionar'
  | 'usuarios:gestionar'
  | 'sistema:configurar';

export interface DepartamentoCatalogo {
  readonly id: DepartamentoCodigo;
  readonly nombre: string;
  readonly descripcion: string;
}

export interface AreaCatalogo {
  readonly id: AreaCodigo;
  readonly departamentoId: DepartamentoCodigo;
  readonly nombre: string;
}

export interface UsuarioSistema {
  readonly uid?: string;
  readonly username: string;
  readonly email?: string;
  readonly nombreCompleto?: string;
  readonly role: RolUsuario;
  readonly departamentoId: DepartamentoCodigo | null;
  readonly areaId: AreaCodigo | null;
  readonly activo: boolean;
  readonly permisosExtra?: readonly PermisoSistema[];
  readonly permisosRestringidos?: readonly PermisoSistema[];
}

export const ROLES_VALIDOS: readonly RolUsuario[] = [
  'admin',
  'director',
  'ejecutivo',
  'empleado',
] as const;

export const CATALOGO_DEPARTAMENTOS: readonly DepartamentoCatalogo[] = [
  { id: 'DIR', nombre: 'Dirección', descripcion: 'Conducción general y estrategia' },
  { id: 'LEG', nombre: 'Legales', descripcion: 'Contratos, garantías y cumplimiento normativo' },
  { id: 'COM', nombre: 'Comercial', descripcion: 'Marketing y ventas consultivas' },
  { id: 'DES', nombre: 'Desarrollo y Soporte', descripcion: 'Arquitectura, programación, QA e implementación' },
  { id: 'ADM', nombre: 'Administración y Finanzas', descripcion: 'Cobranzas, compras y contabilidad' },
  { id: 'RRHH', nombre: 'Recursos Humanos', descripcion: 'Selección, liquidación y capacitación' },
] as const;

export const CATALOGO_AREAS: readonly AreaCatalogo[] = [
  { id: 'DIR_GRAL', departamentoId: 'DIR', nombre: 'Dirección General' },
  { id: 'LEG_COMP', departamentoId: 'LEG', nombre: 'Contratos, Garantías y Compliance' },
  { id: 'COM_MKT', departamentoId: 'COM', nombre: 'Marketing y Difusión' },
  { id: 'COM_VTA', departamentoId: 'COM', nombre: 'Ventas y Presupuestos' },
  { id: 'DES_ARQ', departamentoId: 'DES', nombre: 'Análisis y Arquitectura' },
  { id: 'DES_DEV', departamentoId: 'DES', nombre: 'Programación y Pruebas (QA)' },
  { id: 'DES_IMP', departamentoId: 'DES', nombre: 'Implementación y Soporte Técnico' },
  { id: 'ADM_FAC', departamentoId: 'ADM', nombre: 'Facturación y Cobranzas' },
  { id: 'ADM_PAG', departamentoId: 'ADM', nombre: 'Pagos y Compras' },
  { id: 'ADM_CON', departamentoId: 'ADM', nombre: 'Contabilidad e Impuestos' },
  { id: 'RH_SEL', departamentoId: 'RRHH', nombre: 'Selección e Ingresos' },
  { id: 'RH_LIQ', departamentoId: 'RRHH', nombre: 'Liquidación y Asistencia' },
  { id: 'RH_CAP', departamentoId: 'RRHH', nombre: 'Capacitación' },
] as const;

/** Devuelve las áreas hijas pertenecientes a un departamento. */
export function obtenerAreasDeDepartamento(
  departamentoId: DepartamentoCodigo
): readonly AreaCatalogo[] {
  return CATALOGO_AREAS.filter((area) => area.departamentoId === departamentoId);
}

/** Verifica si un área pertenece efectivamente al departamento indicado. */
export function areaPerteneceADepartamento(
  areaId: string | null | undefined,
  departamentoId: string | null | undefined
): boolean {
  if (!areaId || !departamentoId) return false;
  return CATALOGO_AREAS.some(
    (area) => area.id === areaId && area.departamentoId === departamentoId
  );
}
