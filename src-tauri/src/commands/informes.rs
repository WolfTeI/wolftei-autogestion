use crate::core::comercial_core::preparar_nuevo_informe;
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::tiene_permiso;
use crate::database::firestore_rest::{
    actualizar_campos, consultar_igualdad, crear_documento, eliminar_documento, listar_coleccion,
    obtener_documento,
};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_INFORMES: &str = "informes://actualizados";

fn exigir_permiso_informes(
    state: &State<'_, BackendState>,
    solo_lectura: bool,
) -> Result<crate::core::estado_backend::ContextoSesion, String> {
    let ctx = state.requerir_sesion()?;
    let ok = tiene_permiso(&ctx.usuario, "informes:gestionar")
        || (solo_lectura && tiene_permiso(&ctx.usuario, "proyectos:ver"));
    if !ok {
        return Err("No tenés permiso para acceder a informes técnicos.".to_string());
    }
    Ok(ctx)
}

/// Lista informes técnicos ordenados por creación descendente desde Rust.
#[tauri::command]
pub async fn listar_informes_backend(state: State<'_, BackendState>) -> Result<Vec<Value>, String> {
    let ctx = exigir_permiso_informes(&state, true)?;
    let mut items =
        listar_coleccion(&ctx.project_id, &ctx.id_token, "technical_proposals").await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Obtiene un informe técnico puntual por ID.
#[tauri::command]
pub async fn obtener_informe_backend(
    id: String,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_informes(&state, true)?;
    obtener_documento(&ctx.project_id, &ctx.id_token, "technical_proposals", &id)
        .await?
        .ok_or_else(|| "Informe técnico no encontrado.".to_string())
}

/// Obtiene un informe técnico por su token CSPRNG (`inf-*`).
#[tauri::command]
pub async fn obtener_informe_token_backend(
    token: String,
    state: State<'_, BackendState>,
) -> Result<Option<Value>, String> {
    let ctx = exigir_permiso_informes(&state, true)?;
    Ok(
        consultar_igualdad(&ctx.project_id, &ctx.id_token, "technical_proposals", "token", &token)
            .await?
            .into_iter()
            .next(),
    )
}

/// Crea un nuevo informe técnico con token CSPRNG desde Rust.
#[tauri::command]
pub async fn crear_informe_backend(
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_informes(&state, false)?;
    let (payload, token) = preparar_nuevo_informe(input)?;
    let creado =
        crear_documento(&ctx.project_id, &ctx.id_token, "technical_proposals", &payload).await?;
    let _ = app.emit(EVENTO_INFORMES, ());
    Ok(json!({ "id": creado["id"], "token": token }))
}

/// Actualiza parcialmente un informe técnico en Firestore.
#[tauri::command]
pub async fn actualizar_informe_backend(
    id: String,
    mut parcial: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = exigir_permiso_informes(&state, false)?;
    let Some(obj) = parcial.as_object_mut() else {
        return Err("Datos inválidos para actualizar informe.".to_string());
    };
    obj.remove("id");
    obj.insert("updatedAt".into(), Value::String(ahora_iso_utc()));

    actualizar_campos(&ctx.project_id, &ctx.id_token, "technical_proposals", &id, &parcial)
        .await?;
    let _ = app.emit(EVENTO_INFORMES, ());
    Ok(())
}

/// Elimina un informe técnico por su ID.
#[tauri::command]
pub async fn eliminar_informe_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = exigir_permiso_informes(&state, false)?;
    eliminar_documento(&ctx.project_id, &ctx.id_token, "technical_proposals", &id).await?;
    let _ = app.emit(EVENTO_INFORMES, ());
    Ok(())
}
