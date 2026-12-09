use crate::core::fecha_util::ahora_iso_utc;
use serde_json::{json, Value};

/// Prepara creación o actualización de una aplicación en tiendas eliminando campos nulos redundantes.
pub fn preparar_app_store(mut input: Value, es_creacion: bool) -> Result<Value, String> {
    let Some(obj) = input.as_object_mut() else {
        return Err("Datos de aplicación inválidos.".to_string());
    };
    obj.remove("id");

    if es_creacion {
        let nombre = obj
            .get("nombre")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("")
            .chars()
            .take(160)
            .collect::<String>();
        if nombre.is_empty() {
            return Err("El nombre de la aplicación es obligatorio.".to_string());
        }
        obj.insert("nombre".into(), Value::String(nombre));
        if !obj.contains_key("createdAt") {
            obj.insert("createdAt".into(), Value::String(ahora_iso_utc()));
        }
    }

    obj.insert("updatedAt".into(), Value::String(ahora_iso_utc()));
    Ok(input)
}

/// Valida y normaliza la configuración promocional global (`settings/global`).
pub fn preparar_settings_global(input: &Value) -> Result<Value, String> {
    let Some(obj) = input.as_object() else {
        return Err("Formato de configuración inválido.".to_string());
    };
    let promo_active = obj.get("promoActive").and_then(|v| v.as_bool()).unwrap_or(false);
    let descuento = obj
        .get("discountPercentage")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);

    if !descuento.is_finite() || !(0.0..=100.0).contains(&descuento) {
        return Err("El porcentaje de descuento debe estar entre 0 y 100.".to_string());
    }

    Ok(json!({
        "promoActive": promo_active,
        "promoEndDate": obj.get("promoEndDate").cloned().unwrap_or(Value::Null),
        "discountPercentage": descuento,
        "updatedAt": ahora_iso_utc(),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valida_app_store_y_rango_porcentaje_promocional() {
        assert!(preparar_app_store(json!({ "nombre": "  " }), true).is_err());
        let ok = preparar_app_store(json!({ "nombre": "  SERA  ", "plataforma": "microsoft_store" }), true).unwrap();
        assert_eq!(ok["nombre"], "SERA");

        assert!(preparar_settings_global(&json!({ "promoActive": true, "discountPercentage": 150 })).is_err());
        let promo = preparar_settings_global(&json!({ "promoActive": true, "discountPercentage": 20 })).unwrap();
        assert_eq!(promo["discountPercentage"], 20.0);
    }
}
