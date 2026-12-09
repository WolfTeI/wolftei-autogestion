use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::database::firestore_rest::{guardar_documento_id, obtener_documento};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_FISCAL: &str = "fiscal://actualizado";

/// Devuelve los datos fiscales confidenciales (`settings/fiscal`) para emisión de comprobantes.
#[tauri::command]
pub async fn obtener_fiscal_backend(state: State<'_, BackendState>) -> Result<Option<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario)
        && !tiene_permiso(&ctx.usuario, "finanzas:ver_global")
        && !tiene_permiso(&ctx.usuario, "finanzas:ver_area")
    {
        return Err("No tenés permiso para acceder a la configuración fiscal.".to_string());
    }

    obtener_documento(&ctx.project_id, &ctx.id_token, "settings", "fiscal").await
}

/// Actualiza la configuración fiscal confidencial en `settings/fiscal` (solo Dirección/Admin).
#[tauri::command]
pub async fn guardar_fiscal_backend(
    mut settings: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "finanzas:ver_global") {
        return Err("Solo Dirección o Administración superior pueden modificar datos fiscales.".to_string());
    }

    let Some(obj) = settings.as_object_mut() else {
        return Err("Configuración fiscal inválida.".to_string());
    };
    obj.remove("id");
    obj.insert("updatedAt".into(), json!(ahora_iso_utc()));

    guardar_documento_id(&ctx.project_id, &ctx.id_token, "settings", "fiscal", &settings).await?;
    let _ = app.emit(EVENTO_FISCAL, ());
    Ok(())
}
