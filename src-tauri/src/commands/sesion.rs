use crate::core::estado_backend::{BackendState, ContextoSesion};
use crate::core::politica_acceso::{
    es_rol_transversal, normalizar_usuario, obtener_permisos_efectivos, puede_ver_area,
    puede_ver_departamento, tiene_permiso,
};
use crate::database::firestore_rest::{consultar_igualdad, obtener_documento};
use crate::models::organizacion::SesionActivaDto;
use tauri::State;

/// Valida identidad en Firestore desde Rust, calcula la matriz de permisos RBAC y guarda la sesión en memoria.
#[tauri::command]
pub async fn sincronizar_sesion_backend(
    project_id: String,
    api_key: Option<String>,
    id_token: String,
    uid: String,
    email: Option<String>,
    username: Option<String>,
    state: State<'_, BackendState>,
) -> Result<SesionActivaDto, String> {
    if project_id.trim().is_empty() || id_token.trim().is_empty() || uid.trim().is_empty() {
        let _ = state.limpiar_sesion();
        return Err("Credenciales incompletas para sincronizar el backend.".to_string());
    }

    // 1. Búsqueda directa en `/usuarios/{uid}`
    let mut doc_usuario = obtener_documento(&project_id, &id_token, "usuarios", &uid).await?;

    // 2. Fallback controlado por email o username para cuentas anteriores a migración de ID
    if doc_usuario.is_none() {
        if let Some(ref mail) = email {
            let encontrados =
                consultar_igualdad(&project_id, &id_token, "usuarios", "email", mail).await?;
            doc_usuario = encontrados.into_iter().next();
        }
    }

    if doc_usuario.is_none() {
        if let Some(ref uname) = username {
            let encontrados =
                consultar_igualdad(&project_id, &id_token, "usuarios", "username", uname).await?;
            doc_usuario = encontrados.into_iter().next();
        }
    }

    let Some(raw_doc) = doc_usuario else {
        let _ = state.limpiar_sesion();
        return Err(
            "Acceso denegado: usuario no registrado en la lista blanca organizacional."
                .to_string(),
        );
    };

    let usuario = normalizar_usuario(&uid, email.as_deref(), &raw_doc);
    if !usuario.activo {
        let _ = state.limpiar_sesion();
        return Err("Acceso denegado: la cuenta se encuentra deshabilitada.".to_string());
    }

    let permisos = obtener_permisos_efectivos(&usuario);
    let es_transversal = es_rol_transversal(&usuario);

    let ctx = ContextoSesion {
        project_id,
        api_key: api_key.filter(|k| !k.trim().is_empty()),
        id_token,
        usuario,
        permisos,
        es_transversal,
    };

    let dto = ctx.a_dto();
    state.establecer_sesion(ctx)?;
    Ok(dto)
}

/// Devuelve la sesión activa actual verificada en el backend Rust, o `None` si expiró o no existe.
#[tauri::command]
pub fn obtener_sesion_backend(state: State<'_, BackendState>) -> Result<Option<SesionActivaDto>, String> {
    match state.requerir_sesion() {
        Ok(ctx) => Ok(Some(ctx.a_dto())),
        Err(_) => Ok(None),
    }
}

/// Limpia la sesión y el token Bearer almacenados en la memoria del backend Rust.
#[tauri::command]
pub fn cerrar_sesion_backend(state: State<'_, BackendState>) -> Result<(), String> {
    state.limpiar_sesion()
}

/// Evalúa en el backend un permiso granular y opcionalmente acceso jerárquico a departamento/área.
#[tauri::command]
pub fn evaluar_acceso_backend(
    permiso: String,
    departamento_id: Option<String>,
    area_id: Option<String>,
    state: State<'_, BackendState>,
) -> Result<bool, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, &permiso) {
        return Ok(false);
    }

    if let (Some(depto), Some(area)) = (departamento_id.as_deref(), area_id.as_deref()) {
        return Ok(puede_ver_area(&ctx.usuario, depto, area));
    }
    if let Some(depto) = departamento_id.as_deref() {
        return Ok(puede_ver_departamento(&ctx.usuario, depto));
    }

    Ok(true)
}
