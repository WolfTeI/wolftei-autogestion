use crate::core::fecha_util::ahora_iso_utc;
pub use crate::core::finanzas_core_egresos::{
    preparar_confirmacion_pago_egreso, preparar_nuevo_gasto,
};
use crate::core::generar_id_csprng;
use serde_json::{json, Map, Value};

/// Genera un número de recibo único criptográficamente seguro (`REC-YYMMDD-XXXXXX`) (OWASP A02).
pub fn generar_numero_recibo_csprng() -> String {
    let hoy = ahora_iso_utc();
    let hex = generar_id_csprng("", 3, true);
    format!("REC-{}{}{}-{}", &hoy[2..4], &hoy[5..7], &hoy[8..10], hex)
}

/// Convierte un monto pagado en `moneda_pago` a la moneda del contrato (`moneda_contrato`) usando `tipo_cambio`.
pub fn equivalente_en_moneda_contrato(
    monto: f64,
    moneda_pago: &str,
    moneda_contrato: &str,
    tipo_cambio: f64,
) -> f64 {
    if moneda_pago == moneda_contrato {
        return monto;
    }
    let tc = if tipo_cambio.is_finite() && tipo_cambio > 1.0 {
        tipo_cambio
    } else {
        1.0
    };
    if moneda_contrato == "USD" && moneda_pago == "ARS" {
        return (monto / tc * 100.0).round() / 100.0;
    }
    if moneda_contrato == "ARS" && moneda_pago == "USD" {
        return (monto * tc * 100.0).round() / 100.0;
    }
    monto
}

/// Valida y normaliza un cobro nuevo antes de registrarlo en `payments`.
pub fn preparar_nuevo_pago(input: &Value) -> Result<Value, String> {
    let Some(obj) = input.as_object() else {
        return Err("Datos de cobro inválidos.".to_string());
    };

    let amount = obj
        .get("amount")
        .and_then(|v| v.as_f64())
        .ok_or_else(|| "El monto del cobro debe ser numérico.".to_string())?;
    if !amount.is_finite() || amount <= 0.0 {
        return Err("El monto del cobro debe ser mayor a cero.".to_string());
    }

    let receipt = obj
        .get("receiptNumber")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(generar_numero_recibo_csprng);

    let moneda_pago = if obj.get("currency").and_then(|v| v.as_str()) == Some("ARS") {
        "ARS"
    } else {
        "USD"
    };
    let moneda_contrato = obj
        .get("contractCurrency")
        .and_then(|v| v.as_str())
        .filter(|s| *s == "ARS" || *s == "USD")
        .unwrap_or(moneda_pago);
    let tc = obj.get("exchangeRate").and_then(|v| v.as_f64()).unwrap_or(1.0);
    if !tc.is_finite() || tc <= 0.0 {
        return Err("La cotización debe ser mayor a cero.".to_string());
    }
    if moneda_pago != moneda_contrato && tc <= 1.0 {
        return Err(
            "Indicá la cotización del dólar (ej: 1250) para imputar un pago en pesos sobre contrato USD o viceversa."
                .to_string(),
        );
    }

    let equiv_contrato = equivalente_en_moneda_contrato(amount, moneda_pago, moneda_contrato, tc);

    let ahora = ahora_iso_utc();
    let fecha_hoy = &ahora[..10];
    let fecha_cobro = obj
        .get("fechaCobro")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| s.len() >= 10 && s.as_bytes().get(4) == Some(&b'-') && s.as_bytes().get(7) == Some(&b'-'))
        .map(|s| &s[..10])
        .unwrap_or(fecha_hoy);

    Ok(json!({
        "propuestaId": obj.get("propuestaId").cloned().unwrap_or(Value::Null),
        "clientId": obj.get("clientId").cloned().unwrap_or(Value::Null),
        "amount": amount,
        "currency": moneda_pago,
        "contractCurrency": moneda_contrato,
        "exchangeRate": tc,
        "montoEquivalenteContrato": equiv_contrato,
        "concept": obj.get("concept").and_then(|v| v.as_str()).unwrap_or("anticipo"),
        "paymentMethod": obj.get("paymentMethod").and_then(|v| v.as_str()).unwrap_or("transferencia"),
        "receiptNumber": receipt,
        "fechaCobro": fecha_cobro,
        "periodoMes": &fecha_cobro[..7],
        "notes": obj.get("notes").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(400).collect::<String>(),
        "createdAt": ahora,
        "updatedAt": ahora,
    }))
}

/// Calcula los campos a actualizar en el Proyecto considerando si el saldo total quedó cubierto.
/// Libera proyectos `esperando_anticipo` hacia `en_progreso` y cierra proyectos en
/// `pago_final_pendiente` (o `demo_cliente` con saldo total cubierto) hacia `entregado`.
pub fn calcular_sync_proyecto_al_pagar(
    concepto: &str,
    estado_proyecto_actual: &str,
    saldo_cubierto: bool,
) -> Option<Value> {
    let mut patch = Map::new();
    let ahora = ahora_iso_utc();

    if concepto == "anticipo" || concepto == "total" {
        patch.insert("anticipoCobrado".into(), Value::Bool(true));
        if estado_proyecto_actual == "esperando_anticipo" {
            patch.insert("status".into(), Value::String("en_progreso".into()));
            patch.insert("currentPhase".into(), Value::String("Desarrollo".into()));
        }
    }

    if concepto == "saldo" || concepto == "total" || saldo_cubierto {
        if concepto == "saldo" || concepto == "total" {
            patch.insert("saldoCobrado".into(), Value::Bool(true));
        }

        let listo_para_entrega = estado_proyecto_actual == "pago_final_pendiente"
            || (estado_proyecto_actual == "demo_cliente"
                && (concepto == "total" || saldo_cubierto));

        if listo_para_entrega {
            patch.insert("saldoCobrado".into(), Value::Bool(true));
            patch.insert("status".into(), Value::String("entregado".into()));
            patch.insert("currentPhase".into(), Value::String("Entregado / Garantía 30d".into()));
            patch.insert("fechaEntrega".into(), Value::String(ahora.clone()));
            patch.insert("endDate".into(), Value::String(ahora[..10].to_string()));
            patch.insert("actaGarantiaFecha".into(), Value::String(ahora.clone()));
        }
    }

    if patch.is_empty() {
        return None;
    }
    patch.insert("updatedAt".into(), Value::String(ahora));
    Some(Value::Object(patch))
}

/// Resuelve el `clientId` real para un pago huérfano cruzando propuestas y proyectos.
pub fn resolver_cliente_pago_huerfano(
    pago: &Value,
    propuestas: &[Value],
    proyectos: &[Value],
) -> Option<String> {
    if pago
        .get("clientId")
        .and_then(|v| v.as_str())
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
    {
        return None;
    }

    let prop_id = pago.get("propuestaId").and_then(|v| v.as_str())?;
    if let Some(p) = propuestas
        .iter()
        .find(|p| p.get("id").and_then(|v| v.as_str()) == Some(prop_id))
    {
        if let Some(cid) = p.get("clientId").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
            return Some(cid.to_string());
        }
    }

    proyectos
        .iter()
        .find(|pj| {
            pj.get("propuestaId").and_then(|v| v.as_str()) == Some(prop_id)
                || pj.get("id").and_then(|v| v.as_str()) == Some(prop_id)
        })
        .and_then(|pj| pj.get("clientId").and_then(|v| v.as_str()))
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

#[cfg(test)]
#[path = "finanzas_core_tests.rs"]
mod tests;
