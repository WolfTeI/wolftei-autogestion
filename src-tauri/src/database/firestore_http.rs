use crate::database::firestore_codec::validar_segmento_firestore;
use reqwest::redirect::Policy;
use serde_json::Value;
use std::time::Duration;
use url::Url;

const HOST_FIRESTORE_AUTORIZADO: &str = "firestore.googleapis.com";

/// Construye un cliente HTTPS estricto sin redirecciones contra Firestore API (OWASP A10).
pub fn crear_cliente_https() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(Policy::none())
        .build()
        .map_err(|e| format!("Error inicializando cliente HTTP Firestore: {}", e))
}

/// Valida que la URL generada apunte estrictamente a `https://firestore.googleapis.com`.
pub fn validar_url_firestore(url_str: &str) -> Result<Url, String> {
    let parsed = Url::parse(url_str).map_err(|e| format!("URL Firestore inválida: {}", e))?;
    if parsed.scheme() != "https" || parsed.host_str() != Some(HOST_FIRESTORE_AUTORIZADO) {
        return Err("Destino no autorizado para Firestore REST.".to_string());
    }
    Ok(parsed)
}

/// Construye la URL base del documento raíz en Firestore v1.
pub fn base_documents_url(project_id: &str) -> Result<String, String> {
    let pid = validar_segmento_firestore(project_id, "projectId")?;
    Ok(format!(
        "https://{}/v1/projects/{}/databases/(default)/documents",
        HOST_FIRESTORE_AUTORIZADO, pid
    ))
}

/// Extrae un mensaje legible ante errores HTTP de Firestore sin exponer internals.
pub async fn manejar_error_http(resp: reqwest::Response) -> Result<reqwest::Response, String> {
    let status = resp.status();
    if status.is_success() {
        return Ok(resp);
    }
    let cuerpo = resp.text().await.unwrap_or_default();
    let detalle = serde_json::from_str::<Value>(&cuerpo)
        .ok()
        .and_then(|v| {
            v.get("error")
                .and_then(|e| e.get("message"))
                .and_then(|m| m.as_str())
                .map(str::to_string)
        })
        .unwrap_or_else(|| format!("HTTP {}", status.as_u16()));
    Err(format!("Error Firestore ({}): {}", status.as_u16(), detalle))
}
