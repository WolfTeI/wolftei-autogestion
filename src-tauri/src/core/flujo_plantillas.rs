use crate::core::comercial_core::generar_token_propuesta;
use crate::core::fecha_util::{ahora_iso_utc, sumar_dias_iso_utc};
pub use crate::core::flujo_plantillas_base::catalogo_blacklist_base;
use crate::core::flujo_plantillas_base::definiciones_plantillas_propuesta_base;
use serde_json::{json, Value};

fn str_val(v: &Value, k: &str) -> String {
    v.get(k)
        .and_then(|x| x.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string()
}

fn slug_codigo(raw: &str, fallback: &str) -> String {
    let clean: String = raw
        .trim()
        .to_uppercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let trimmed = clean.trim_matches('_').to_string();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.chars().take(40).collect()
    }
}

/// Catálogo inicial normalizado de plantillas rápidas prearmadas para Ventas.
pub fn catalogo_plantillas_propuesta_base() -> Vec<Value> {
    definiciones_plantillas_propuesta_base()
        .into_iter()
        .filter_map(|raw| preparar_plantilla_propuesta(&raw).ok())
        .collect()
}

/// Valida y normaliza una regla de blacklist / costo de tercero editable.
pub fn preparar_item_blacklist(input: &Value) -> Result<Value, String> {
    let titulo = str_val(input, "titulo");
    let regla = str_val(input, "reglaAlcance");
    if titulo.len() < 4 || regla.len() < 4 {
        return Err("El título y la regla de alcance son obligatorios.".to_string());
    }

    let tipo_raw = str_val(input, "tipoRegla");
    let tipo = match tipo_raw.as_str() {
        "bloqueado" | "costo_tercero" | "exclusion" => tipo_raw,
        _ => "costo_tercero".to_string(),
    };

    let codigo = slug_codigo(&str_val(input, "codigo"), &slug_codigo(&titulo, "REG_CUSTOM"));
    let cat_raw = str_val(input, "categoria");
    let categoria = if cat_raw.is_empty() { "General".to_string() } else { cat_raw };
    let costo_raw = str_val(input, "costoAdicionalTipo");
    let costo = if costo_raw.is_empty() {
        "A cargo del cliente".to_string()
    } else {
        costo_raw
    };

    Ok(json!({
        "codigo": codigo,
        "categoria": categoria.chars().take(60).collect::<String>(),
        "tipoRegla": tipo,
        "titulo": titulo.chars().take(160).collect::<String>(),
        "reglaAlcance": regla.chars().take(360).collect::<String>(),
        "costoAdicionalTipo": costo.chars().take(120).collect::<String>(),
        "activo": input.get("activo").and_then(|v| v.as_bool()).unwrap_or(true),
        "updatedAt": ahora_iso_utc(),
    }))
}

/// Valida y calcula horas y precio sugerido de una plantilla rápida de propuesta.
pub fn preparar_plantilla_propuesta(input: &Value) -> Result<Value, String> {
    let titulo = str_val(input, "titulo");
    let plataforma = str_val(input, "plataforma");
    if titulo.len() < 4 || plataforma.is_empty() {
        return Err("La plantilla requiere título y plataforma.".to_string());
    }

    let modulos_raw = input
        .get("modulos")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "La plantilla debe incluir al menos un módulo.".to_string())?;
    if modulos_raw.is_empty() {
        return Err("La plantilla debe incluir al menos un módulo.".to_string());
    }

    let mut horas_totales = 0.0_f64;
    let mut modulos_norm = Vec::new();
    for m in modulos_raw {
        let name = str_val(m, "name");
        if name.is_empty() {
            return Err("Todos los módulos de la plantilla deben tener nombre.".to_string());
        }
        let hrs = m.get("horasEstimadas").and_then(|v| v.as_f64()).unwrap_or(0.0);
        if !hrs.is_finite() || hrs <= 0.0 {
            return Err("Las horas de cada módulo deben ser mayores a cero.".to_string());
        }
        horas_totales += hrs;
        modulos_norm.push(json!({
            "name": name,
            "description": str_val(m, "description"),
            "horasEstimadas": hrs,
        }));
    }

    let tarifa = input.get("tarifaHoraBase").and_then(|v| v.as_f64()).unwrap_or(25.0);
    if !tarifa.is_finite() || tarifa <= 0.0 {
        return Err("La tarifa horaria debe ser mayor a cero.".to_string());
    }
    let riesgo = input
        .get("margenRiesgoPercent")
        .and_then(|v| v.as_f64())
        .unwrap_or(10.0)
        .clamp(0.0, 60.0);
    let precio_base = ((horas_totales * tarifa) * (1.0 + riesgo / 100.0)).round().max(1.0);
    let codigo = slug_codigo(&str_val(input, "codigo"), &slug_codigo(&titulo, "TPL_CUSTOM"));
    let p_terms = str_val(input, "paymentTerms");
    let payment_terms = if p_terms.is_empty() {
        "50% Seña al aprobar · 50% Contra Demo aprobada".to_string()
    } else {
        p_terms
    };

    Ok(json!({
        "codigo": codigo,
        "titulo": titulo.chars().take(160).collect::<String>(),
        "plataforma": plataforma,
        "stackRecomendado": str_val(input, "stackRecomendado"),
        "requerimientos": str_val(input, "requerimientos"),
        "modulos": modulos_norm,
        "horasTotales": horas_totales,
        "tarifaHoraBase": tarifa,
        "margenRiesgoPercent": riesgo,
        "precioBaseSugerido": precio_base,
        "currency": if str_val(input, "currency") == "ARS" { "ARS" } else { "USD" },
        "deliveryDays": input.get("deliveryDays").and_then(|v| v.as_i64()).unwrap_or(20).clamp(3, 180),
        "warrantyDays": input.get("warrantyDays").and_then(|v| v.as_i64()).unwrap_or(30).clamp(15, 365),
        "paymentTerms": payment_terms,
        "esDefault": input.get("esDefault").and_then(|v| v.as_bool()).unwrap_or(false),
        "updatedAt": ahora_iso_utc(),
    }))
}

/// Genera el documento listo para `proposals` a partir de una plantilla rápida y datos del cliente.
pub fn construir_propuesta_desde_plantilla(
    plantilla: &Value,
    input: &Value,
) -> Result<(Value, String), String> {
    let client_name = str_val(input, "clientName");
    if client_name.is_empty() {
        return Err("El cliente es obligatorio para emitir la propuesta rápida.".to_string());
    }
    let precio_base = plantilla
        .get("precioBaseSugerido")
        .and_then(|v| v.as_f64())
        .filter(|v| *v > 0.0)
        .ok_or_else(|| "La plantilla no posee precio base válido.".to_string())?;
    let desc = input
        .get("descuentoPercent")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    if !desc.is_finite() || !(0.0..=50.0).contains(&desc) {
        return Err("El descuento permitido es de 0% a 50%.".to_string());
    }

    let total_final = (precio_base * (1.0 - desc / 100.0)).round().max(1.0);
    let token = generar_token_propuesta();
    let ahora = ahora_iso_utc();
    let delivery_days = plantilla.get("deliveryDays").and_then(|v| v.as_i64()).unwrap_or(20).clamp(3, 180);
    let warranty_days = plantilla.get("warrantyDays").and_then(|v| v.as_i64()).unwrap_or(30).clamp(15, 365);
    let valid_days = input.get("validDays").and_then(|v| v.as_i64()).unwrap_or(15).clamp(3, 180);

    let modulos: Vec<Value> = plantilla
        .get("modulos")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|m| {
                    json!({
                        "name": str_val(m, "name"),
                        "description": str_val(m, "description"),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let t_input = str_val(input, "tituloProyecto");
    let titulo_final = if t_input.is_empty() {
        str_val(plantilla, "titulo")
    } else {
        t_input
    };

    let payload = json!({
        "token": token,
        "clientId": str_val(input, "clientId"),
        "title": titulo_final,
        "clientPreviewName": client_name,
        "clientPreviewEmail": str_val(input, "clientEmail"),
        "objective": str_val(plantilla, "requerimientos"),
        "modules": modulos,
        "techStack": str_val(plantilla, "stackRecomendado"),
        "platform": str_val(plantilla, "plataforma"),
        "persistence": "Cloud Firestore + Backend WolfTeI",
        "phases": [
            { "label": "Configuración y Branding", "weeks": "1 semana" },
            { "label": "Puesta a Punto, QA y Demo", "weeks": "1-2 semanas" }
        ],
        "totalAmount": total_final,
        "currency": if str_val(plantilla, "currency") == "ARS" { "ARS" } else { "USD" },
        "discountPercent": desc,
        "discountReason": str_val(input, "motivoDescuento"),
        "paymentTerms": str_val(plantilla, "paymentTerms"),
        "deliveryDays": delivery_days,
        "validDays": valid_days,
        "warrantyDays": warranty_days,
        "plantillaCodigo": str_val(plantilla, "codigo"),
        "costosTercerosExcluidos": input.get("costosTercerosExcluidos").cloned().unwrap_or_else(|| json!([])),
        "status": "enviado",
        "createdAt": ahora,
        "updatedAt": ahora,
        "expiresAt": sumar_dias_iso_utc(valid_days),
    });

    Ok((payload, token))
}

#[cfg(test)]
#[path = "flujo_plantillas_tests.rs"]
mod tests;
