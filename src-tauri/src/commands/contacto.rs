use crate::core::comercial_core::preparar_mensaje_contacto;
use crate::core::estado_backend::BackendState;
use crate::core::politica_acceso::tiene_permiso;
use crate::database::firestore_rest::{crear_documento, eliminar_documento, listar_coleccion};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_CONTACTO: &str = "contacto://actualizado";

/// Lista mensajes entrantes de contacto web ordenados descendentemente desde Rust.
#[tauri::command]
pub async fn listar_mensajes_backend(state: State<'_, BackendState>) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "mensajes:ver") {
        return Err("No tenés permiso para leer mensajes de contacto.".to_string());
    }

    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, "contacto").await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Registra un nuevo mensaje de contacto desde el entorno autenticado.
#[tauri::command]
pub async fn enviar_mensaje_backend(
    message: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    let payload = preparar_mensaje_contacto(&message)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "contacto", &payload).await?;
    let _ = app.emit(EVENTO_CONTACTO, ());
    Ok(json!({ "id": creado["id"], "message": "Mensaje enviado con éxito" }))
}

/// Elimina un mensaje web por su ID.
#[tauri::command]
pub async fn eliminar_mensaje_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "mensajes:ver") {
        return Err("No tenés permiso para eliminar mensajes.".to_string());
    }

    eliminar_documento(&ctx.project_id, &ctx.id_token, "contacto", &id).await?;
    let _ = app.emit(EVENTO_CONTACTO, ());
    Ok(json!({ "message": "Mensaje eliminado con éxito" }))
}
