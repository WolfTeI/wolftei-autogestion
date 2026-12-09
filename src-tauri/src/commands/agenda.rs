use crate::calendar_holidays::{fetch_feriados_ar, FeriadoExternoDto};
use crate::core::estado_backend::BackendState;
use crate::core::motor_agenda::{
    ahora_iso_utc, aplicar_actualizacion_evento, normalizar_fecha_iso, preparar_nuevo_evento,
    usuario_puede_mutar_evento, usuario_puede_ver_evento,
};
use crate::core::politica_acceso::tiene_permiso;
use crate::database::firestore_rest::{
    actualizar_campos, crear_documento, eliminar_documento, guardar_documento_id,
    listar_coleccion, obtener_documento,
};
use crate::models::agenda::{ActualizarEventoInput, CrearEventoInput, EventoCalendario};
use serde::Serialize;
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_ACTUALIZADO: &str = "agenda://actualizada";
const CAMPOS_HITO_PROYECTO: &[&str] = &[
    "fechaVistaPrevia",
    "fechaDemo",
    "fechaMvp",
    "fechaEntrega",
];

/// Respuesta unificada de feriados oficiales cacheados o recién sincronizados desde Rust.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeriadosBackendDto {
    pub items: Vec<FeriadoExternoDto>,
    pub origen_texto: String,
}

/// Lista los eventos del calendario filtrados en el backend según privacidad y alcance RBAC.
#[tauri::command]
pub async fn listar_eventos_calendario(
    state: State<'_, BackendState>,
) -> Result<Vec<EventoCalendario>, String> {
    let ctx = state.requerir_sesion()?;
    let docs = listar_coleccion(&ctx.project_id, &ctx.id_token, "calendar_events").await?;

    let mut visibles: Vec<EventoCalendario> = docs
        .into_iter()
        .filter_map(|v| serde_json::from_value::<EventoCalendario>(v).ok())
        .filter(|ev| usuario_puede_ver_evento(ev, &ctx.usuario))
        .collect();

    visibles.sort_by(|a, b| a.fecha.cmp(&b.fecha));
    Ok(visibles)
}

/// Crea un evento validando permisos, autoría y ámbito en Rust antes de persistir en Firestore.
#[tauri::command]
pub async fn crear_evento_calendario(
    input: CrearEventoInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<EventoCalendario, String> {
    let ctx = state.requerir_sesion()?;
    let nuevo = preparar_nuevo_evento(input, &ctx.usuario)?;
    let payload =
        serde_json::to_value(&nuevo).map_err(|e| format!("Error serializando evento: {}", e))?;

    let creado =
        crear_documento(&ctx.project_id, &ctx.id_token, "calendar_events", &payload).await?;
    let dto = serde_json::from_value::<EventoCalendario>(creado)
        .map_err(|e| format!("Error decodificando evento creado: {}", e))?;

    let _ = app.emit(EVENTO_ACTUALIZADO, ());
    Ok(dto)
}

/// Actualiza un evento existente validando autoría o jerarquía en Rust antes del PATCH remoto.
#[tauri::command]
pub async fn actualizar_evento_calendario(
    id: String,
    patch: ActualizarEventoInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<EventoCalendario, String> {
    let ctx = state.requerir_sesion()?;
    let actual_val = obtener_documento(&ctx.project_id, &ctx.id_token, "calendar_events", &id)
        .await?
        .ok_or_else(|| "El evento ya no existe en la base de datos.".to_string())?;

    let existente: EventoCalendario = serde_json::from_value(actual_val)
        .map_err(|e| format!("Documento de evento inválido: {}", e))?;
    let actualizado = aplicar_actualizacion_evento(&existente, patch, &ctx.usuario)?;

    let mut mapa = Map::new();
    mapa.insert("titulo".into(), Value::String(actualizado.titulo.clone()));
    mapa.insert("fecha".into(), Value::String(actualizado.fecha.clone()));
    mapa.insert(
        "hora".into(),
        actualizado
            .hora
            .clone()
            .map(Value::String)
            .unwrap_or(Value::Null),
    );
    mapa.insert(
        "categoria".into(),
        Value::String(actualizado.categoria.clone()),
    );
    mapa.insert(
        "descripcion".into(),
        actualizado
            .descripcion
            .clone()
            .map(Value::String)
            .unwrap_or(Value::Null),
    );
    if let Some(a) = actualizado.ambito {
        mapa.insert(
            "ambito".into(),
            serde_json::to_value(a).unwrap_or(Value::String("personal".into())),
        );
    }
    if let Some(b) = actualizado.bloquea_agenda {
        mapa.insert("bloqueaAgenda".into(), Value::Bool(b));
    }
    if let Some(u) = actualizado.updated_at.clone() {
        mapa.insert("updatedAt".into(), Value::String(u));
    }

    let guardado = actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "calendar_events",
        &id,
        &Value::Object(mapa),
    )
    .await?;

    let dto = serde_json::from_value::<EventoCalendario>(guardado)
        .map_err(|e| format!("Error decodificando evento actualizado: {}", e))?;

    let _ = app.emit(EVENTO_ACTUALIZADO, ());
    Ok(dto)
}

/// Elimina un evento solo si el usuario autenticado posee titularidad o permisos superiores.
#[tauri::command]
pub async fn eliminar_evento_calendario(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    let actual_val = obtener_documento(&ctx.project_id, &ctx.id_token, "calendar_events", &id)
        .await?
        .ok_or_else(|| "El evento no fue encontrado.".to_string())?;

    let existente: EventoCalendario = serde_json::from_value(actual_val)
        .map_err(|e| format!("Documento de evento inválido: {}", e))?;
    usuario_puede_mutar_evento(&existente, &ctx.usuario)?;

    eliminar_documento(&ctx.project_id, &ctx.id_token, "calendar_events", &id).await?;
    let _ = app.emit(EVENTO_ACTUALIZADO, ());
    Ok(())
}

/// Mueve o programa de forma segura una de las fechas hito principales dentro de un proyecto.
#[tauri::command]
pub async fn actualizar_hito_proyecto(
    proyecto_id: String,
    campo: String,
    fecha: Option<String>,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para modificar fechas de proyectos.".to_string());
    }
    if !CAMPOS_HITO_PROYECTO.contains(&campo.as_str()) {
        return Err("Campo de hito no autorizado.".to_string());
    }

    let fecha_val = match fecha.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(f) => Value::String(normalizar_fecha_iso(f)?),
        None => Value::Null,
    };

    let patch = json!({
        campo: fecha_val,
        "updatedAt": ahora_iso_utc()
    });

    actualizar_campos(&ctx.project_id, &ctx.id_token, "projects", &proyecto_id, &patch).await?;
    let _ = app.emit(EVENTO_ACTUALIZADO, ());
    Ok(())
}

/// Obtiene y cachea en Firestore (`calendar_holidays/{anio}`) los feriados oficiales desde Rust.
#[tauri::command]
pub async fn obtener_feriados_calendario(
    anio: u16,
    forzar_refresco: bool,
    state: State<'_, BackendState>,
) -> Result<FeriadosBackendDto, String> {
    if !(2000..=2100).contains(&anio) {
        return Err("El año solicitado está fuera del rango permitido.".to_string());
    }
    let ctx = state.requerir_sesion()?;
    let doc_id = anio.to_string();

    let mut cacheados: Vec<FeriadoExternoDto> = Vec::new();
    let mut cache_vigente = false;

    if let Ok(Some(doc)) =
        obtener_documento(&ctx.project_id, &ctx.id_token, "calendar_holidays", &doc_id).await
    {
        if let Some(items_val) = doc.get("items") {
            if let Ok(parsed) = serde_json::from_value::<Vec<FeriadoExternoDto>>(items_val.clone()) {
                if !parsed.is_empty() {
                    cacheados = parsed;
                    cache_vigente = !forzar_refresco
                        && doc
                            .get("anio")
                            .and_then(|v| v.as_u64())
                            .map(|a| a as u16 == anio)
                            .unwrap_or(false);
                }
            }
        }
    }

    if cache_vigente && !cacheados.is_empty() {
        return Ok(FeriadosBackendDto {
            items: cacheados,
            origen_texto: "Oficial cacheado".to_string(),
        });
    }

    if let Ok(oficiales) = fetch_feriados_ar(anio).await {
        if !oficiales.is_empty() {
            let payload = json!({
                "anio": anio,
                "items": oficiales,
                "syncedAt": ahora_iso_utc(),
            });
            let _ = guardar_documento_id(
                &ctx.project_id,
                &ctx.id_token,
                "calendar_holidays",
                &doc_id,
                &payload,
            )
            .await;

            return Ok(FeriadosBackendDto {
                items: oficiales,
                origen_texto: "Oficial actualizado (AR)".to_string(),
            });
        }
    }

    if !cacheados.is_empty() {
        return Ok(FeriadosBackendDto {
            items: cacheados,
            origen_texto: "Oficial cacheado".to_string(),
        });
    }

    Ok(FeriadosBackendDto {
        items: Vec::new(),
        origen_texto: "Cálculo local offline".to_string(),
    })
}
