use serde_json::{json, Map, Number, Value};

/// Valida identificadores de proyecto, colección o documento evitando path-traversal (OWASP A01/A03).
pub fn validar_segmento_firestore(segmento: &str, etiqueta: &str) -> Result<String, String> {
    let trimmed = segmento.trim();
    if trimmed.is_empty() || trimmed.len() > 128 {
        return Err(format!("{} inválido o vacío.", etiqueta));
    }
    let valido = trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.');
    if !valido || trimmed == "." || trimmed == ".." {
        return Err(format!("{} contiene caracteres no permitidos.", etiqueta));
    }
    Ok(trimmed.to_string())
}

/// Convierte un valor `serde_json::Value` estándar al formato tipado de Firestore REST API.
pub fn json_a_firestore_value(val: &Value) -> Value {
    match val {
        Value::Null => json!({ "nullValue": Value::Null }),
        Value::Bool(b) => json!({ "booleanValue": b }),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                json!({ "integerValue": i.to_string() })
            } else {
                json!({ "doubleValue": n.as_f64().unwrap_or(0.0) })
            }
        }
        Value::String(s) => json!({ "stringValue": s }),
        Value::Array(arr) => {
            let values: Vec<Value> = arr.iter().map(json_a_firestore_value).collect();
            json!({ "arrayValue": { "values": values } })
        }
        Value::Object(map) => {
            let mut fields = Map::new();
            for (k, v) in map {
                fields.insert(k.clone(), json_a_firestore_value(v));
            }
            json!({ "mapValue": { "fields": fields } })
        }
    }
}

/// Serializa un objeto JSON plano como documento Firestore `{ "fields": ... }`.
pub fn json_a_documento_firestore(val: &Value) -> Result<Value, String> {
    let Some(obj) = val.as_object() else {
        return Err("El documento debe ser un objeto JSON.".to_string());
    };
    let mut fields = Map::new();
    for (k, v) in obj {
        fields.insert(k.clone(), json_a_firestore_value(v));
    }
    Ok(json!({ "fields": fields }))
}

/// Decodifica un atributo tipado de Firestore REST API hacia `serde_json::Value` estándar.
pub fn firestore_value_a_json(val: &Value) -> Value {
    let Some(obj) = val.as_object() else {
        return Value::Null;
    };
    if let Some(s) = obj.get("stringValue").and_then(|v| v.as_str()) {
        return Value::String(s.to_string());
    }
    if let Some(b) = obj.get("booleanValue").and_then(|v| v.as_bool()) {
        return Value::Bool(b);
    }
    if let Some(i_str) = obj.get("integerValue").and_then(|v| v.as_str()) {
        if let Ok(i) = i_str.parse::<i64>() {
            return Value::Number(Number::from(i));
        }
    }
    if let Some(i_num) = obj.get("integerValue").and_then(|v| v.as_i64()) {
        return Value::Number(Number::from(i_num));
    }
    if let Some(d) = obj.get("doubleValue").and_then(|v| v.as_f64()) {
        if let Some(n) = Number::from_f64(d) {
            return Value::Number(n);
        }
    }
    if let Some(ts) = obj.get("timestampValue").and_then(|v| v.as_str()) {
        return Value::String(ts.to_string());
    }
    if let Some(arr) = obj
        .get("arrayValue")
        .and_then(|a| a.get("values"))
        .and_then(|v| v.as_array())
    {
        return Value::Array(arr.iter().map(firestore_value_a_json).collect());
    }
    if let Some(fields) = obj
        .get("mapValue")
        .and_then(|m| m.get("fields"))
        .and_then(|f| f.as_object())
    {
        let mut out = Map::new();
        for (k, v) in fields {
            out.insert(k.clone(), firestore_value_a_json(v));
        }
        return Value::Object(out);
    }
    Value::Null
}

/// Convierte un documento Firestore (`{ name, fields }`) en `(doc_id, json_objeto)`.
pub fn documento_firestore_a_json(doc: &Value) -> Option<(String, Value)> {
    let name = doc.get("name").and_then(|v| v.as_str())?;
    let id = name.rsplit('/').next()?.to_string();
    let mut out = Map::new();
    out.insert("id".to_string(), Value::String(id.clone()));

    if let Some(fields) = doc.get("fields").and_then(|v| v.as_object()) {
        for (k, v) in fields {
            out.insert(k.clone(), firestore_value_a_json(v));
        }
    }
    Some((id, Value::Object(out)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rechaza_rutas_con_path_traversal_o_caracteres_peligrosos() {
        assert!(validar_segmento_firestore("calendar_events", "Colección").is_ok());
        assert!(validar_segmento_firestore("../usuarios", "Colección").is_err());
        assert!(validar_segmento_firestore("a/b", "Documento").is_err());
        assert!(validar_segmento_firestore("doc?x=1", "Documento").is_err());
    }

    #[test]
    fn roundtrip_documento_firestore_mantiene_tipos_y_id() {
        let original = json!({
            "titulo": "Reunión",
            "anio": 2026,
            "bloqueaAgenda": true,
            "tags": ["cliente", "urgente"],
            "meta": { "origen": "proyecto" }
        });

        let encoded = json_a_documento_firestore(&original).unwrap();
        let doc_rest = json!({
            "name": "projects/demo/databases/(default)/documents/calendar_events/ev123",
            "fields": encoded["fields"]
        });

        let (id, decoded) = documento_firestore_a_json(&doc_rest).unwrap();
        assert_eq!(id, "ev123");
        assert_eq!(decoded["id"], "ev123");
        assert_eq!(decoded["titulo"], "Reunión");
        assert_eq!(decoded["anio"], 2026);
        assert_eq!(decoded["bloqueaAgenda"], true);
        assert_eq!(decoded["tags"][1], "urgente");
        assert_eq!(decoded["meta"]["origen"], "proyecto");
    }
}
