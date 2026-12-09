use crate::core::fecha_util::{ahora_iso_utc, sumar_dias_iso_utc};
use rand::RngCore;
use serde_json::{json, Value};

/// Genera token CSPRNG único para visor comercial de propuesta (`wlf-XXXXXXXX`) (OWASP A02).
pub fn generar_token_propuesta() -> String {
    let mut bytes = [0u8; 4];
    rand::rng().fill_bytes(&mut bytes);
    let hex: String = bytes.iter().map(|b| format!("{:02x}", b)).collect();
    format!("wlf-{}", hex)
}

/// Genera token CSPRNG único para visor de informe técnico (`inf-XXXXXXXXXXXX`) (OWASP A02).
pub fn generar_token_informe() -> String {
    let mut bytes = [0u8; 6];
    rand::rng().fill_bytes(&mut bytes);
    let hex: String = bytes.iter().map(|b| format!("{:02x}", b)).collect();
    format!("inf-{}", hex)
}

/// Normaliza una nueva propuesta comercial asignando token seguro y fecha de vencimiento.
pub fn preparar_nueva_propuesta(mut input: Value) -> Result<(Value, String), String> {
    let Some(obj) = input.as_object_mut() else {
        return Err("Formato de propuesta inválido.".to_string());
    };
    obj.remove("id");

    let token = obj
        .get("token")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(generar_token_propuesta);

    let title = obj
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Propuesta Comercial")
        .to_string();

    let valid_days = obj.get("validDays").and_then(|v| v.as_i64()).unwrap_or(15).clamp(1, 365);
    let ahora = ahora_iso_utc();
    let expira = sumar_dias_iso_utc(valid_days);

    obj.insert("token".into(), Value::String(token.clone()));
    obj.insert("title".into(), Value::String(title));
    obj.insert("validDays".into(), json!(valid_days));
    if !obj.contains_key("status") {
        obj.insert("status".into(), Value::String("borrador".into()));
    }
    obj.insert("createdAt".into(), Value::String(ahora.clone()));
    obj.insert("updatedAt".into(), Value::String(ahora));
    obj.insert("expiresAt".into(), Value::String(expira));

    Ok((input, token))
}

/// Valida y normaliza un nuevo informe diagnóstico generando token `inf-*` seguro.
pub fn preparar_nuevo_informe(mut input: Value) -> Result<(Value, String), String> {
    let Some(obj) = input.as_object_mut() else {
        return Err("Formato de informe técnico inválido.".to_string());
    };
    obj.remove("id");

    let titulo = obj
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string();
    if titulo.is_empty() {
        return Err("El título del informe técnico es obligatorio.".to_string());
    }

    let token = generar_token_informe();
    let ahora = ahora_iso_utc();
    obj.insert("title".into(), Value::String(titulo));
    obj.insert("token".into(), Value::String(token.clone()));
    if !obj.contains_key("status") {
        obj.insert("status".into(), Value::String("borrador".into()));
    }
    obj.insert("createdAt".into(), Value::String(ahora.clone()));
    obj.insert("updatedAt".into(), Value::String(ahora));

    Ok((input, token))
}

/// Valida y limpia un mensaje enviado desde la sección de contacto.
pub fn preparar_mensaje_contacto(input: &Value) -> Result<Value, String> {
    let Some(obj) = input.as_object() else {
        return Err("Formato de mensaje inválido.".to_string());
    };

    let name = obj.get("name").and_then(|v| v.as_str()).map(str::trim).unwrap_or("");
    let email = obj.get("email").and_then(|v| v.as_str()).map(str::trim).unwrap_or("");
    let message = obj.get("message").and_then(|v| v.as_str()).map(str::trim).unwrap_or("");
    if name.is_empty() || email.is_empty() || message.is_empty() {
        return Err("Nombre, correo y mensaje son obligatorios.".to_string());
    }

    Ok(json!({
        "name": name.chars().take(120).collect::<String>(),
        "email": email.chars().take(160).collect::<String>(),
        "subject": obj.get("subject").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(180).collect::<String>(),
        "message": message.chars().take(2000).collect::<String>(),
        "source": obj.get("source").and_then(|v| v.as_str()).unwrap_or("panel"),
        "createdAt": ahora_iso_utc(),
    }))
}

#[cfg(test)]
#[path = "comercial_core_tests.rs"]
mod tests;
