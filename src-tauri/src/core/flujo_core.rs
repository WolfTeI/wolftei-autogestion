use crate::core::comercial_core::generar_token_propuesta;
use crate::core::fecha_util::{ahora_iso_utc, sumar_dias_iso_utc};
use serde_json::{json, Value};

const PLAT_VALIDAS: &[&str] = &["Web", "Mobile", "Desktop", "Fullstack", "API / Backend"];

fn str_campo(v: &Value, clave: &str) -> String {
    v.get(clave)
        .and_then(|x| x.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string()
}

/// Valida y prepara el informe de necesidades que Ventas envía a Análisis y Arquitectura.
pub fn preparar_solicitud_estimacion(input: &Value, uid: &str, autor: &str) -> Result<Value, String> {
    let client_name = str_campo(input, "clientName");
    let titulo = str_campo(input, "tituloProyecto");
    let problema_raiz = str_campo(input, "problemaRaiz");

    if client_name.is_empty() || titulo.is_empty() {
        return Err("El nombre del cliente y el título del proyecto son obligatorios.".to_string());
    }
    if problema_raiz.len() < 10 {
        return Err(
            "Describí el problema raíz y necesidad del cliente (mínimo 10 caracteres).".to_string(),
        );
    }

    let plat = str_campo(input, "plataforma");
    let plataforma = if PLAT_VALIDAS.contains(&plat.as_str()) {
        plat
    } else {
        "Fullstack".to_string()
    };

    let ahora = ahora_iso_utc();
    Ok(json!({
        "clientId": str_campo(input, "clientId"),
        "clientName": client_name,
        "clientEmail": str_campo(input, "clientEmail"),
        "clientPhone": str_campo(input, "clientPhone"),
        "tituloProyecto": titulo,
        "problemaRaiz": problema_raiz,
        "objetivoNegocio": str_campo(input, "objetivoNegocio"),
        "presupuestoCliente": str_campo(input, "presupuestoCliente"),
        "plazoDeseado": str_campo(input, "plazoDeseado"),
        "plataforma": plataforma,
        "serviciosTerceros": input.get("serviciosTerceros").cloned().unwrap_or_else(|| json!([])),
        "notasVentas": str_campo(input, "notasVentas"),
        "proyectoMadreId": input.get("proyectoMadreId").cloned().unwrap_or(Value::Null),
        "ticketSoporteOrigen": input.get("ticketSoporteOrigen").cloned().unwrap_or(Value::Null),
        "estado": "pendiente_arquitectura",
        "solicitadoPorUid": uid,
        "solicitadoPorNombre": autor,
        "createdAt": ahora,
        "updatedAt": ahora,
    }))
}

/// Procesa la estimación técnica de Arquitectura calculando automáticamente el presupuesto base.
pub fn aplicar_cotizacion_arquitectura(
    cotizacion: &Value,
    uid: &str,
    autor: &str,
) -> Result<Value, String> {
    let horas_totales = cotizacion
        .get("horasTotales")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let tarifa_hora = cotizacion
        .get("tarifaHoraBase")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);

    if !horas_totales.is_finite() || horas_totales <= 0.0 {
        return Err("Las horas estimadas totales deben ser mayores a 0.".to_string());
    }
    if !tarifa_hora.is_finite() || tarifa_hora <= 0.0 {
        return Err("La tarifa por hora base debe ser mayor a 0.".to_string());
    }

    let modulos = cotizacion
        .get("modulos")
        .and_then(|v| v.as_array())
        .filter(|arr| !arr.is_empty())
        .ok_or_else(|| "Arquitectura debe detallar al menos un módulo técnico.".to_string())?;

    let riesgo_pct = cotizacion
        .get("margenRiesgoPercent")
        .and_then(|v| v.as_f64())
        .unwrap_or(15.0)
        .clamp(0.0, 60.0);
    let costos_infra_incluidos = cotizacion
        .get("costosInfraIncluidos")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
        .max(0.0);

    let currency = match str_campo(cotizacion, "currency").as_str() {
        "ARS" => "ARS",
        _ => "USD",
    };

    let subtotal_desarrollo = (horas_totales * tarifa_hora).round();
    let precio_base_sugerido =
        (subtotal_desarrollo * (1.0 + riesgo_pct / 100.0) + costos_infra_incluidos).round();

    let ahora = ahora_iso_utc();
    Ok(json!({
        "estado": "cotizado_arquitectura",
        "stackRecomendado": str_campo(cotizacion, "stackRecomendado"),
        "requerimientos": str_campo(cotizacion, "requerimientos"),
        "modulos": modulos,
        "horasTotales": horas_totales,
        "tarifaHoraBase": tarifa_hora,
        "margenRiesgoPercent": riesgo_pct,
        "costosInfraIncluidos": costos_infra_incluidos,
        "currency": currency,
        "subtotalDesarrollo": subtotal_desarrollo,
        "precioBaseSugerido": precio_base_sugerido,
        "costosTercerosDetalle": cotizacion.get("costosTercerosDetalle").cloned().unwrap_or_else(|| json!([])),
        "observacionesArquitectura": str_campo(cotizacion, "observacionesArquitectura"),
        "cotizadoPorUid": uid,
        "cotizadoPorNombre": autor,
        "fechaCotizacion": ahora,
        "updatedAt": ahora,
    }))
}

/// Construye una propuesta comercial formal lista para enviar al cliente desde una estimación aprobada.
pub fn construir_propuesta_desde_estimacion(
    estimacion: &Value,
    descuento_percent: f64,
    motivo_descuento: &str,
    payment_terms: &str,
    valid_days: i64,
    warranty_days: i64,
) -> Result<(Value, String), String> {
    let estado = str_campo(estimacion, "estado");
    if estado != "cotizado_arquitectura" {
        return Err("Solo se puede generar presupuesto cuando Arquitectura ya cotizó el plan técnico.".to_string());
    }

    let precio_base = estimacion
        .get("precioBaseSugerido")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    if !precio_base.is_finite() || precio_base <= 0.0 {
        return Err("La estimación no posee un precio base calculado válido.".to_string());
    }

    if !descuento_percent.is_finite() || !(0.0..=50.0).contains(&descuento_percent) {
        return Err("El descuento comercial debe estar entre 0% y 50%.".to_string());
    }

    let total_final = (precio_base * (1.0 - descuento_percent / 100.0)).round().max(1.0);
    let dias_validez = valid_days.clamp(3, 180);
    let dias_garantia = warranty_days.clamp(15, 365);
    let token = generar_token_propuesta();
    let ahora = ahora_iso_utc();
    let expira = sumar_dias_iso_utc(dias_validez);

    let modulos_propuesta: Vec<Value> = estimacion
        .get("modulos")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|m| {
                    json!({
                        "name": m.get("name").and_then(|v| v.as_str()).unwrap_or("Módulo"),
                        "description": m.get("description").and_then(|v| v.as_str()).unwrap_or(""),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let payload = json!({
        "token": token,
        "clientId": str_campo(estimacion, "clientId"),
        "title": str_campo(estimacion, "tituloProyecto"),
        "clientPreviewName": str_campo(estimacion, "clientName"),
        "clientPreviewEmail": str_campo(estimacion, "clientEmail"),
        "objective": if str_campo(estimacion, "objetivoNegocio").is_empty() {
            str_campo(estimacion, "problemaRaiz")
        } else {
            str_campo(estimacion, "objetivoNegocio")
        },
        "modules": modulos_propuesta,
        "techStack": str_campo(estimacion, "stackRecomendado"),
        "platform": str_campo(estimacion, "plataforma"),
        "persistence": "Cloud Firestore + Backend Rust Tauri",
        "phases": [
            { "label": "Arquitectura e Infraestructura", "weeks": "1 semana" },
            { "label": "Desarrollo & Pruebas QA", "weeks": "2 semanas" },
            { "label": "Demo con Cliente y Entrega", "weeks": "1 semana" }
        ],
        "totalAmount": total_final,
        "currency": if str_campo(estimacion, "currency") == "ARS" { "ARS" } else { "USD" },
        "discountPercent": descuento_percent,
        "discountReason": motivo_descuento.trim(),
        "paymentTerms": if payment_terms.trim().is_empty() {
            "50% Seña para inicio en Desarrollo · 50% Contra Demo aprobada antes de entrega"
        } else {
            payment_terms.trim()
        },
        "validDays": dias_validez,
        "warrantyDays": dias_garantia,
        "notes": format!(
            "Plan técnico de Arquitectura ({} hs): {}. {}",
            estimacion.get("horasTotales").and_then(|v| v.as_f64()).unwrap_or(0.0),
            str_campo(estimacion, "observacionesArquitectura"),
            motivo_descuento.trim()
        ).trim().to_string(),
        "estimacionId": str_campo(estimacion, "id"),
        "proyectoMadreId": estimacion.get("proyectoMadreId").cloned().unwrap_or(Value::Null),
        "costosTercerosExcluidos": estimacion.get("serviciosTerceros").cloned().unwrap_or_else(|| json!([])),
        "status": "enviado",
        "createdAt": ahora,
        "updatedAt": ahora,
        "expiresAt": expira,
    });

    Ok((payload, token))
}

#[cfg(test)]
#[path = "flujo_core_tests.rs"]
mod tests;
