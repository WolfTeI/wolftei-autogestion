use crate::core::fecha_util::ahora_iso_utc;
use rand::RngCore;
use serde_json::{json, Map, Value};

/// Genera un número de recibo único criptográficamente seguro (`REC-YYMMDD-XXXXXX`) (OWASP A02).
pub fn generar_numero_recibo_csprng() -> String {
    let hoy = ahora_iso_utc();
    let yymmdd = format!("{}{}{}", &hoy[2..4], &hoy[5..7], &hoy[8..10]);
    let mut bytes = [0u8; 3];
    rand::rng().fill_bytes(&mut bytes);
    let hex: String = bytes.iter().map(|b| format!("{:02X}", b)).collect();
    format!("REC-{}-{}", yymmdd, hex)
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

    let ahora = ahora_iso_utc();
    Ok(json!({
        "propuestaId": obj.get("propuestaId").cloned().unwrap_or(Value::Null),
        "clientId": obj.get("clientId").cloned().unwrap_or(Value::Null),
        "amount": amount,
        "currency": obj.get("currency").and_then(|v| v.as_str()).unwrap_or("USD"),
        "exchangeRate": obj.get("exchangeRate").and_then(|v| v.as_f64()).unwrap_or(1.0),
        "concept": obj.get("concept").and_then(|v| v.as_str()).unwrap_or("anticipo"),
        "paymentMethod": obj.get("paymentMethod").and_then(|v| v.as_str()).unwrap_or("transferencia"),
        "receiptNumber": receipt,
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

/// Valida y normaliza un registro de gasto u orden de inversión en `expenses`.
pub fn preparar_nuevo_gasto(input: &Value) -> Result<Value, String> {
    let Some(obj) = input.as_object() else {
        return Err("Datos de gasto inválidos.".to_string());
    };

    let concepto: String = obj
        .get("concepto")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(180)
        .collect();
    if concepto.is_empty() {
        return Err("El concepto del gasto es obligatorio.".to_string());
    }

    let monto = obj
        .get("monto")
        .and_then(|v| v.as_f64())
        .ok_or_else(|| "El monto del gasto debe ser numérico.".to_string())?;
    if !monto.is_finite() || monto <= 0.0 {
        return Err("El monto del gasto debe ser mayor a cero.".to_string());
    }

    let ahora = ahora_iso_utc();
    let fecha_hoy = &ahora[..10];

    Ok(json!({
        "fecha": obj.get("fecha").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()).unwrap_or(fecha_hoy),
        "concepto": concepto,
        "monto": monto,
        "currency": obj.get("currency").and_then(|v| v.as_str()).unwrap_or("USD"),
        "tipoCambio": obj.get("tipoCambio").and_then(|v| v.as_f64()).unwrap_or(1.0),
        "categoria": obj.get("categoria").and_then(|v| v.as_str()).unwrap_or("otro"),
        "tipoDestino": obj.get("tipoDestino").and_then(|v| v.as_str()).unwrap_or("gasto_operativo"),
        "metodoPago": obj.get("metodoPago").and_then(|v| v.as_str()).unwrap_or("transferencia"),
        "comprobanteRef": obj.get("comprobanteRef").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(80).collect::<String>(),
        "proyectoId": obj.get("proyectoId").cloned().unwrap_or(Value::Null),
        "proyectoTitulo": obj.get("proyectoTitulo").cloned().unwrap_or(Value::Null),
        "notas": obj.get("notas").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(400).collect::<String>(),
        "createdAt": ahora,
        "updatedAt": ahora,
    }))
}

#[cfg(test)]
#[path = "finanzas_core_tests.rs"]
mod tests;
