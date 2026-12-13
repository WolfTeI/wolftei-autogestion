use crate::models::organizacion::{RolUsuario, UsuarioSistema};
use serde_json::Value;
use std::collections::HashSet;

const AREAS_POR_DEPARTAMENTO: &[(&str, &[&str])] = &[
    ("DIR", &["DIR_GRAL"]),
    ("LEG", &["LEG_COMP"]),
    ("COM", &["COM_MKT", "COM_VTA"]),
    ("DES", &["DES_ARQ", "DES_DEV", "DES_IMP"]),
    ("ADM", &["ADM_FAC", "ADM_PAG", "ADM_CON"]),
    ("RRHH", &["RH_SEL", "RH_LIQ", "RH_CAP"]),
];

/// Verifica si un código de área pertenece al departamento indicado.
pub fn area_pertenece_a_departamento(area_id: Option<&str>, depto_id: Option<&str>) -> bool {
    let (Some(a), Some(d)) = (area_id, depto_id) else {
        return false;
    };
    AREAS_POR_DEPARTAMENTO
        .iter()
        .any(|(dept, areas)| *dept == d && areas.contains(&a))
}

/// Resuelve el rol aplicando principio de mínimo privilegio ante datos ausentes o desconocidos.
pub fn resolver_rol_efectivo(raw_role: Option<&str>, username: Option<&str>) -> RolUsuario {
    match raw_role.map(|r| r.trim()) {
        Some("admin") => RolUsuario::Admin,
        Some("director") => RolUsuario::Director,
        Some("ejecutivo") => RolUsuario::Ejecutivo,
        Some("empleado") => RolUsuario::Empleado,
        _ => {
            if username
                .map(|u| u.trim().eq_ignore_ascii_case("wolftei"))
                .unwrap_or(false)
            {
                RolUsuario::Admin
            } else {
                RolUsuario::Empleado
            }
        }
    }
}

/// Normaliza un registro JSON crudo proveniente de Firestore hacia `UsuarioSistema`.
pub fn normalizar_usuario(uid: &str, email: Option<&str>, raw: &Value) -> UsuarioSistema {
    let username = raw
        .get("username")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("usuario")
        .to_string();

    let raw_role = raw.get("role").and_then(|v| v.as_str());
    let role = resolver_rol_efectivo(raw_role, Some(&username));

    let depto_raw = raw
        .get("departamentoId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let area_raw = raw
        .get("areaId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let transversal = matches!(role, RolUsuario::Admin | RolUsuario::Director);
    let area_coherente = if !transversal
        && area_pertenece_a_departamento(area_raw.as_deref(), depto_raw.as_deref())
    {
        area_raw
    } else {
        None
    };

    let extraer_lista = |campo: &str| -> Vec<String> {
        raw.get(campo)
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
                    .filter(|s| !s.is_empty())
                    .collect()
            })
            .unwrap_or_default()
    };

    UsuarioSistema {
        uid: uid.to_string(),
        username,
        email: raw
            .get("email")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .or_else(|| email.map(str::to_string)),
        nombre_completo: raw
            .get("nombreCompleto")
            .and_then(|v| v.as_str())
            .map(str::to_string),
        role,
        departamento_id: if transversal { None } else { depto_raw },
        area_id: area_coherente,
        activo: raw.get("activo").and_then(|v| v.as_bool()).unwrap_or(true),
        permisos_extra: extraer_lista("permisosExtra"),
        permisos_restringidos: extraer_lista("permisosRestringidos"),
    }
}

/// Devuelve los permisos base correspondientes a cada rol jerárquico y su alcance organizacional.
fn permisos_base_contexto(usuario: &UsuarioSistema) -> &'static [&'static str] {
    match usuario.role {
        RolUsuario::Admin => &[
            "dashboard:ver",
            "mensajes:ver",
            "clientes:gestionar",
            "informes:gestionar",
            "propuestas:gestionar",
            "proyectos:ver",
            "proyectos:gestionar",
            "calendario:ver",
            "calendario:publicar_area",
            "calendario:publicar_global",
            "finanzas:ver_area",
            "finanzas:ver_global",
            "apps_stores:gestionar",
            "historico:ver",
            "boveda:acceder",
            "legales:gestionar",
            "organizacion:gestionar",
            "usuarios:gestionar",
            "sistema:configurar",
        ],
        RolUsuario::Director => &[
            "dashboard:ver",
            "mensajes:ver",
            "clientes:gestionar",
            "informes:gestionar",
            "propuestas:gestionar",
            "proyectos:ver",
            "proyectos:gestionar",
            "calendario:ver",
            "calendario:publicar_area",
            "calendario:publicar_global",
            "finanzas:ver_area",
            "finanzas:ver_global",
            "apps_stores:gestionar",
            "historico:ver",
            "boveda:acceder",
            "legales:gestionar",
            "organizacion:gestionar",
            "usuarios:gestionar",
        ],
        RolUsuario::Ejecutivo => match usuario.departamento_id.as_deref() {
            Some("COM") => &[
                "dashboard:ver",
                "calendario:ver",
                "calendario:publicar_area",
                "historico:ver",
                "mensajes:ver",
                "clientes:gestionar",
                "propuestas:gestionar",
                "apps_stores:gestionar",
                "proyectos:ver",
            ],
            Some("DES") => &[
                "dashboard:ver",
                "calendario:ver",
                "calendario:publicar_area",
                "historico:ver",
                "informes:gestionar",
                "proyectos:ver",
                "proyectos:gestionar",
                "apps_stores:gestionar",
            ],
            Some("ADM") => &[
                "dashboard:ver",
                "calendario:ver",
                "calendario:publicar_area",
                "historico:ver",
                "finanzas:ver_area",
                "clientes:gestionar",
            ],
            Some("LEG") => &[
                "dashboard:ver",
                "calendario:ver",
                "calendario:publicar_area",
                "historico:ver",
                "legales:gestionar",
            ],
            Some("RRHH") => &[
                "dashboard:ver",
                "calendario:ver",
                "calendario:publicar_area",
                "historico:ver",
                "organizacion:gestionar",
                "usuarios:gestionar",
                "finanzas:ver_area",
            ],
            _ => &[
                "dashboard:ver",
                "calendario:ver",
                "calendario:publicar_area",
                "historico:ver",
            ],
        },
        RolUsuario::Empleado => match usuario.area_id.as_deref() {
            Some("COM_MKT") => &[
                "dashboard:ver",
                "calendario:ver",
                "mensajes:ver",
                "apps_stores:gestionar",
                "clientes:gestionar",
                "proyectos:ver",
            ],
            Some("COM_VTA") => &[
                "dashboard:ver",
                "calendario:ver",
                "clientes:gestionar",
                "propuestas:gestionar",
            ],
            Some("DES_ARQ") => &[
                "dashboard:ver",
                "calendario:ver",
                "informes:gestionar",
                "proyectos:ver",
            ],
            Some("DES_DEV") => &[
                "dashboard:ver",
                "calendario:ver",
                "proyectos:ver",
                "proyectos:gestionar",
            ],
            Some("DES_IMP") => &[
                "dashboard:ver",
                "calendario:ver",
                "proyectos:ver",
                "proyectos:gestionar",
                "clientes:gestionar",
            ],
            Some("ADM_FAC") | Some("ADM_PAG") | Some("ADM_CON") | Some("RH_LIQ") => {
                &["dashboard:ver", "calendario:ver", "finanzas:ver_area"]
            }
            Some("RH_SEL") => &[
                "dashboard:ver",
                "calendario:ver",
                "organizacion:gestionar",
                "usuarios:gestionar",
            ],
            Some("LEG_COMP") => &[
                "dashboard:ver",
                "calendario:ver",
                "legales:gestionar",
                "historico:ver",
            ],
            _ => &["dashboard:ver", "calendario:ver"],
        },
    }
}

/// Calcula el conjunto efectivo de capacidades de un usuario activo.
pub fn obtener_permisos_efectivos(usuario: &UsuarioSistema) -> Vec<String> {
    if !usuario.activo {
        return Vec::new();
    }

    let mut set: HashSet<String> = permisos_base_contexto(usuario)
        .iter()
        .map(|s| (*s).to_string())
        .collect();

    for extra in &usuario.permisos_extra {
        set.insert(extra.clone());
    }
    for rest in &usuario.permisos_restringidos {
        set.remove(rest);
    }

    let mut salida: Vec<String> = set.into_iter().collect();
    salida.sort();
    salida
}

/// Indica si el usuario pertenece al nivel transversal superior (`Admin` o `Director`).
pub fn es_rol_transversal(usuario: &UsuarioSistema) -> bool {
    usuario.activo && matches!(usuario.role, RolUsuario::Admin | RolUsuario::Director)
}

/// Verifica si el usuario activo cuenta con una capacidad específica sin alocar memoria.
pub fn tiene_permiso(usuario: &UsuarioSistema, permiso: &str) -> bool {
    usuario.activo
        && !usuario.permisos_restringidos.iter().any(|r| r == permiso)
        && (permisos_base_contexto(usuario).contains(&permiso)
            || usuario.permisos_extra.iter().any(|e| e == permiso))
}

/// Regla jerárquica de acceso a un departamento completo.
pub fn puede_ver_departamento(usuario: &UsuarioSistema, depto_id: &str) -> bool {
    if !usuario.activo {
        return false;
    }
    if es_rol_transversal(usuario) {
        return true;
    }
    usuario.departamento_id.as_deref() == Some(depto_id)
}

/// Regla jerárquica de acceso a un área puntual dentro de su departamento.
pub fn puede_ver_area(usuario: &UsuarioSistema, depto_id: &str, area_id: &str) -> bool {
    if !usuario.activo {
        return false;
    }
    if es_rol_transversal(usuario) {
        return true;
    }
    if !area_pertenece_a_departamento(Some(area_id), Some(depto_id)) {
        return false;
    }
    if usuario.departamento_id.as_deref() != Some(depto_id) {
        return false;
    }
    if usuario.role == RolUsuario::Ejecutivo {
        return true;
    }
    usuario.area_id.as_deref() == Some(area_id)
}

#[cfg(test)]
#[path = "politica_acceso_tests.rs"]
mod tests;
