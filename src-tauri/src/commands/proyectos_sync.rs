use crate::commands::proyectos::EVENTO_PROYECTOS;
use crate::commands::proyectos_ciclo::sincronizar_vitrina_interna;
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::tiene_permiso;
use crate::core::proyectos_core::evaluar_auto_heal_pagos;
use crate::database::firestore_rest::{actualizar_campos, consultar_igualdad, crear_documento};
use crate::models::proyectos::{PropuestaOrigenInput, Proyecto};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

/// Crea o recupera un proyecto vinculado a una propuesta comercial, asegurando cliente CRM.
#[tauri::command]
pub async fn crear_o_obtener_proyecto_propuesta_backend(
    propuesta: PropuestaOrigenInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar")
        && !tiene_permiso(&ctx.usuario, "propuestas:gestionar")
    {
        return Err("No tenés permiso para iniciar proyectos desde propuestas.".to_string());
    }

    if let Some(ref pid) = propuesta.id {
        let existentes =
            consultar_igualdad(&ctx.project_id, &ctx.id_token, "projects", "propuestaId", pid)
                .await?;
        if let Some(encontrado) = existentes.into_iter().next() {
            return Ok(json!({ "proyecto": encontrado, "creado": false }));
        }
    }

    let ahora = ahora_iso_utc();
    let cliente_nombre = propuesta
        .client_legal_name
        .clone()
        .or_else(|| propuesta.client_preview_name.clone())
        .unwrap_or_else(|| "Cliente".to_string());
    let cliente_email = propuesta
        .client_email
        .clone()
        .or_else(|| propuesta.client_preview_email.clone())
        .unwrap_or_default();
    let cliente_tax = propuesta.client_tax_id.clone().unwrap_or_default();

    let mut final_client_id = propuesta.client_id.clone().unwrap_or_default();
    if final_client_id.is_empty() && !cliente_nombre.is_empty() && cliente_nombre != "Cliente" {
        if let Ok(cli_docs) = consultar_igualdad(
            &ctx.project_id,
            &ctx.id_token,
            "clients",
            "name",
            &cliente_nombre,
        )
        .await
        {
            if let Some(c) = cli_docs.into_iter().next() {
                final_client_id = c["id"].as_str().unwrap_or("").to_string();
            } else if let Ok(nuevo_cli) = crear_documento(
                &ctx.project_id,
                &ctx.id_token,
                "clients",
                &json!({
                    "name": cliente_nombre,
                    "email": cliente_email,
                    "taxId": cliente_tax,
                    "company": "",
                    "phone": "",
                    "address": "",
                    "notes": format!("Alta automática generada al pasar propuesta \"{}\" a desarrollo.", propuesta.title),
                    "createdAt": ahora,
                    "updatedAt": ahora,
                }),
            )
            .await
            {
                final_client_id = nuevo_cli["id"].as_str().unwrap_or("").to_string();
            }
        }
    }

    let payload = json!({
        "clientId": final_client_id,
        "clientName": cliente_nombre,
        "clientEmail": cliente_email,
        "clientTaxId": cliente_tax,
        "propuestaId": propuesta.id,
        "title": if propuesta.title.trim().is_empty() { "Nuevo Proyecto".to_string() } else { propuesta.title.clone() },
        "description": propuesta.objective.or(propuesta.notes).unwrap_or_else(|| "Proyecto generado a partir de propuesta comercial.".to_string()),
        "status": "esperando_anticipo",
        "currentPhase": "Anticipo",
        "startDate": ahora,
        "endDate": Value::Null,
        "deliveryDays": propuesta.delivery_time_days.unwrap_or(20),
        "totalAmount": propuesta.total_amount.unwrap_or(0.0),
        "currency": propuesta.currency.unwrap_or_else(|| "USD".to_string()),
        "anticipoCobrado": false,
        "saldoCobrado": false,
        "archivadoFecha": Value::Null,
        "reviewToken": Value::Null,
        "reviewCompleted": false,
        "createdAt": ahora,
        "updatedAt": ahora,
    });

    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "projects", &payload).await?;
    if let Some(ref prop_id) = propuesta.id {
        let mut prop_patch = json!({
            "proyectoId": creado["id"],
            "updatedAt": ahora,
        });
        if !final_client_id.is_empty() && propuesta.client_id.is_none() {
            prop_patch["clientId"] = Value::String(final_client_id);
        }
        let _ =
            actualizar_campos(&ctx.project_id, &ctx.id_token, "proposals", prop_id, &prop_patch)
                .await;
    }

    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(json!({ "proyecto": creado, "creado": true }))
}

/// Concilia proyectos `esperando_anticipo` contra `payments` liberándolos a `en_progreso` desde Rust.
#[tauri::command]
pub async fn auto_heal_proyectos_pagos_backend(
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<u32, String> {
    let ctx = state.requerir_sesion()?;
    // Consulta filtrada en Firestore para descargar solo proyectos pendientes de anticipo.
    let proyectos_raw = consultar_igualdad(
        &ctx.project_id,
        &ctx.id_token,
        "projects",
        "status",
        "esperando_anticipo",
    )
    .await?;
    let mut actualizados = 0u32;

    for val in proyectos_raw {
        let Ok(proj) = serde_json::from_value::<Proyecto>(val) else {
            continue;
        };
        let Some(ref proj_id) = proj.id else {
            continue;
        };

        let pagos = if let Some(ref prop_id) = proj.propuesta_id {
            consultar_igualdad(&ctx.project_id, &ctx.id_token, "payments", "propuestaId", prop_id)
                .await
                .unwrap_or_default()
        } else if !proj.client_id.is_empty() {
            consultar_igualdad(
                &ctx.project_id,
                &ctx.id_token,
                "payments",
                "clientId",
                &proj.client_id,
            )
            .await
            .unwrap_or_default()
        } else {
            continue;
        };

        if let Some(saldo_cobrado) = evaluar_auto_heal_pagos(&proj, &pagos) {
            if actualizar_campos(
                &ctx.project_id,
                &ctx.id_token,
                "projects",
                proj_id,
                &json!({
                    "status": "en_progreso",
                    "currentPhase": "Desarrollo",
                    "anticipoCobrado": true,
                    "saldoCobrado": saldo_cobrado,
                    "updatedAt": ahora_iso_utc(),
                }),
            )
            .await
            .is_ok()
            {
                actualizados += 1;
            }
        }
    }

    if actualizados > 0 {
        let _ = app.emit(EVENTO_PROYECTOS, ());
    }
    Ok(actualizados)
}

/// Sincroniza manualmente la vitrina pública (`/showcase/home`) desde el backend Rust.
#[tauri::command]
pub async fn sincronizar_vitrina_backend(state: State<'_, BackendState>) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para sincronizar la vitrina pública.".to_string());
    }
    sincronizar_vitrina_interna(&ctx.project_id, &ctx.id_token).await
}
