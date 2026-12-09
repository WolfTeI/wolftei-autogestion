use crate::core::comercial_core::preparar_nueva_propuesta;
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::tiene_permiso;
use crate::database::firestore_rest::{
    actualizar_campos, consultar_igualdad, crear_documento, eliminar_documento, listar_coleccion,
    obtener_documento,
};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_PROPUESTAS: &str = "propuestas://actualizadas";
pub(crate) const EVENTO_PROPUESTAS_ALT: &str = EVENTO_PROPUESTAS;

fn exigir_permiso_propuestas(
    state: &State<'_, BackendState>,
    solo_lectura: bool,
) -> Result<crate::core::estado_backend::ContextoSesion, String> {
    let ctx = state.requerir_sesion()?;
    let permitido = tiene_permiso(&ctx.usuario, "propuestas:gestionar")
        || (solo_lectura && tiene_permiso(&ctx.usuario, "proyectos:ver"));
    if !permitido {
        return Err("No tenés permiso para acceder a propuestas comerciales.".to_string());
    }
    Ok(ctx)
}

/// Lista todas las propuestas comerciales ordenadas por creación descendente desde Rust.
#[tauri::command]
pub async fn listar_propuestas_backend(state: State<'_, BackendState>) -> Result<Vec<Value>, String> {
    let ctx = exigir_permiso_propuestas(&state, true)?;
    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, "proposals").await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Obtiene una propuesta puntual por su ID.
#[tauri::command]
pub async fn obtener_propuesta_backend(
    id: String,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_propuestas(&state, true)?;
    obtener_documento(&ctx.project_id, &ctx.id_token, "proposals", &id)
        .await?
        .ok_or_else(|| "Propuesta no encontrada.".to_string())
}

/// Busca una propuesta comercial por su token público (`wlf-*`).
#[tauri::command]
pub async fn obtener_propuesta_token_backend(
    token: String,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_propuestas(&state, true)?;
    consultar_igualdad(&ctx.project_id, &ctx.id_token, "proposals", "token", &token)
        .await?
        .into_iter()
        .next()
        .ok_or_else(|| "Propuesta no encontrada.".to_string())
}

/// Crea una nueva propuesta generando su token CSPRNG y vencimiento en Rust.
#[tauri::command]
pub async fn crear_propuesta_backend(
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_propuestas(&state, false)?;
    let (payload, token) = preparar_nueva_propuesta(input)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "proposals", &payload).await?;
    let _ = app.emit(EVENTO_PROPUESTAS, ());
    Ok(json!({
        "id": creado["id"],
        "token": token,
        "link": format!("/propuesta/{}", token)
    }))
}

/// Actualiza campos o estado de una propuesta existente en Firestore.
#[tauri::command]
pub async fn actualizar_propuesta_backend(
    id: String,
    mut patch: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_propuestas(&state, false)?;
    let Some(obj) = patch.as_object_mut() else {
        return Err("Datos de actualización inválidos.".to_string());
    };
    obj.remove("id");
    obj.insert("updatedAt".into(), Value::String(ahora_iso_utc()));

    actualizar_campos(&ctx.project_id, &ctx.id_token, "proposals", &id, &patch).await?;
    let _ = app.emit(EVENTO_PROPUESTAS, ());
    Ok(json!({ "message": "Propuesta actualizada correctamente" }))
}

/// Elimina una propuesta por ID.
#[tauri::command]
pub async fn eliminar_propuesta_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_propuestas(&state, false)?;
    eliminar_documento(&ctx.project_id, &ctx.id_token, "proposals", &id).await?;
    let _ = app.emit(EVENTO_PROPUESTAS, ());
    Ok(json!({ "message": "Propuesta eliminada correctamente" }))
}

/// Registra formalmente la aceptación legal de una propuesta desde el panel.
#[tauri::command]
pub async fn aceptar_propuesta_backend(
    token: String,
    datos: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_propuestas(&state, false)?;
    let prop = consultar_igualdad(&ctx.project_id, &ctx.id_token, "proposals", "token", &token)
        .await?
        .into_iter()
        .next()
        .ok_or_else(|| "Propuesta no encontrada.".to_string())?;

    let id = prop
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Propuesta sin identificador.".to_string())?;
    let ahora = ahora_iso_utc();
    let patch = json!({
        "status": "aceptado",
        "acceptedAt": ahora,
        "clientLegalName": datos.get("clientLegalName").cloned().unwrap_or(Value::Null),
        "clientTaxId": datos.get("clientTaxId").cloned().unwrap_or(Value::Null),
        "clientAddress": datos.get("clientAddress").cloned().unwrap_or(Value::Null),
        "clientEmail": datos.get("clientEmail").cloned().unwrap_or(Value::Null),
        "updatedAt": ahora,
    });

    actualizar_campos(&ctx.project_id, &ctx.id_token, "proposals", id, &patch).await?;
    let _ = app.emit(EVENTO_PROPUESTAS, ());
    Ok(json!({ "message": "Propuesta aceptada con éxito" }))
}
