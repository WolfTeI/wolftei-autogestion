use crate::core::desarrollo_core::{preparar_nuevo_sprint, validar_permiso_sprint};
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::database::firestore_rest::{actualizar_campos, consultar_igualdad, crear_documento};
use crate::models::desarrollo::{CrearSprintInput, EstadoSprint, SprintProyecto};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_DESARROLLO: &str = "desarrollo://actualizado";
const EVENTO_AGENDA: &str = "agenda://actualizada";
const ESTADOS_FINALES: &[&str] = &["aprobado_qa", "entregado", "resuelto", "listo_para_sprint"];

/// Crea un Sprint para el proyecto, verificando unicidad de Sprint activo y agendando cierre si se pide.
#[tauri::command]
pub async fn crear_sprint_backend(
    input: CrearSprintInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<SprintProyecto, String> {
    let ctx = state.requerir_sesion()?;
    let agendar_cierre = input.agendar_cierre_en_calendario;
    let proyecto_titulo = input.proyecto_titulo.clone();
    let nuevo = preparar_nuevo_sprint(input, &ctx.usuario)?;

    if nuevo.estado == EstadoSprint::Activo {
        let existentes = consultar_igualdad(
            &ctx.project_id,
            &ctx.id_token,
            "project_sprints",
            "proyectoId",
            &nuevo.proyecto_id,
        )
        .await?;
        let hay_activo = existentes
            .iter()
            .any(|s| s.get("estado").and_then(|v| v.as_str()) == Some("activo"));
        if hay_activo {
            return Err(
                "Ya existe un Sprint activo en este proyecto; cerralo antes de activar otro."
                    .to_string(),
            );
        }
    }

    let payload = serde_json::to_value(&nuevo).map_err(|e| format!("Error serializando sprint: {}", e))?;
    let creado =
        crear_documento(&ctx.project_id, &ctx.id_token, "project_sprints", &payload).await?;
    let dto: SprintProyecto =
        serde_json::from_value(creado).map_err(|e| format!("Error decodificando sprint: {}", e))?;

    if agendar_cierre {
        let ahora = ahora_iso_utc();
        let ev_payload = json!({
            "titulo": format!("Cierre {}", dto.nombre),
            "fecha": dto.fecha_fin,
            "categoria": "entrega_proyecto",
            "descripcion": dto.objetivo.clone().unwrap_or_else(|| "Fin de ciclo de Sprint".to_string()),
            "ambito": "proyecto",
            "origenContexto": "detalle_proyecto",
            "creadoPorUid": ctx.usuario.uid,
            "creadoPorNombre": ctx.usuario.username,
            "bloqueaAgenda": false,
            "proyectoId": dto.proyecto_id,
            "proyectoTitulo": proyecto_titulo.unwrap_or_else(|| "Proyecto".to_string()),
            "createdAt": ahora,
            "updatedAt": ahora,
        });
        if crear_documento(&ctx.project_id, &ctx.id_token, "calendar_events", &ev_payload)
            .await
            .is_ok()
        {
            let _ = app.emit(EVENTO_AGENDA, ());
        }
    }

    let _ = app.emit(EVENTO_DESARROLLO, ());
    Ok(dto)
}

/// Activa o cierra un Sprint, devolviendo opcionalmente al Backlog los ítems no finalizados.
#[tauri::command]
pub async fn cambiar_estado_sprint_backend(
    sprint_id: String,
    proyecto_id: String,
    nuevo_estado: EstadoSprint,
    devolver_pendientes_al_backlog: bool,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    validar_permiso_sprint(&ctx.usuario)?;

    if nuevo_estado == EstadoSprint::Activo {
        let existentes = consultar_igualdad(
            &ctx.project_id,
            &ctx.id_token,
            "project_sprints",
            "proyectoId",
            &proyecto_id,
        )
        .await?;
        let otro_activo = existentes.iter().any(|s| {
            s.get("estado").and_then(|v| v.as_str()) == Some("activo")
                && s.get("id").and_then(|v| v.as_str()) != Some(sprint_id.as_str())
        });
        if otro_activo {
            return Err("Ya hay otro Sprint activo en el proyecto.".to_string());
        }
    }

    let ahora = ahora_iso_utc();
    actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "project_sprints",
        &sprint_id,
        &json!({ "estado": nuevo_estado, "updatedAt": ahora }),
    )
    .await?;

    if nuevo_estado == EstadoSprint::Cerrado && devolver_pendientes_al_backlog {
        if let Ok(tareas) = consultar_igualdad(
            &ctx.project_id,
            &ctx.id_token,
            "project_tasks",
            "sprintId",
            &sprint_id,
        )
        .await
        {
            for t in tareas {
                let estado_actual = t.get("estado").and_then(|v| v.as_str()).unwrap_or("");
                if !ESTADOS_FINALES.contains(&estado_actual) {
                    if let Some(tid) = t.get("id").and_then(|v| v.as_str()) {
                        let _ = actualizar_campos(
                            &ctx.project_id,
                            &ctx.id_token,
                            "project_tasks",
                            tid,
                            &json!({ "sprintId": Value::Null, "updatedAt": ahora }),
                        )
                        .await;
                    }
                }
            }
        }
    }

    let _ = app.emit(EVENTO_DESARROLLO, ());
    Ok(())
}
