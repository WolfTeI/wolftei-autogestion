use crate::core::desarrollo_core::{
    aplicar_movimiento_tarea, construir_catalogo_tableros, preparar_nueva_tarea,
    validar_permiso_area_desarrollo,
};
use crate::core::estado_backend::BackendState;
use crate::core::politica_acceso::tiene_permiso;
use crate::database::firestore_rest::{
    actualizar_campos, consultar_igualdad, crear_documento, eliminar_documento, obtener_documento,
};
use crate::models::desarrollo::{
    AreaDesarrollo, CrearTareaInput, PrioridadTarea, SprintProyecto, TableroProyectoDto,
    TareaDesarrollo,
};
use serde_json::{Map, Value};
use tauri::{AppHandle, Emitter, State};

pub(crate) const EVENTO_DESARROLLO: &str = "desarrollo://actualizado";

fn orden_prioridad(p: PrioridadTarea) -> u8 {
    match p {
        PrioridadTarea::Alta => 0,
        PrioridadTarea::Media => 1,
        PrioridadTarea::Baja => 2,
    }
}

/// Lista Sprints, tareas del Backlog/Tablero y el catálogo declarativo de columnas para un proyecto.
#[tauri::command]
pub async fn listar_tableros_proyecto_backend(
    proyecto_id: String,
    state: State<'_, BackendState>,
) -> Result<TableroProyectoDto, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:ver")
        && !tiene_permiso(&ctx.usuario, "proyectos:gestionar")
    {
        return Err("No tenés permiso para consultar tableros del proyecto.".to_string());
    }

    let raw_sprints = consultar_igualdad(
        &ctx.project_id,
        &ctx.id_token,
        "project_sprints",
        "proyectoId",
        &proyecto_id,
    )
    .await?;
    let raw_tareas = consultar_igualdad(
        &ctx.project_id,
        &ctx.id_token,
        "project_tasks",
        "proyectoId",
        &proyecto_id,
    )
    .await?;

    let mut sprints: Vec<SprintProyecto> = raw_sprints
        .into_iter()
        .filter_map(|v| serde_json::from_value(v).ok())
        .collect();
    sprints.sort_by(|a, b| b.fecha_inicio.cmp(&a.fecha_inicio));

    let mut tareas: Vec<TareaDesarrollo> = raw_tareas
        .into_iter()
        .filter_map(|v| serde_json::from_value(v).ok())
        .collect();
    tareas.sort_by(|a, b| {
        orden_prioridad(a.prioridad)
            .cmp(&orden_prioridad(b.prioridad))
            .then_with(|| a.created_at.cmp(&b.created_at))
    });

    Ok(TableroProyectoDto {
        sprints,
        tareas,
        catalogo_areas: construir_catalogo_tableros(),
    })
}

/// Crea una tarjeta nueva en el Backlog o dentro de un Sprint validando área y RBAC en Rust.
#[tauri::command]
pub async fn crear_tarea_desarrollo_backend(
    input: CrearTareaInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<TareaDesarrollo, String> {
    let ctx = state.requerir_sesion()?;
    let nueva = preparar_nueva_tarea(input, &ctx.usuario)?;
    let payload =
        serde_json::to_value(&nueva).map_err(|e| format!("Error serializando tarea: {}", e))?;

    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "project_tasks", &payload).await?;
    let dto: TareaDesarrollo =
        serde_json::from_value(creado).map_err(|e| format!("Error decodificando tarea: {}", e))?;
    let _ = app.emit(EVENTO_DESARROLLO, ());
    Ok(dto)
}

/// Mueve una tarjeta entre columnas, cambia de área o la asigna/retira de un Sprint en Rust.
#[tauri::command]
pub async fn mover_tarea_desarrollo_backend(
    tarea_id: String,
    nueva_area: Option<AreaDesarrollo>,
    nuevo_estado: Option<String>,
    cambiar_sprint: bool,
    nuevo_sprint_id: Option<String>,
    reporte_falla: Option<String>,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<TareaDesarrollo, String> {
    let ctx = state.requerir_sesion()?;
    let actual_val = obtener_documento(&ctx.project_id, &ctx.id_token, "project_tasks", &tarea_id)
        .await?
        .ok_or_else(|| "La tarea ya no existe.".to_string())?;
    let existente: TareaDesarrollo = serde_json::from_value(actual_val)
        .map_err(|e| format!("Documento de tarea inválido: {}", e))?;

    let sprint_patch = if cambiar_sprint { Some(nuevo_sprint_id) } else { None };
    let mutada = aplicar_movimiento_tarea(
        &existente,
        nueva_area,
        nuevo_estado,
        sprint_patch,
        reporte_falla,
        &ctx.usuario,
    )?;

    let mut mapa = Map::new();
    mapa.insert("area".into(), serde_json::to_value(mutada.area).unwrap_or(Value::Null));
    mapa.insert("estado".into(), Value::String(mutada.estado.clone()));
    mapa.insert("tipo".into(), serde_json::to_value(mutada.tipo).unwrap_or(Value::Null));
    mapa.insert(
        "sprintId".into(),
        mutada.sprint_id.clone().map(Value::String).unwrap_or(Value::Null),
    );
    if let Some(ref obs) = mutada.reporte_falla {
        mapa.insert("reporteFalla".into(), Value::String(obs.clone()));
    }
    if let Some(ref u) = mutada.updated_at {
        mapa.insert("updatedAt".into(), Value::String(u.clone()));
    }

    let guardado = actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "project_tasks",
        &tarea_id,
        &Value::Object(mapa),
    )
    .await?;
    let dto: TareaDesarrollo = serde_json::from_value(guardado)
        .map_err(|e| format!("Error decodificando tarea actualizada: {}", e))?;
    let _ = app.emit(EVENTO_DESARROLLO, ());
    Ok(dto)
}

/// Elimina una tarjeta del Backlog o tablero si el operador posee alcance sobre su área.
#[tauri::command]
pub async fn eliminar_tarea_desarrollo_backend(
    tarea_id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    let actual_val = obtener_documento(&ctx.project_id, &ctx.id_token, "project_tasks", &tarea_id)
        .await?
        .ok_or_else(|| "La tarea no fue encontrada.".to_string())?;
    let existente: TareaDesarrollo = serde_json::from_value(actual_val)
        .map_err(|e| format!("Documento de tarea inválido: {}", e))?;

    validar_permiso_area_desarrollo(&ctx.usuario, existente.area)?;
    eliminar_documento(&ctx.project_id, &ctx.id_token, "project_tasks", &tarea_id).await?;
    let _ = app.emit(EVENTO_DESARROLLO, ());
    Ok(())
}
