use crate::commands::proyectos::EVENTO_PROYECTOS;
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::tiene_permiso;
use crate::core::proyectos_core::{
    construir_reviews_vitrina, esta_vencido_para_archivar, generar_token_encuesta,
};
use crate::database::firestore_rest::{
    actualizar_campos, consultar_igualdad, guardar_documento_id, listar_coleccion,
    obtener_documento,
};
use crate::models::proyectos::Proyecto;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

/// Sincroniza en Firestore (`/showcase/home`) únicamente reseñas aprobadas sin PII (OWASP A01).
pub async fn sincronizar_vitrina_interna(project_id: &str, id_token: &str) -> Result<(), String> {
    let proyectos: Vec<Proyecto> = listar_coleccion(project_id, id_token, "projects")
        .await?
        .into_iter()
        .filter(|v| v.pointer("/projectReview/published").and_then(|b| b.as_bool()) == Some(true))
        .filter_map(|v| serde_json::from_value(v).ok())
        .collect();

    let reviews = construir_reviews_vitrina(&proyectos);
    let payload = json!({
        "reviews": reviews,
        "updatedAt": ahora_iso_utc(),
    });
    guardar_documento_id(project_id, id_token, "showcase", "home", &payload).await
}

/// Genera o hereda el token seguro de encuesta y actualiza el estado a `entregado`.
#[tauri::command]
pub async fn generar_link_encuesta_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para emitir enlaces de encuesta.".to_string());
    }

    let actual = obtener_documento(&ctx.project_id, &ctx.id_token, "projects", &id)
        .await?
        .ok_or_else(|| "Proyecto no encontrado.".to_string())?;
    let mut token = actual
        .get("reviewToken")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    if token.is_none() {
        if let Some(parent_id) = actual.get("parentProjectId").and_then(|v| v.as_str()) {
            if let Ok(Some(parent)) =
                obtener_documento(&ctx.project_id, &ctx.id_token, "projects", parent_id).await
            {
                token = parent
                    .get("reviewToken")
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
            }
        }
    }

    let review_token = token.unwrap_or_else(generar_token_encuesta);
    actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "projects",
        &id,
        &json!({
            "reviewToken": review_token,
            "status": "entregado",
            "updatedAt": ahora_iso_utc(),
        }),
    )
    .await?;

    let _ = sincronizar_vitrina_interna(&ctx.project_id, &ctx.id_token).await;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(json!({
        "message": "Enlace de encuesta generado con éxito",
        "reviewToken": review_token,
        "link": format!("/feedback/{}", review_token)
    }))
}

/// Alterna la publicación de una reseña en la vitrina pública y sincroniza `/showcase/home`.
#[tauri::command]
pub async fn alternar_publicacion_resena_backend(
    proyecto_id: String,
    publicada: bool,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar")
        && !tiene_permiso(&ctx.usuario, "apps_stores:gestionar")
    {
        return Err("No tenés permiso para moderar reseñas.".to_string());
    }

    actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "projects",
        &proyecto_id,
        &json!({ "reviewPublicada": publicada, "updatedAt": ahora_iso_utc() }),
    )
    .await?;
    let _ = sincronizar_vitrina_interna(&ctx.project_id, &ctx.id_token).await;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(())
}

/// Archiva un proyecto en el histórico y actualiza vitrina pública.
#[tauri::command]
pub async fn archivar_proyecto_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para archivar proyectos.".to_string());
    }

    let ahora = ahora_iso_utc();
    actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "projects",
        &id,
        &json!({ "status": "archivado", "archivadoFecha": ahora, "updatedAt": ahora }),
    )
    .await?;
    let _ = sincronizar_vitrina_interna(&ctx.project_id, &ctx.id_token).await;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(())
}

/// Archiva automáticamente proyectos `entregado` con más de 24 horas desde su entrega.
#[tauri::command]
pub async fn verificar_y_archivar_entregados_backend(
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<u32, String> {
    let ctx = state.requerir_sesion()?;
    // Consulta filtrada para procesar solo proyectos en estado `entregado`.
    let raw_list = consultar_igualdad(
        &ctx.project_id,
        &ctx.id_token,
        "projects",
        "status",
        "entregado",
    )
    .await?;
    let mut archivados = 0u32;

    for val in raw_list {
        let Ok(proj) = serde_json::from_value::<Proyecto>(val) else {
            continue;
        };
        let Some(ref id) = proj.id else { continue };
        if esta_vencido_para_archivar(&proj) {
            let ahora = ahora_iso_utc();
            if actualizar_campos(
                &ctx.project_id,
                &ctx.id_token,
                "projects",
                id,
                &json!({ "status": "archivado", "archivadoFecha": ahora, "updatedAt": ahora }),
            )
            .await
            .is_ok()
            {
                archivados += 1;
            }
        }
    }

    if archivados > 0 {
        let _ = app.emit(EVENTO_PROYECTOS, ());
    }
    Ok(archivados)
}
