use crate::core::estado_backend::BackendState;
use crate::core::finanzas_core::{preparar_confirmacion_pago_egreso, preparar_nuevo_gasto};
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::database::firestore_rest::{
    actualizar_campos, crear_documento, eliminar_documento, listar_coleccion, obtener_documento,
};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_GASTOS: &str = "gastos://actualizados";

/// Lista egresos, sueldos, inversiones y retiros de capital ordenados por fecha descendente.
#[tauri::command]
pub async fn listar_gastos_backend(state: State<'_, BackendState>) -> Result<Vec<Value>, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "finanzas:ver_global")
        && !tiene_permiso(&ctx.usuario, "finanzas:ver_area")
        && !tiene_permiso(&ctx.usuario, "proyectos:ver")
    {
        return Err("No tenés permiso para consultar registros financieros.".to_string());
    }
    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, "expenses").await?;
    items.sort_by(|a, b| {
        let fa = a.get("fecha").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("fecha").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Registra un gasto, inversión, sueldo o retiro de capital en `expenses` desde Rust.
#[tauri::command]
pub async fn registrar_gasto_backend(
    gasto: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "finanzas:ver_area") {
        return Err("No tenés permiso para registrar egresos.".to_string());
    }

    let payload = preparar_nuevo_gasto(&gasto)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "expenses", &payload).await?;
    let _ = app.emit(EVENTO_GASTOS, ());
    Ok(json!({ "id": creado["id"], "gasto": creado }))
}

/// Elimina un registro de gasto u orden por su ID.
#[tauri::command]
pub async fn eliminar_gasto_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "finanzas:ver_area") {
        return Err("No tenés permiso para eliminar egresos.".to_string());
    }
    eliminar_documento(&ctx.project_id, &ctx.id_token, "expenses", &id).await?;
    let _ = app.emit(EVENTO_GASTOS, ());
    Ok(())
}

/// Confirma el pago efectivo de una orden de sueldo, honorario o retiro emitida por Liquidaciones.
/// Aplica segregación de funciones: un operador raso de RRHH no puede auto-acreditar sus propias órdenes.
#[tauri::command]
pub async fn confirmar_pago_egreso_backend(
    id: String,
    confirmacion: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    let es_transversal = es_rol_transversal(&ctx.usuario);
    let en_tesoreria = ctx.usuario.departamento_id.as_deref() == Some("ADM")
        && (tiene_permiso(&ctx.usuario, "finanzas:ver_area")
            || tiene_permiso(&ctx.usuario, "finanzas:ver_global"));
    if !es_transversal && !en_tesoreria {
        return Err(
            "Solo Tesorería (Pagos/Contabilidad) o Dirección pueden acreditar la salida de fondos."
                .to_string(),
        );
    }

    let actual = obtener_documento(&ctx.project_id, &ctx.id_token, "expenses", &id)
        .await?
        .ok_or_else(|| "Orden de pago / egreso no encontrado.".to_string())?;
    let pagador = ctx
        .usuario
        .nombre_completo
        .as_deref()
        .unwrap_or(&ctx.usuario.username);

    let patch = preparar_confirmacion_pago_egreso(&actual, &confirmacion, pagador)?;
    let actualizado = actualizar_campos(&ctx.project_id, &ctx.id_token, "expenses", &id, &patch).await?;
    let _ = app.emit(EVENTO_GASTOS, ());
    Ok(actualizado)
}
