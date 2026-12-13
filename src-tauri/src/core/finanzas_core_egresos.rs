use crate::core::fecha_util::ahora_iso_utc;
use serde_json::{json, Value};

/// Valida y normaliza un registro de gasto, inversión, sueldo o retiro de capital en `expenses`.
pub fn preparar_nuevo_gasto(input: &Value) -> Result<Value, String> {
    let Some(obj) = input.as_object() else {
        return Err("Datos de egreso inválidos.".to_string());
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
        return Err("El concepto del egreso es obligatorio.".to_string());
    }

    let monto = obj
        .get("monto")
        .and_then(|v| v.as_f64())
        .ok_or_else(|| "El monto debe ser numérico.".to_string())?;
    if !monto.is_finite() || monto <= 0.0 {
        return Err("El monto debe ser mayor a cero.".to_string());
    }

    let tipo_destino = match obj
        .get("tipoDestino")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("gasto_operativo")
    {
        val @ ("gasto_operativo" | "inversion" | "sueldo_honorario" | "retiro_capital") => val,
        other => return Err(format!("Destino contable no válido: {other}")),
    };

    let estado_pago = match obj
        .get("estadoPago")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("pagado")
    {
        "pendiente_pago" => "pendiente_pago",
        "pagado" | "" => "pagado",
        other => return Err(format!("Estado de pago no válido: {other}")),
    };

    let ahora = ahora_iso_utc();
    let fecha_hoy = &ahora[..10];
    let fecha = obj
        .get("fecha")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| s.len() >= 7)
        .unwrap_or(fecha_hoy);

    let periodo_mes = obj
        .get("periodoMes")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| s.len() == 7 && s.as_bytes().get(4) == Some(&b'-'))
        .map(str::to_string)
        .unwrap_or_else(|| fecha[..7].to_string());

    let beneficiario: String = obj
        .get("beneficiario")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(120)
        .collect();

    let fecha_pago = if estado_pago == "pagado" {
        Value::String(
            obj.get("fechaPago")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(fecha)
                .to_string(),
        )
    } else {
        Value::Null
    };

    Ok(json!({
        "fecha": fecha,
        "periodoMes": periodo_mes,
        "concepto": concepto,
        "monto": monto,
        "currency": if obj.get("currency").and_then(|v| v.as_str()) == Some("ARS") { "ARS" } else { "USD" },
        "tipoCambio": obj.get("tipoCambio").and_then(|v| v.as_f64()).unwrap_or(1.0),
        "categoria": obj.get("categoria").and_then(|v| v.as_str()).unwrap_or("otro"),
        "tipoDestino": tipo_destino,
        "estadoPago": estado_pago,
        "fechaPago": fecha_pago,
        "beneficiario": if beneficiario.is_empty() { Value::Null } else { Value::String(beneficiario) },
        "origenArea": obj.get("origenArea").and_then(|v| v.as_str()).unwrap_or("ADM_PAG"),
        "metodoPago": obj.get("metodoPago").and_then(|v| v.as_str()).unwrap_or("transferencia"),
        "comprobanteRef": obj.get("comprobanteRef").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(80).collect::<String>(),
        "proyectoId": obj.get("proyectoId").cloned().unwrap_or(Value::Null),
        "proyectoTitulo": obj.get("proyectoTitulo").cloned().unwrap_or(Value::Null),
        "notas": obj.get("notas").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(400).collect::<String>(),
        "createdAt": ahora,
        "updatedAt": ahora,
    }))
}

/// Construye el parche de confirmación cuando Tesorería (`ADM_PAG`) paga una orden emitida por RRHH.
pub fn preparar_confirmacion_pago_egreso(
    actual: &Value,
    confirmacion: &Value,
    pagador: &str,
) -> Result<Value, String> {
    if actual.get("estadoPago").and_then(|v| v.as_str()) == Some("pagado") {
        return Err("Esta orden ya figura como pagada.".to_string());
    }
    let ahora = ahora_iso_utc();
    let fecha_pago = confirmacion
        .get("fechaPago")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| s.len() >= 10)
        .unwrap_or(&ahora[..10]);
    let metodo = confirmacion
        .get("metodoPago")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            actual
                .get("metodoPago")
                .and_then(|v| v.as_str())
                .unwrap_or("transferencia")
        });
    let comp: String = confirmacion
        .get("comprobanteRef")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(80)
        .collect();

    Ok(json!({
        "estadoPago": "pagado",
        "fechaPago": fecha_pago,
        "metodoPago": metodo,
        "comprobanteRef": comp,
        "pagadoPorNombre": pagador,
        "updatedAt": ahora,
    }))
}
