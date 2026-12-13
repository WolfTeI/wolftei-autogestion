use crate::database::firestore_codec::{
    documento_firestore_a_json, json_a_documento_firestore, validar_segmento_firestore,
};
use crate::database::firestore_http::{
    base_documents_url, crear_cliente_https, manejar_error_http, validar_url_firestore,
};
use serde_json::{json, Value};

/// Lee un documento puntual por colección e ID; retorna `None` si responde HTTP 404.
pub async fn obtener_documento(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
    doc_id: &str,
) -> Result<Option<Value>, String> {
    let base = base_documents_url(project_id)?;
    let col = validar_segmento_firestore(coleccion, "Colección")?;
    let id = validar_segmento_firestore(doc_id, "Documento")?;
    let url = validar_url_firestore(&format!("{}/{}/{}", base, col, id))?;

    let client = crear_cliente_https()?;
    let resp = client
        .get(url)
        .bearer_auth(id_token)
        .send()
        .await
        .map_err(|e| format!("Error de red consultando documento: {}", e))?;

    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    let ok_resp = manejar_error_http(resp).await?;
    let doc_json = ok_resp
        .json::<Value>()
        .await
        .map_err(|e| format!("JSON inválido desde Firestore: {}", e))?;

    Ok(documento_firestore_a_json(&doc_json).map(|(_, data)| data))
}

/// Lista documentos de una colección paginando de forma controlada (hasta 5 páginas).
pub async fn listar_coleccion(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
) -> Result<Vec<Value>, String> {
    let base = base_documents_url(project_id)?;
    let col = validar_segmento_firestore(coleccion, "Colección")?;
    let client = crear_cliente_https()?;

    let mut salida = Vec::new();
    let mut page_token: Option<String> = None;

    for _ in 0..5 {
        let mut url = validar_url_firestore(&format!("{}/{}", base, col))?;
        {
            let mut qp = url.query_pairs_mut();
            qp.append_pair("pageSize", "200");
            if let Some(pt) = &page_token {
                qp.append_pair("pageToken", pt);
            }
        }

        let resp = client
            .get(url)
            .bearer_auth(id_token)
            .send()
            .await
            .map_err(|e| format!("Error de red listando colección {}: {}", col, e))?;
        let ok_resp = manejar_error_http(resp).await?;
        let payload = ok_resp
            .json::<Value>()
            .await
            .map_err(|e| format!("JSON inválido listando {}: {}", col, e))?;

        if let Some(docs) = payload.get("documents").and_then(|d| d.as_array()) {
            salida.extend(
                docs.iter()
                    .filter_map(|doc| documento_firestore_a_json(doc).map(|(_, item)| item)),
            );
        }

        page_token = payload
            .get("nextPageToken")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        if page_token.is_none() {
            break;
        }
    }

    Ok(salida)
}

/// Consulta documentos mediante `:runQuery` parametrizado con límite explícito (OWASP A03).
pub async fn consultar_igualdad_con_limite(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
    campo: &str,
    valor: &str,
    limite: u32,
) -> Result<Vec<Value>, String> {
    let base = base_documents_url(project_id)?;
    let col = validar_segmento_firestore(coleccion, "Colección")?;
    let url = validar_url_firestore(&format!("{}:runQuery", base))?;

    let body = json!({
        "structuredQuery": {
            "from": [{ "collectionId": col }],
            "where": {
                "fieldFilter": {
                    "field": { "fieldPath": campo },
                    "op": "EQUAL",
                    "value": { "stringValue": valor }
                }
            },
            "limit": limite
        }
    });

    let resp = crear_cliente_https()?
        .post(url)
        .bearer_auth(id_token)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Error de red en consulta Firestore: {}", e))?;

    let ok_resp = manejar_error_http(resp).await?;
    let rows = ok_resp
        .json::<Value>()
        .await
        .map_err(|e| format!("JSON inválido en consulta Firestore: {}", e))?;

    Ok(rows
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| row.get("document"))
        .filter_map(|doc| documento_firestore_a_json(doc).map(|(_, item)| item))
        .collect())
}

/// Consulta documentos mediante `:runQuery` parametrizado hasta 250 resultados (cero concatenación - OWASP A03).
pub async fn consultar_igualdad(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
    campo: &str,
    valor: &str,
) -> Result<Vec<Value>, String> {
    consultar_igualdad_con_limite(project_id, id_token, coleccion, campo, valor, 250).await
}

/// Crea un nuevo documento en la colección con ID automático asignado por Firestore.
pub async fn crear_documento(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
    payload_json: &Value,
) -> Result<Value, String> {
    let base = base_documents_url(project_id)?;
    let col = validar_segmento_firestore(coleccion, "Colección")?;
    let url = validar_url_firestore(&format!("{}/{}", base, col))?;
    let body = json_a_documento_firestore(payload_json)?;

    let client = crear_cliente_https()?;
    let resp = client
        .post(url)
        .bearer_auth(id_token)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Error de red creando documento: {}", e))?;

    let ok_resp = manejar_error_http(resp).await?;
    let doc = ok_resp
        .json::<Value>()
        .await
        .map_err(|e| format!("JSON inválido tras crear documento: {}", e))?;

    documento_firestore_a_json(&doc)
        .map(|(_, data)| data)
        .ok_or_else(|| "No se pudo decodificar el documento creado.".to_string())
}

/// Actualiza campos específicos mediante `updateMask.fieldPaths` sin sobrescribir el resto del documento.
pub async fn actualizar_campos(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
    doc_id: &str,
    campos_json: &Value,
) -> Result<Value, String> {
    let base = base_documents_url(project_id)?;
    let col = validar_segmento_firestore(coleccion, "Colección")?;
    let id = validar_segmento_firestore(doc_id, "Documento")?;
    let body = json_a_documento_firestore(campos_json)?;

    let Some(obj) = campos_json.as_object() else {
        return Err("Los campos a actualizar deben ser un objeto JSON.".to_string());
    };
    if obj.is_empty() {
        return Err("No hay campos para actualizar.".to_string());
    }

    let mut url = validar_url_firestore(&format!("{}/{}/{}", base, col, id))?;
    {
        let mut qp = url.query_pairs_mut();
        for key in obj.keys() {
            qp.append_pair("updateMask.fieldPaths", key);
        }
    }

    let client = crear_cliente_https()?;
    let resp = client
        .patch(url)
        .bearer_auth(id_token)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Error de red actualizando documento: {}", e))?;

    let ok_resp = manejar_error_http(resp).await?;
    let doc = ok_resp
        .json::<Value>()
        .await
        .map_err(|e| format!("JSON inválido tras actualizar: {}", e))?;

    documento_firestore_a_json(&doc)
        .map(|(_, data)| data)
        .ok_or_else(|| "No se pudo decodificar el documento actualizado.".to_string())
}

/// Guarda o reemplaza por completo un documento con ID explícito (útil para caché anual).
pub async fn guardar_documento_id(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
    doc_id: &str,
    payload_json: &Value,
) -> Result<(), String> {
    let base = base_documents_url(project_id)?;
    let col = validar_segmento_firestore(coleccion, "Colección")?;
    let id = validar_segmento_firestore(doc_id, "Documento")?;
    let url = validar_url_firestore(&format!("{}/{}/{}", base, col, id))?;
    let body = json_a_documento_firestore(payload_json)?;

    let client = crear_cliente_https()?;
    let resp = client
        .patch(url)
        .bearer_auth(id_token)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Error de red guardando documento: {}", e))?;

    manejar_error_http(resp).await?;
    Ok(())
}

/// Elimina permanentemente un documento de Firestore por colección e ID.
pub async fn eliminar_documento(
    project_id: &str,
    id_token: &str,
    coleccion: &str,
    doc_id: &str,
) -> Result<(), String> {
    let base = base_documents_url(project_id)?;
    let col = validar_segmento_firestore(coleccion, "Colección")?;
    let id = validar_segmento_firestore(doc_id, "Documento")?;
    let url = validar_url_firestore(&format!("{}/{}/{}", base, col, id))?;

    let client = crear_cliente_https()?;
    let resp = client
        .delete(url)
        .bearer_auth(id_token)
        .send()
        .await
        .map_err(|e| format!("Error de red eliminando documento: {}", e))?;

    manejar_error_http(resp).await?;
    Ok(())
}
