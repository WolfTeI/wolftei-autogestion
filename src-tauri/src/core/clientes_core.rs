use crate::core::fecha_util::ahora_iso_utc;
use crate::models::clientes::{Cliente, ServicioMantenimiento};
use rand::RngCore;
use serde_json::Value;

/// Genera un identificador único con entropía criptográfica CSPRNG para servicios recurrentes (OWASP A02).
pub fn generar_id_soporte() -> String {
    let mut bytes = [0u8; 6];
    rand::rng().fill_bytes(&mut bytes);
    let hex: String = bytes.iter().map(|b| format!("{:02x}", b)).collect();
    format!("sop_{}", hex)
}

/// Valida y normaliza un nuevo cliente antes de guardarlo en base de datos.
pub fn preparar_nuevo_cliente(mut input: Value) -> Result<Value, String> {
    let Some(obj) = input.as_object_mut() else {
        return Err("Formato de cliente inválido.".to_string());
    };
    obj.remove("id");

    let nombre_limpio: String = obj
        .get("name")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(160)
        .collect();
    if nombre_limpio.is_empty() {
        return Err("El nombre del cliente es obligatorio.".to_string());
    }

    let email_limpio: String = obj
        .get("email")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(160)
        .collect();
    if !email_limpio.is_empty() && !email_limpio.contains('@') {
        return Err("El correo electrónico del cliente no es válido.".to_string());
    }

    let ahora = ahora_iso_utc();
    obj.insert("name".into(), Value::String(nombre_limpio));
    obj.insert("email".into(), Value::String(email_limpio));
    if !obj.contains_key("reputationScore") {
        obj.insert("reputationScore".into(), Value::from(0));
    }
    if !obj.contains_key("reviewsCount") {
        obj.insert("reviewsCount".into(), Value::from(0));
    }
    obj.insert("createdAt".into(), Value::String(ahora.clone()));
    obj.insert("updatedAt".into(), Value::String(ahora));
    Ok(input)
}

/// Agrega un abono de mantenimiento al arreglo del cliente con validación e ID CSPRNG.
pub fn construir_lista_soporte_agregado(
    cliente: &Cliente,
    mut nuevo_servicio: Value,
) -> Result<Vec<ServicioMantenimiento>, String> {
    let Some(obj) = nuevo_servicio.as_object_mut() else {
        return Err("Datos del servicio de soporte inválidos.".to_string());
    };

    let ahora = ahora_iso_utc();
    obj.insert("id".into(), Value::String(generar_id_soporte()));
    obj.insert("createdAt".into(), Value::String(ahora.clone()));
    obj.insert("updatedAt".into(), Value::String(ahora));

    let item: ServicioMantenimiento = serde_json::from_value(nuevo_servicio)
        .map_err(|e| format!("Servicio de soporte incompleto: {}", e))?;

    let mut lista = cliente.servicios_soporte.clone().unwrap_or_default();
    lista.push(item);
    Ok(lista)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn rechaza_cliente_sin_nombre_o_con_email_mal_formado() {
        assert!(preparar_nuevo_cliente(json!({ "name": "  ", "email": "a@b.com" })).is_err());
        assert!(preparar_nuevo_cliente(json!({ "name": "Acme", "email": "invalido" })).is_err());
        let ok = preparar_nuevo_cliente(json!({ "name": "  Acme SA ", "email": "hi@acme.com" })).unwrap();
        assert_eq!(ok["name"], "Acme SA");
        assert!(ok.get("id").is_none());
    }

    #[test]
    fn genera_ids_soporte_unicos_con_csprng() {
        let a = generar_id_soporte();
        let b = generar_id_soporte();
        assert!(a.starts_with("sop_"));
        assert_ne!(a, b);
    }
}
