use crate::core::estado_backend::{BackendState, ContextoSesion};
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::legales_core::{
    plantillas_vigentes_por_defecto, preparar_documento_firmado, preparar_plantilla_legal,
};
use crate::core::legales_dossier::construir_dossiers_legales;
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::database::firestore_rest::{
    actualizar_campos, crear_documento, guardar_documento_id, listar_coleccion,
};
use crate::models::legales::DossierLegalClienteDto;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_LEGALES: &str = "legales://actualizado";
const COL_PLANTILLAS: &str = "legal_templates";
const COL_REGISTROS: &str = "legal_records";
const ESTADOS_VALIDOS: &[&str] = &["vigente", "en_revision", "reclamo", "rescindido"];

fn exigir_permiso_legales(state: &State<'_, BackendState>) -> Result<ContextoSesion, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "legales:gestionar") {
        return Err("No tenés permisos del área Legales para esta operación.".to_string());
    }
    Ok(ctx)
}

/// Lista las plantillas legales maestras para cualquier área operativa autenticada.
/// Completa automáticamente nuevas plantillas oficiales si faltan o actualiza únicamente
/// las versiones semilla que nunca fueron modificadas manualmente por Legales.
#[tauri::command]
pub async fn listar_plantillas_legales_backend(
    state: State<'_, BackendState>,
) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    let puede_editar = es_rol_transversal(&ctx.usuario) || tiene_permiso(&ctx.usuario, "legales:gestionar");
    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS)
        .await
        .unwrap_or_default();

    for tpl in plantillas_vigentes_por_defecto() {
        let existente_pos = items
            .iter()
            .position(|it| it.get("id").and_then(|v| v.as_str()) == Some(tpl.id.as_str()));

        match existente_pos {
            None => {
                let val = serde_json::to_value(&tpl).unwrap_or_else(|_| json!({}));
                // Best-effort hacia Firestore; aunque faltaran reglas desplegadas en la nube, devolvemos el catálogo oficial.
                let _ = guardar_documento_id(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, &tpl.id, &val)
                    .await;
                items.push(val);
            }
            Some(idx) => {
                // Si la plantilla semilla nunca fue editada por un usuario y su versión es vieja, actualizarla (serialización diferida).
                let editada_por_usuario = items[idx]
                    .get("actualizadoPorUid")
                    .and_then(|v| v.as_str())
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false);
                let version_actual = items[idx]
                    .get("version")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                if !editada_por_usuario && version_actual != tpl.version {
                    let val = serde_json::to_value(&tpl).unwrap_or_else(|_| json!({}));
                    if guardar_documento_id(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, &tpl.id, &val)
                        .await
                        .is_ok()
                    {
                        items[idx] = val;
                    }
                }
            }
        }
    }

    if !puede_editar {
        items.retain(|it| it.get("vigente").and_then(|v| v.as_bool()).unwrap_or(true));
    }

    items.sort_by(|a, b| {
        let ca = a.get("codigo").and_then(|v| v.as_str()).unwrap_or("");
        let cb = b.get("codigo").and_then(|v| v.as_str()).unwrap_or("");
        ca.cmp(cb)
    });
    Ok(items)
}

/// Crea o actualiza una plantilla legal vigente en `/legal_templates`.
#[tauri::command]
pub async fn guardar_plantilla_legal_backend(
    plantilla: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_legales(&state)?;
    let (doc_id, payload) = preparar_plantilla_legal(&plantilla, &ctx.usuario.uid)?;
    guardar_documento_id(&ctx.project_id, &ctx.id_token, COL_PLANTILLAS, &doc_id, &payload)
        .await?;
    let _ = app.emit(EVENTO_LEGALES, ());
    Ok(payload)
}

/// Busca clientes y construye sus dossiers probatorios (firmas web y presenciales) sin exponer dinero.
#[tauri::command]
pub async fn buscar_dossiers_legales_backend(
    filtro: Option<String>,
    state: State<'_, BackendState>,
) -> Result<Vec<DossierLegalClienteDto>, String> {
    let ctx = exigir_permiso_legales(&state)?;
    let clientes = listar_coleccion(&ctx.project_id, &ctx.id_token, "clients").await?;
    if clientes.is_empty() {
        return Ok(Vec::new());
    }
    let propuestas = listar_coleccion(&ctx.project_id, &ctx.id_token, "proposals")
        .await
        .unwrap_or_default();
    let proyectos = listar_coleccion(&ctx.project_id, &ctx.id_token, "projects")
        .await
        .unwrap_or_default();
    let presenciales = listar_coleccion(&ctx.project_id, &ctx.id_token, COL_REGISTROS)
        .await
        .unwrap_or_default();

    Ok(construir_dossiers_legales(
        &clientes,
        &propuestas,
        &proyectos,
        &presenciales,
        filtro.as_deref().unwrap_or(""),
    ))
}

/// Registra un documento o contrato firmado en persona (o respaldo físico) en `/legal_records`.
#[tauri::command]
pub async fn registrar_firma_presencial_backend(
    registro: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = exigir_permiso_legales(&state)?;
    let payload = preparar_documento_firmado(&registro, &ctx.usuario.uid)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, COL_REGISTROS, &payload).await?;
    let _ = app.emit(EVENTO_LEGALES, ());
    Ok(creado)
}

/// Actualiza el estado jurídico (`vigente`, `en_revision`, `reclamo`, `rescindido`) y notas de un registro.
#[tauri::command]
pub async fn actualizar_estado_documento_legal_backend(
    id: String,
    estado_legal: String,
    observaciones: Option<String>,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = exigir_permiso_legales(&state)?;
    let estado = estado_legal.trim();
    if !ESTADOS_VALIDOS.contains(&estado) {
        return Err("Estado legal inválido.".to_string());
    }
    let mut patch = json!({
        "estadoLegal": estado,
        "updatedAt": ahora_iso_utc(),
    });
    if let Some(obs) = observaciones {
        patch["observaciones"] = json!(obs.trim());
    }
    actualizar_campos(&ctx.project_id, &ctx.id_token, COL_REGISTROS, &id, &patch).await?;
    let _ = app.emit(EVENTO_LEGALES, ());
    Ok(())
}
