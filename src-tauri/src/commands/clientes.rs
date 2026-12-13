use crate::core::clientes_core::{construir_lista_soporte_agregado, preparar_nuevo_cliente};
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::tiene_permiso;
use crate::database::firestore_rest::{
    actualizar_campos, crear_documento, eliminar_documento, listar_coleccion, obtener_documento,
};
use crate::models::clientes::Cliente;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_CLIENTES: &str = "clientes://actualizados";

/// Lista todos los clientes ordenados por fecha de creación descendente desde Rust.
#[tauri::command]
pub async fn listar_clientes_backend(state: State<'_, BackendState>) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "clientes:gestionar")
        && !tiene_permiso(&ctx.usuario, "proyectos:ver")
    {
        return Err("No tenés permiso para consultar el directorio de clientes.".to_string());
    }

    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, "clients").await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Obtiene un cliente puntual por su ID.
#[tauri::command]
pub async fn obtener_cliente_backend(
    id: String,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "clientes:gestionar")
        && !tiene_permiso(&ctx.usuario, "proyectos:ver")
    {
        return Err("No tenés permiso para consultar datos de clientes.".to_string());
    }

    obtener_documento(&ctx.project_id, &ctx.id_token, "clients", &id)
        .await?
        .ok_or_else(|| "Cliente no encontrado.".to_string())
}

/// Crea un cliente validando campos obligatorios en Rust y notificando en vivo a la UI.
#[tauri::command]
pub async fn crear_cliente_backend(
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "clientes:gestionar") {
        return Err("No tenés permiso para registrar clientes.".to_string());
    }

    let payload = preparar_nuevo_cliente(input)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "clients", &payload).await?;
    let _ = app.emit(EVENTO_CLIENTES, ());
    Ok(creado)
}

/// Actualiza parcialmente los atributos de un cliente existente.
#[tauri::command]
pub async fn actualizar_cliente_backend(
    id: String,
    mut patch: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "clientes:gestionar") {
        return Err("No tenés permiso para editar clientes.".to_string());
    }

    let Some(obj) = patch.as_object_mut() else {
        return Err("Formato de actualización inválido.".to_string());
    };
    obj.remove("id");
    obj.insert("updatedAt".into(), Value::String(ahora_iso_utc()));

    actualizar_campos(&ctx.project_id, &ctx.id_token, "clients", &id, &patch).await?;
    let _ = app.emit(EVENTO_CLIENTES, ());
    Ok(())
}

/// Elimina un cliente del CRM por su ID.
#[tauri::command]
pub async fn eliminar_cliente_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "clientes:gestionar") {
        return Err("No tenés permiso para eliminar clientes.".to_string());
    }

    eliminar_documento(&ctx.project_id, &ctx.id_token, "clients", &id).await?;
    let _ = app.emit(EVENTO_CLIENTES, ());
    Ok(())
}

/// Agrega un abono recurrente / servicio de soporte generando ID con CSPRNG en Rust.
#[tauri::command]
pub async fn agregar_servicio_soporte_backend(
    cliente_id: String,
    servicio: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "clientes:gestionar") {
        return Err("No tenés permiso para gestionar abonos de soporte.".to_string());
    }

    let doc_val = obtener_documento(&ctx.project_id, &ctx.id_token, "clients", &cliente_id)
        .await?
        .ok_or_else(|| "Cliente no encontrado.".to_string())?;
    let cli: Cliente =
        serde_json::from_value(doc_val).map_err(|e| format!("Cliente inválido: {}", e))?;

    let lista = construir_lista_soporte_agregado(&cli, servicio)?;
    let patch = json!({
        "serviciosSoporte": lista,
        "updatedAt": ahora_iso_utc(),
    });
    actualizar_campos(&ctx.project_id, &ctx.id_token, "clients", &cliente_id, &patch).await?;
    let _ = app.emit(EVENTO_CLIENTES, ());
    Ok(())
}

/// Actualiza o elimina un servicio de soporte existente del cliente según `eliminar`.
#[tauri::command]
pub async fn mutar_servicio_soporte_backend(
    cliente_id: String,
    servicio_id: String,
    updates: Option<Value>,
    eliminar: bool,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "clientes:gestionar") {
        return Err("No tenés permiso para modificar abonos de soporte.".to_string());
    }

    let doc_val = obtener_documento(&ctx.project_id, &ctx.id_token, "clients", &cliente_id)
        .await?
        .ok_or_else(|| "Cliente no encontrado.".to_string())?;
    let mut lista: Vec<Value> = doc_val
        .get("serviciosSoporte")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let ahora = ahora_iso_utc();
    if eliminar {
        lista.retain(|s| s.get("id").and_then(|v| v.as_str()) != Some(servicio_id.as_str()));
    } else if let Some(Value::Object(patch_obj)) = updates {
        for item in lista.iter_mut() {
            if item.get("id").and_then(|v| v.as_str()) == Some(servicio_id.as_str()) {
                if let Some(obj) = item.as_object_mut() {
                    for (k, v) in patch_obj {
                        obj.insert(k, v);
                    }
                    obj.insert("updatedAt".into(), Value::String(ahora.clone()));
                }
                break;
            }
        }
    }

    actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "clients",
        &cliente_id,
        &json!({ "serviciosSoporte": lista, "updatedAt": ahora }),
    )
    .await?;
    let _ = app.emit(EVENTO_CLIENTES, ());
    Ok(())
}
