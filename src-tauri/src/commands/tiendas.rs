use crate::core::estado_backend::BackendState;
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::core::tiendas_core::{preparar_app_store, preparar_settings_global};
use crate::database::firestore_rest::{
    actualizar_campos, crear_documento, eliminar_documento, guardar_documento_id,
    listar_coleccion, obtener_documento,
};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_APPS: &str = "apps_stores://actualizadas";
const EVENTO_SETTINGS: &str = "settings://actualizado";

/// Lista las aplicaciones publicadas en Google Play / Microsoft Store desde Rust.
#[tauri::command]
pub async fn listar_apps_stores_backend(
    state: State<'_, BackendState>,
) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "apps_stores:gestionar") {
        return Err("No tenés permiso para consultar Apps & Tiendas.".to_string());
    }

    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, "apps_stores").await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Registra una nueva aplicación en el catálogo `apps_stores` desde Rust.
#[tauri::command]
pub async fn crear_app_store_backend(
    app_data: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<String, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "apps_stores:gestionar") {
        return Err("No tenés permiso para registrar aplicaciones.".to_string());
    }

    let payload = preparar_app_store(app_data, true)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "apps_stores", &payload).await?;
    let _ = app.emit(EVENTO_APPS, ());
    Ok(creado["id"].as_str().unwrap_or("").to_string())
}

/// Actualiza métricas o ficha de una app existente en `apps_stores`.
#[tauri::command]
pub async fn actualizar_app_store_backend(
    id: String,
    patch: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "apps_stores:gestionar") {
        return Err("No tenés permiso para actualizar aplicaciones.".to_string());
    }

    let limpio = preparar_app_store(patch, false)?;
    actualizar_campos(&ctx.project_id, &ctx.id_token, "apps_stores", &id, &limpio).await?;
    let _ = app.emit(EVENTO_APPS, ());
    Ok(())
}

/// Elimina una aplicación del catálogo `apps_stores`.
#[tauri::command]
pub async fn eliminar_app_store_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "apps_stores:gestionar") {
        return Err("No tenés permiso para eliminar aplicaciones.".to_string());
    }

    eliminar_documento(&ctx.project_id, &ctx.id_token, "apps_stores", &id).await?;
    let _ = app.emit(EVENTO_APPS, ());
    Ok(())
}

/// Lee la configuración global promocional (`/settings/global`) desde Rust.
#[tauri::command]
pub async fn obtener_settings_global_backend(
    state: State<'_, BackendState>,
) -> Result<Option<Value>, String> {
    let ctx = state.requerir_sesion()?;
    obtener_documento(&ctx.project_id, &ctx.id_token, "settings", "global").await
}

/// Guarda la configuración global promocional validando rango de descuento y permisos.
#[tauri::command]
pub async fn actualizar_settings_global_backend(
    settings: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "propuestas:gestionar") {
        return Err("No tenés permiso para editar la configuración promocional.".to_string());
    }

    let limpio = preparar_settings_global(&settings)?;
    guardar_documento_id(&ctx.project_id, &ctx.id_token, "settings", "global", &limpio).await?;
    let _ = app.emit(EVENTO_SETTINGS, ());
    Ok(json!({ "message": "Settings actualizados en backend", "data": limpio }))
}
