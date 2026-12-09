import {
  areaPerteneceADepartamento,
  AreaCodigo,
  DepartamentoCodigo,
  obtenerAreasDeDepartamento,
  PermisoSistema,
  ROLES_VALIDOS,
  RolUsuario,
  UsuarioSistema,
} from './organizacion.model';

/** Permisos base de ejecutivos según su departamento asignado (aislamiento estricto entre departamentos). */
const PERMISOS_EJECUTIVO_POR_DEPTO: Partial<Record<DepartamentoCodigo, readonly PermisoSistema[]>> = {
  COM: ['mensajes:ver', 'clientes:gestionar', 'propuestas:gestionar', 'apps_stores:gestionar', 'proyectos:ver'],
  DES: ['informes:gestionar', 'proyectos:ver', 'proyectos:gestionar', 'apps_stores:gestionar'],
  ADM: ['finanzas:ver_area', 'clientes:gestionar'],
  LEG: ['legales:gestionar', 'historico:ver'],
  RRHH: ['organizacion:gestionar', 'usuarios:gestionar', 'finanzas:ver_area'],
};

/** Permisos base de empleados según su área puntual de trabajo (principio de mínimo privilegio). */
const PERMISOS_EMPLEADO_POR_AREA: Partial<Record<AreaCodigo, readonly PermisoSistema[]>> = {
  COM_MKT: ['mensajes:ver', 'apps_stores:gestionar', 'clientes:gestionar', 'proyectos:ver'],
  COM_VTA: ['clientes:gestionar', 'propuestas:gestionar'],
  DES_ARQ: ['informes:gestionar', 'proyectos:ver'],
  DES_DEV: ['proyectos:ver', 'proyectos:gestionar'],
  DES_IMP: ['proyectos:ver', 'proyectos:gestionar', 'clientes:gestionar'],
  ADM_FAC: ['finanzas:ver_area'],
  ADM_PAG: ['finanzas:ver_area'],
  ADM_CON: ['finanzas:ver_area'],
  RH_SEL: ['organizacion:gestionar', 'usuarios:gestionar'],
  RH_LIQ: ['finanzas:ver_area'],
  LEG_COMP: ['legales:gestionar', 'historico:ver'],
};

/**
 * Matriz declarativa de permisos base por rol (RBAC).
 * Desacopla la lógica de autorización respecto de nombres de rol hardcodeados en la UI.
 */
export const MATRIZ_PERMISOS_ROL: Record<RolUsuario, readonly PermisoSistema[]> = {
  admin: [
    'dashboard:ver',
    'mensajes:ver',
    'clientes:gestionar',
    'informes:gestionar',
    'propuestas:gestionar',
    'proyectos:ver',
    'proyectos:gestionar',
    'calendario:ver',
    'calendario:publicar_area',
    'calendario:publicar_global',
    'finanzas:ver_area',
    'finanzas:ver_global',
    'apps_stores:gestionar',
    'historico:ver',
    'boveda:acceder',
    'legales:gestionar',
    'organizacion:gestionar',
    'usuarios:gestionar',
    'sistema:configurar',
  ],
  director: [
    'dashboard:ver',
    'mensajes:ver',
    'clientes:gestionar',
    'informes:gestionar',
    'propuestas:gestionar',
    'proyectos:ver',
    'proyectos:gestionar',
    'calendario:ver',
    'calendario:publicar_area',
    'calendario:publicar_global',
    'finanzas:ver_area',
    'finanzas:ver_global',
    'apps_stores:gestionar',
    'historico:ver',
    'boveda:acceder',
    'legales:gestionar',
    'organizacion:gestionar',
    'usuarios:gestionar',
  ],
  ejecutivo: [
    'dashboard:ver',
    'calendario:ver',
    'calendario:publicar_area',
    'historico:ver',
  ],
  empleado: [
    'dashboard:ver',
    'calendario:ver',
  ],
};

/** Resuelve un rol válido aplicando principio de mínimo privilegio ante datos ausentes. */
export function resolverRolEfectivo(
  rawRole: unknown,
  username?: string | null
): RolUsuario {
  if (typeof rawRole === 'string' && (ROLES_VALIDOS as readonly string[]).includes(rawRole)) {
    return rawRole as RolUsuario;
  }

  // Compatibilidad controlada únicamente para la cuenta raíz inicial antes de migrar su doc.
  if (username && username.trim().toLowerCase() === 'wolftei') {
    return 'admin';
  }

  return 'empleado';
}

/** Construye una ficha de usuario normalizada a partir de datos crudos de Firestore. */
export function normalizarUsuarioSistema(raw: {
  uid?: string;
  username?: unknown;
  email?: unknown;
  nombreCompleto?: unknown;
  role?: unknown;
  departamentoId?: unknown;
  areaId?: unknown;
  activo?: unknown;
  permisosExtra?: unknown;
  permisosRestringidos?: unknown;
}): UsuarioSistema {
  const username =
    typeof raw.username === 'string' && raw.username.trim()
      ? raw.username.trim()
      : 'usuario';
  const role = resolverRolEfectivo(raw.role, username);
  const deptoRaw =
    typeof raw.departamentoId === 'string' && raw.departamentoId.trim()
      ? (raw.departamentoId.trim() as DepartamentoCodigo)
      : null;
  const areaRaw =
    typeof raw.areaId === 'string' && raw.areaId.trim()
      ? (raw.areaId.trim() as AreaCodigo)
      : null;

  // Coherencia organizacional: si el área no corresponde al departamento, se descarta.
  const areaCoherente =
    deptoRaw && areaRaw && areaPerteneceADepartamento(areaRaw, deptoRaw) ? areaRaw : null;

  return {
    uid: raw.uid,
    username,
    email: typeof raw.email === 'string' ? raw.email : undefined,
    nombreCompleto: typeof raw.nombreCompleto === 'string' ? raw.nombreCompleto : undefined,
    role,
    departamentoId: role === 'admin' || role === 'director' ? null : deptoRaw,
    areaId: role === 'admin' || role === 'director' ? null : areaCoherente,
    activo: raw.activo !== false,
    permisosExtra: Array.isArray(raw.permisosExtra)
      ? (raw.permisosExtra as PermisoSistema[])
      : undefined,
    permisosRestringidos: Array.isArray(raw.permisosRestringidos)
      ? (raw.permisosRestringidos as PermisoSistema[])
      : undefined,
  };
}

/** Calcula el conjunto efectivo de permisos de un usuario activo según rol, departamento y área. */
export function obtenerPermisosEfectivos(
  usuario: UsuarioSistema | null | undefined
): ReadonlySet<PermisoSistema> {
  if (!usuario || !usuario.activo) {
    return new Set<PermisoSistema>();
  }

  const base = MATRIZ_PERMISOS_ROL[usuario.role] || [];
  const conjunto = new Set<PermisoSistema>(base);

  if (usuario.role === 'ejecutivo' && usuario.departamentoId) {
    for (const p of PERMISOS_EJECUTIVO_POR_DEPTO[usuario.departamentoId] ?? []) {
      conjunto.add(p);
    }
  } else if (usuario.role === 'empleado' && usuario.areaId) {
    for (const p of PERMISOS_EMPLEADO_POR_AREA[usuario.areaId] ?? []) {
      conjunto.add(p);
    }
  }

  if (usuario.permisosExtra) {
    for (const p of usuario.permisosExtra) {
      conjunto.add(p);
    }
  }

  if (usuario.permisosRestringidos) {
    for (const p of usuario.permisosRestringidos) {
      conjunto.delete(p);
    }
  }

  return conjunto;
}

/** Indica si el usuario pertenece al nivel transversal superior (admin o director). */
export function esRolTransversal(usuario: UsuarioSistema | null | undefined): boolean {
  if (!usuario || !usuario.activo) return false;
  return usuario.role === 'admin' || usuario.role === 'director';
}

/** Evalúa si un usuario posee un permiso granular determinado. */
export function tienePermiso(
  usuario: UsuarioSistema | null | undefined,
  permiso: PermisoSistema
): boolean {
  return obtenerPermisosEfectivos(usuario).has(permiso);
}

/** Evalúa si el usuario posee al menos uno de los permisos requeridos. */
export function tieneAlgunPermiso(
  usuario: UsuarioSistema | null | undefined,
  permisos: readonly PermisoSistema[]
): boolean {
  if (permisos.length === 0) return !!usuario?.activo;
  const efectivos = obtenerPermisosEfectivos(usuario);
  return permisos.some((p) => efectivos.has(p));
}

/**
 * Regla jerárquica de visibilidad por Departamento:
 * - `admin` y `director` ven todos los departamentos.
 * - `ejecutivo` ve su departamento completo (y sus áreas hijas).
 * - `empleado` ve el departamento padre al que pertenece su área asignada.
 */
export function puedeVerDepartamento(
  usuario: UsuarioSistema | null | undefined,
  departamentoId: DepartamentoCodigo
): boolean {
  if (!usuario || !usuario.activo) return false;
  if (esRolTransversal(usuario)) return true;
  if (!usuario.departamentoId) return false;
  return usuario.departamentoId === departamentoId;
}

/**
 * Regla jerárquica de visibilidad por Área:
 * - `admin` y `director`: todas las áreas.
 * - `ejecutivo`: todas las áreas pertenecientes a su departamento (ej. Comercial ve Marketing + Ventas).
 * - `empleado`: únicamente su área asignada.
 */
export function puedeVerArea(
  usuario: UsuarioSistema | null | undefined,
  departamentoId: DepartamentoCodigo,
  areaId: AreaCodigo
): boolean {
  if (!usuario || !usuario.activo) return false;
  if (esRolTransversal(usuario)) return true;
  if (!areaPerteneceADepartamento(areaId, departamentoId)) return false;
  if (usuario.departamentoId !== departamentoId) return false;

  if (usuario.role === 'ejecutivo') {
    return true;
  }

  return usuario.areaId === areaId;
}

/**
 * Resuelve la ruta inicial dedicada al iniciar sesión según jerarquía organizacional:
 * - `admin` / `director`: `/dashboard` (panel ejecutivo transversal).
 * - `ejecutivo`: primer área de su departamento (`/dashboard/area/:depto/:area`).
 * - `empleado`: exclusivamente su workspace dedicado (`/dashboard/area/:depto/:area`).
 */
export function resolverRutaInicioUsuario(usuario: UsuarioSistema | null | undefined): string {
  if (!usuario || !usuario.activo) {
    return '/login';
  }
  if (esRolTransversal(usuario)) {
    return '/dashboard';
  }
  if (usuario.role === 'ejecutivo' && usuario.departamentoId) {
    const areas = obtenerAreasDeDepartamento(usuario.departamentoId);
    const primera = usuario.areaId && areaPerteneceADepartamento(usuario.areaId, usuario.departamentoId)
      ? usuario.areaId
      : areas[0]?.id;
    if (primera) {
      return `/dashboard/area/${usuario.departamentoId}/${primera}`;
    }
  }
  if (
    usuario.departamentoId &&
    usuario.areaId &&
    areaPerteneceADepartamento(usuario.areaId, usuario.departamentoId)
  ) {
    return `/dashboard/area/${usuario.departamentoId}/${usuario.areaId}`;
  }
  return '/dashboard/calendario';
}
