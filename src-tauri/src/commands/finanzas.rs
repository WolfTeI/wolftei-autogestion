use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::finanzas_core::{
    calcular_sync_proyecto_al_pagar, equivalente_en_moneda_contrato, preparar_nuevo_pago,
    resolver_cliente_pago_huerfano,
};
use crate::core::flujo_catalogo::construir_registro_bitacora;
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::core::proyectos_core::generar_token_encuesta;
use crate::database::firestore_rest::{
    actualizar_campos, consultar_igualdad, crear_documento, eliminar_documento, listar_coleccion,
};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_PAGOS: &str = "pagos://actualizados";
const EVENTO_PROYECTOS: &str = "proyectos://actualizados";

fn exigir_lectura_finanzas(state: &State<'_, BackendState>) -> Result<crate::core::estado_backend::ContextoSesion, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "finanzas:ver_global")
        && !tiene_permiso(&ctx.usuario, "finanzas:ver_area")
        && !tiene_permiso(&ctx.usuario, "proyectos:ver")
    {
        return Err("No tenés permiso para consultar registros financieros.".to_string());
    }
    Ok(ctx)
}

/// Lista todas las cobranzas registradas ordenadas descendentemente por creación.
#[tauri::command]
pub async fn listar_pagos_backend(state: State<'_, BackendState>) -> Result<Vec<Value>, String> {
    let ctx = exigir_lectura_finanzas(&state)?;
    let mut items = listar_coleccion(&ctx.project_id, &ctx.id_token, "payments").await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Consulta pagos filtrados estrictamente por `propuestaId` o `clientId`.
#[tauri::command]
pub async fn listar_pagos_por_campo_backend(
    campo: String,
    valor: String,
    state: State<'_, BackendState>,
) -> Result<Vec<Value>, String> {
    let ctx = exigir_lectura_finanzas(&state)?;
    if campo != "propuestaId" && campo != "clientId" {
        return Err("Campo de filtrado de pagos no permitido.".to_string());
    }
    let mut items =
        consultar_igualdad(&ctx.project_id, &ctx.id_token, "payments", &campo, &valor).await?;
    items.sort_by(|a, b| {
        let fa = a.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        let fb = b.get("createdAt").and_then(|v| v.as_str()).unwrap_or("");
        fb.cmp(fa)
    });
    Ok(items)
}

/// Registra un nuevo cobro y sincroniza automáticamente el estado del proyecto vinculado desde Rust.
#[tauri::command]
pub async fn registrar_pago_backend(
    pago: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "finanzas:ver_global")
        && !tiene_permiso(&ctx.usuario, "finanzas:ver_area")
        && !tiene_permiso(&ctx.usuario, "proyectos:gestionar")
    {
        return Err("No tenés permiso para registrar cobranzas.".to_string());
    }

    let payload = preparar_nuevo_pago(&pago)?;
    let creado = crear_documento(&ctx.project_id, &ctx.id_token, "payments", &payload).await?;

    let prop_id = payload.get("propuestaId").and_then(|v| v.as_str());
    let cli_id = payload.get("clientId").and_then(|v| v.as_str());
    let concepto = payload.get("concept").and_then(|v| v.as_str()).unwrap_or("anticipo");

    let mut proyecto_entregado_auto = false;
    if prop_id.is_some() || cli_id.is_some() {
        let mut proj_match: Option<Value> = None;
        if let Some(pid) = prop_id.filter(|s| !s.is_empty()) {
            proj_match = consultar_igualdad(&ctx.project_id, &ctx.id_token, "projects", "propuestaId", pid)
                .await
                .ok()
                .and_then(|v| v.into_iter().next());
        }
        if proj_match.is_none() {
            if let Some(cid) = cli_id.filter(|s| !s.is_empty()) {
                proj_match = consultar_igualdad(&ctx.project_id, &ctx.id_token, "projects", "clientId", cid)
                    .await
                    .ok()
                    .and_then(|v| v.into_iter().next());
            }
        }
        if let Some(proj) = proj_match {
            if let Some(pid_doc) = proj.get("id").and_then(|v| v.as_str()) {
                let estado_actual = proj.get("status").and_then(|v| v.as_str()).unwrap_or("");
                let total_proyecto = proj.get("totalAmount").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let moneda_contrato = proj
                    .get("currency")
                    .and_then(|v| v.as_str())
                    .filter(|s| *s == "ARS" || *s == "USD")
                    .unwrap_or("USD");
                let mut saldo_cubierto = false;
                if total_proyecto > 0.0 {
                    if let Some(pid) = prop_id.filter(|s| !s.is_empty()) {
                        let pagos_prop = consultar_igualdad(
                            &ctx.project_id,
                            &ctx.id_token,
                            "payments",
                            "propuestaId",
                            pid,
                        )
                        .await
                        .unwrap_or_default();
                        let total_cobrado: f64 = pagos_prop
                            .iter()
                            .filter_map(|p| {
                                let amt = p.get("amount").and_then(|v| v.as_f64())?;
                                let mon_p = p.get("currency").and_then(|v| v.as_str()).unwrap_or("USD");
                                let tc = p.get("exchangeRate").and_then(|v| v.as_f64()).unwrap_or(1.0);
                                Some(equivalente_en_moneda_contrato(amt, mon_p, moneda_contrato, tc))
                            })
                            .sum();
                        saldo_cubierto = total_cobrado + 0.01 >= total_proyecto;
                    }
                }

                if let Some(mut sync_patch) =
                    calcular_sync_proyecto_al_pagar(concepto, estado_actual, saldo_cubierto)
                {
                    if sync_patch.get("status").and_then(|v| v.as_str()) == Some("entregado") {
                        proyecto_entregado_auto = true;
                        let tiene_token = proj
                            .get("reviewToken")
                            .and_then(|v| v.as_str())
                            .map(|s| !s.trim().is_empty())
                            .unwrap_or(false);
                        if !tiene_token {
                            sync_patch["reviewToken"] = Value::String(generar_token_encuesta());
                        }
                        let autor = ctx
                            .usuario
                            .nombre_completo
                            .clone()
                            .unwrap_or_else(|| ctx.usuario.username.clone());
                        if let Ok(hito) = construir_registro_bitacora(
                            &json!({
                                "areaOrigen": "ADM_FAC",
                                "areaDestino": "HIST",
                                "tipoMovimiento": "cierre_pago_final",
                                "titulo": "Pago Final Acreditado -> Entrega Formal Automática",
                                "observaciones": format!("Saldo cancelado por recibo {}. Proyecto entregado e iniciado período de garantía 30 días.", payload["receiptNumber"].as_str().unwrap_or("")),
                                "estadoProyectoResultante": "entregado"
                            }),
                            &ctx.usuario.uid,
                            &autor,
                        ) {
                            let mut bitacora: Vec<Value> = proj
                                .get("bitacoraDocumentos")
                                .and_then(|v| v.as_array())
                                .cloned()
                                .unwrap_or_default();
                            if let Ok(hito_val) = serde_json::to_value(hito) {
                                bitacora.insert(0, hito_val);
                                sync_patch["bitacoraDocumentos"] = Value::Array(bitacora);
                            }
                        }
                    }

                    if actualizar_campos(&ctx.project_id, &ctx.id_token, "projects", pid_doc, &sync_patch)
                        .await
                        .is_ok()
                    {
                        let _ = app.emit(EVENTO_PROYECTOS, ());
                    }
                }
            }
        }
    }

    let _ = app.emit(EVENTO_PAGOS, ());
    Ok(json!({
        "id": creado["id"],
        "message": "Cobro registrado exitosamente",
        "pago": creado,
        "proyectoEntregadoAuto": proyecto_entregado_auto
    }))
}

/// Elimina un registro de cobro por ID.
#[tauri::command]
pub async fn eliminar_pago_backend(
    id: String,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "finanzas:ver_area") {
        return Err("No tenés permiso para eliminar cobranzas.".to_string());
    }
    eliminar_documento(&ctx.project_id, &ctx.id_token, "payments", &id).await?;
    let _ = app.emit(EVENTO_PAGOS, ());
    Ok(())
}

/// Vincula automáticamente pagos huérfanos a sus clientes reales desde Rust.
#[tauri::command]
pub async fn auto_sanar_pagos_huerfanos_backend(
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<u32, String> {
    let ctx = exigir_lectura_finanzas(&state)?;
    let pagos = listar_coleccion(&ctx.project_id, &ctx.id_token, "payments").await?;
    if !pagos.iter().any(|p| {
        p.get("clientId")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().is_empty())
            .unwrap_or(true)
    }) {
        return Ok(0);
    }
    let props = listar_coleccion(&ctx.project_id, &ctx.id_token, "proposals")
        .await
        .unwrap_or_default();
    let projs = listar_coleccion(&ctx.project_id, &ctx.id_token, "projects")
        .await
        .unwrap_or_default();

    let mut sanados = 0u32;
    let ahora = ahora_iso_utc();
    for p in pagos {
        let Some(id) = p.get("id").and_then(|v| v.as_str()) else { continue };
        if let Some(cid) = resolver_cliente_pago_huerfano(&p, &props, &projs) {
            if actualizar_campos(
                &ctx.project_id,
                &ctx.id_token,
                "payments",
                id,
                &json!({ "clientId": cid, "updatedAt": ahora }),
            )
            .await
            .is_ok()
            {
                sanados += 1;
            }
        }
    }

    if sanados > 0 {
        let _ = app.emit(EVENTO_PAGOS, ());
    }
    Ok(sanados)
}
