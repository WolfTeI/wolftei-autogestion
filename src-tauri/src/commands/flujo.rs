use crate::commands::comercial::EVENTO_PROPUESTAS_ALT;
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::flujo_catalogo::catalogo_costos_terceros_y_exclusiones;
use crate::core::flujo_core::{
    aplicar_cotizacion_arquitectura, construir_propuesta_desde_estimacion,
    preparar_solicitud_estimacion,
};
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::database::firestore_rest::{
    actualizar_campos, crear_documento, listar_coleccion, obtener_documento,
};
use crate::models::flujo::ReferenciaCostoTercero;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const COL_ESTIMACIONES: &str = "estimate_requests";
const EVENTO_ESTIMACIONES: &str = "flujo://estimaciones";

/// Devuelve el catálogo oficial de costos externos de terceros y exclusiones estándar.
#[tauri::command]
pub fn obtener_catalogo_costos_terceros_backend(
    state: State<'_, BackendState>,
) -> Result<Vec<ReferenciaCostoTercero>, String> {
    let _ = state.requerir_sesion()?;
    Ok(catalogo_costos_terceros_y_exclusiones())
}

/// Lista las solicitudes de estimación Ventas ↔ Arquitectura ordenadas por actualización descendente.
#[tauri::command]
pub async fn listar_estimaciones_backend(
    state: State<'_, BackendState>,
) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario)
        && !tiene_permiso(&ctx.usuario, "propuestas:gestionar")
        && !tiene_permiso(&ctx.usuario, "informes:gestionar")
        && !tiene_permiso(&ctx.usuario, "proyectos:ver")
    {
        return Err("No tenés permiso para consultar estimaciones preventa.".to_string());
    }

    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, COL_ESTIMACIONES)
        .await
        .unwrap_or_default();
    items.sort_by(|a, b| {
        let fa = a.get("updatedAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("updatedAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Registra un relevamiento de necesidades desde Ventas y lo deriva a Análisis y Arquitectura.
#[tauri::command]
pub async fn crear_estimacion_ventas_backend(
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "propuestas:gestionar") {
        return Err("Solo Ventas o Dirección pueden iniciar solicitudes de estimación.".to_string());
    }

    let autor = ctx
        .usuario
        .nombre_completo
        .clone()
        .unwrap_or_else(|| ctx.usuario.username.clone());
    let payload = preparar_solicitud_estimacion(&input, &ctx.usuario.uid, &autor)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, COL_ESTIMACIONES, &payload).await?;
    let _ = app.emit(EVENTO_ESTIMACIONES, ());
    Ok(creado)
}

/// Completa el plan técnico y horas estimadas desde Arquitectura calculando el precio base automático.
#[tauri::command]
pub async fn cotizar_estimacion_arquitectura_backend(
    id: String,
    cotizacion: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "informes:gestionar") {
        return Err("Solo Arquitectura o Dirección pueden cotizar planes técnicos.".to_string());
    }

    let autor = ctx
        .usuario
        .nombre_completo
        .clone()
        .unwrap_or_else(|| ctx.usuario.username.clone());
    let patch = aplicar_cotizacion_arquitectura(&cotizacion, &ctx.usuario.uid, &autor)?;
    actualizar_campos(&ctx.project_id, &ctx.id_token, COL_ESTIMACIONES, &id, &patch).await?;
    let _ = app.emit(EVENTO_ESTIMACIONES, ());
    Ok(patch)
}

/// Convierte una estimación cotizada por Arquitectura en una Propuesta Comercial (`proposals`),
/// permitiendo a Ventas aplicar descuentos comerciales negociados.
#[tauri::command]
pub async fn convertir_estimacion_a_propuesta_backend(
    id: String,
    descuento_percent: f64,
    motivo_descuento: Option<String>,
    payment_terms: Option<String>,
    valid_days: Option<i64>,
    warranty_days: Option<i64>,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "propuestas:gestionar") {
        return Err("Solo Ventas o Dirección pueden emitir presupuestos al cliente.".to_string());
    }

    let estimacion = obtener_documento(&ctx.project_id, &ctx.id_token, COL_ESTIMACIONES, &id)
        .await?
        .ok_or_else(|| "Solicitud de estimación no encontrada.".to_string())?;

    let (prop_payload, token) = construir_propuesta_desde_estimacion(
        &estimacion,
        descuento_percent,
        motivo_descuento.as_deref().unwrap_or(""),
        payment_terms.as_deref().unwrap_or(""),
        valid_days.unwrap_or(15),
        warranty_days.unwrap_or(30),
    )?;

    let creada = crear_documento(&ctx.project_id, &ctx.id_token, "proposals", &prop_payload).await?;
    let prop_id = creada.get("id").and_then(|v| v.as_str()).unwrap_or("");
    let ahora = ahora_iso_utc();

    let _ = actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        COL_ESTIMACIONES,
        &id,
        &json!({
            "estado": "convertido_propuesta",
            "propuestaId": prop_id,
            "propuestaToken": token,
            "updatedAt": ahora,
        }),
    )
    .await;

    let _ = app.emit(EVENTO_ESTIMACIONES, ());
    let _ = app.emit(EVENTO_PROPUESTAS_ALT, ());
    Ok(json!({
        "propuestaId": prop_id,
        "token": token,
        "link": format!("/propuesta/{token}")
    }))
}
