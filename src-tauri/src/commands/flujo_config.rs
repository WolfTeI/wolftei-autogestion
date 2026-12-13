use crate::commands::comercial::EVENTO_PROPUESTAS_ALT;
use crate::core::estado_backend::BackendState;
use crate::core::flujo_plantillas::{
    catalogo_blacklist_base, catalogo_plantillas_propuesta_base,
    construir_propuesta_desde_plantilla, preparar_item_blacklist, preparar_plantilla_propuesta,
};
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::database::firestore_rest::{
    actualizar_campos, consultar_igualdad, crear_documento, eliminar_documento, listar_coleccion,
    obtener_documento,
};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const COL_BLACKLIST: &str = "sales_blacklist";
const COL_PLANTILLAS: &str = "proposal_templates";
const EVENTO_CONFIG: &str = "flujo://config";

/// Fusiona ítems guardados en Firestore con los defaults por `codigo`, permitiendo sobreescribir defaults.
fn fusionar_por_codigo(mut guardados: Vec<Value>, base: Vec<Value>) -> Vec<Value> {
    if guardados.is_empty() {
        return base;
    }
    let codigos_guardados: std::collections::HashSet<String> = guardados
        .iter()
        .filter_map(|v| v.get("codigo").and_then(|c| c.as_str()).map(str::to_string))
        .collect();
    for item in base {
        let cod = item.get("codigo").and_then(|c| c.as_str()).unwrap_or("");
        if !codigos_guardados.contains(cod) {
            guardados.push(item);
        }
    }
    guardados
}

/// Lista reglas editables de Blacklist y Costos de Terceros.
#[tauri::command]
pub async fn listar_blacklist_comercial_backend(
    state: State<'_, BackendState>,
) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    let items = listar_coleccion(&ctx.project_id, &ctx.id_token, COL_BLACKLIST)
        .await
        .unwrap_or_default();
    Ok(fusionar_por_codigo(items, catalogo_blacklist_base()))
}

/// Crea o actualiza un ítem de Blacklist / exclusión comercial (solo Arquitectura o Dirección).
#[tauri::command]
pub async fn guardar_item_blacklist_backend(
    id: Option<String>,
    item: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "informes:gestionar") {
        return Err("Solo Arquitectura o Dirección pueden editar la Blacklist y costos externos.".to_string());
    }

    let payload = preparar_item_blacklist(&item)?;
    let doc_id = id.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let existing = if let Some(ref eid) = doc_id {
        obtener_documento(&ctx.project_id, &ctx.id_token, COL_BLACKLIST, eid)
            .await
            .ok()
            .flatten()
            .is_some()
    } else {
        false
    };

    let res = if existing {
        let eid = doc_id.unwrap_or_default();
        actualizar_campos(&ctx.project_id, &ctx.id_token, COL_BLACKLIST, &eid, &payload).await?
    } else {
        crear_documento(&ctx.project_id, &ctx.id_token, COL_BLACKLIST, &payload).await?
    };

    let _ = app.emit(EVENTO_CONFIG, ());
    Ok(res)
}

/// Elimina una regla personalizada de Blacklist por ID.
#[tauri::command]
pub async fn eliminar_item_blacklist_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "informes:gestionar") {
        return Err("Solo Arquitectura o Dirección pueden eliminar reglas de Blacklist.".to_string());
    }
    eliminar_documento(&ctx.project_id, &ctx.id_token, COL_BLACKLIST, &id).await?;
    let _ = app.emit(EVENTO_CONFIG, ());
    Ok(())
}

/// Lista el catálogo de plantillas rápidas prearmadas de propuestas.
#[tauri::command]
pub async fn listar_plantillas_propuesta_backend(
    state: State<'_, BackendState>,
) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    let items = listar_coleccion(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS)
        .await
        .unwrap_or_default();
    Ok(fusionar_por_codigo(items, catalogo_plantillas_propuesta_base()))
}

/// Crea o actualiza una plantilla rápida de propuesta (Arquitectura / Dirección).
#[tauri::command]
pub async fn guardar_plantilla_propuesta_backend(
    id: Option<String>,
    plantilla: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "informes:gestionar") {
        return Err("Solo Arquitectura o Dirección pueden crear o modificar plantillas.".to_string());
    }

    let payload = preparar_plantilla_propuesta(&plantilla)?;
    let doc_id = id.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let existing = if let Some(ref eid) = doc_id {
        obtener_documento(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, eid)
            .await
            .ok()
            .flatten()
            .is_some()
    } else {
        false
    };

    let res = if existing {
        let eid = doc_id.unwrap_or_default();
        actualizar_campos(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, &eid, &payload).await?
    } else {
        crear_documento(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, &payload).await?
    };

    let _ = app.emit(EVENTO_CONFIG, ());
    Ok(res)
}

/// Elimina una plantilla rápida de propuesta por ID.
#[tauri::command]
pub async fn eliminar_plantilla_propuesta_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "informes:gestionar") {
        return Err("Solo Arquitectura o Dirección pueden eliminar plantillas.".to_string());
    }
    eliminar_documento(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, &id).await?;
    let _ = app.emit(EVENTO_CONFIG, ());
    Ok(())
}

/// Instancia una propuesta comercial web (`proposals`) en 1 clic desde una plantilla prearmada.
#[tauri::command]
pub async fn crear_propuesta_rapida_plantilla_backend(
    plantilla_id: String,
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "propuestas:gestionar") {
        return Err("Solo Ventas o Dirección pueden emitir propuestas rápidas.".to_string());
    }

    let doc_por_id = obtener_documento(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, &plantilla_id)
        .await
        .ok()
        .flatten();
    let doc_por_codigo = if doc_por_id.is_none() {
        consultar_igualdad(
            &ctx.project_id,
            &ctx.id_token,
            COL_PLANTILLAS,
            "codigo",
            &plantilla_id,
        )
        .await
        .ok()
        .and_then(|v| v.into_iter().next())
    } else {
        None
    };
    let plantilla = doc_por_id
        .or(doc_por_codigo)
        .or_else(|| {
            catalogo_plantillas_propuesta_base()
                .into_iter()
                .find(|d| {
                    d.get("id").and_then(|v| v.as_str()) == Some(&plantilla_id)
                        || d.get("codigo").and_then(|v| v.as_str()) == Some(&plantilla_id)
                })
        })
        .ok_or_else(|| "Plantilla comercial no encontrada.".to_string())?;

    let (prop_payload, token) = construir_propuesta_desde_plantilla(&plantilla, &input)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "proposals", &prop_payload).await?;
    let _ = app.emit(EVENTO_PROPUESTAS_ALT, ());

    Ok(json!({
        "propuestaId": creado["id"],
        "token": token,
        "link": format!("https://wolftei.com.ar/propuesta/{token}")
    }))
}
