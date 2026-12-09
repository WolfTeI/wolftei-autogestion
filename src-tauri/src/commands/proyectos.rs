use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::tiene_permiso;
use crate::core::proyectos_core::preparar_nuevo_proyecto;
use crate::database::firestore_rest::{
    actualizar_campos, crear_documento, eliminar_documento, listar_coleccion, obtener_documento,
};
use crate::models::proyectos::CrearEvolucionInput;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

pub const EVENTO_PROYECTOS: &str = "proyectos://actualizados";

/// Lista todos los proyectos activos/históricos ordenados por creación descendente desde Rust.
#[tauri::command]
pub async fn listar_proyectos_backend(state: State<'_, BackendState>) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:ver")
        && !tiene_permiso(&ctx.usuario, "proyectos:gestionar")
    {
        return Err("No tenés permiso para consultar proyectos.".to_string());
    }

    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, "projects").await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Obtiene los proyectos pertenecientes a un cliente específico.
#[tauri::command]
pub async fn listar_proyectos_cliente_backend(
    client_id: String,
    state: State<'_, BackendState>,
) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:ver")
        && !tiene_permiso(&ctx.usuario, "clientes:gestionar")
    {
        return Err("No tenés permiso para consultar proyectos del cliente.".to_string());
    }

    let items = listar_coleccion(&ctx.project_id, &ctx.id_token, "projects").await?;
    Ok(items
        .into_iter()
        .filter(|p| p.get("clientId").and_then(|v| v.as_str()) == Some(client_id.as_str()))
        .collect())
}

/// Obtiene un proyecto individual por ID.
#[tauri::command]
pub async fn obtener_proyecto_backend(
    id: String,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:ver")
        && !tiene_permiso(&ctx.usuario, "proyectos:gestionar")
    {
        return Err("No tenés permiso para acceder al expediente del proyecto.".to_string());
    }

    obtener_documento(&ctx.project_id, &ctx.id_token, "projects", &id)
        .await?
        .ok_or_else(|| "Proyecto no encontrado.".to_string())
}

/// Crea un nuevo proyecto en Firestore aplicando validaciones en Rust.
#[tauri::command]
pub async fn crear_proyecto_backend(
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para crear proyectos.".to_string());
    }

    let payload = preparar_nuevo_proyecto(input)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "projects", &payload).await?;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(creado)
}

/// Actualiza estado o campos de un proyecto y registra `fechaEntrega` si pasa a `entregado`.
#[tauri::command]
pub async fn actualizar_proyecto_backend(
    id: String,
    mut patch: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para actualizar proyectos.".to_string());
    }

    let Some(obj) = patch.as_object_mut() else {
        return Err("Formato de actualización inválido.".to_string());
    };
    obj.remove("id");
    let ahora = ahora_iso_utc();
    obj.insert("updatedAt".into(), Value::String(ahora.clone()));
    if obj.get("status").and_then(|v| v.as_str()) == Some("entregado")
        && !obj.contains_key("fechaEntrega")
    {
        obj.insert("fechaEntrega".into(), Value::String(ahora));
    }

    actualizar_campos(&ctx.project_id, &ctx.id_token, "projects", &id, &patch).await?;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(())
}

/// Registra una evolución o módulo bajo un Proyecto Madre existente.
#[tauri::command]
pub async fn crear_evolucion_proyecto_backend(
    params: CrearEvolucionInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para crear evoluciones de proyecto.".to_string());
    }

    let ahora = ahora_iso_utc();
    actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "projects",
        &params.parent_project_id,
        &json!({ "esProyectoMadre": true, "updatedAt": ahora }),
    )
    .await?;

    let payload = json!({
        "clientId": params.client_id,
        "parentProjectId": params.parent_project_id,
        "parentProjectTitle": params.parent_project_title,
        "esProyectoMadre": false,
        "title": params.title,
        "versionTag": params.version_tag,
        "tipoEvolucion": params.tipo_evolucion,
        "changelog": params.changelog,
        "description": params.description,
        "status": "en_progreso",
        "currentPhase": "Desarrollo",
        "totalAmount": params.total_amount.unwrap_or(0.0),
        "currency": params.currency.unwrap_or_else(|| "USD".to_string()),
        "startDate": ahora,
        "createdAt": ahora,
        "updatedAt": ahora,
    });

    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "projects", &payload).await?;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(json!({ "id": creado["id"], "message": "Nueva versión o módulo registrado exitosamente" }))
}

/// Elimina un proyecto por ID.
#[tauri::command]
pub async fn eliminar_proyecto_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para eliminar proyectos.".to_string());
    }

    eliminar_documento(&ctx.project_id, &ctx.id_token, "projects", &id).await?;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(())
}
