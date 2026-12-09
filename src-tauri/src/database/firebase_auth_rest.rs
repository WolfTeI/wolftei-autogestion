use reqwest::redirect::Policy;
use serde_json::{json, Value};
use std::time::Duration;
use url::Url;

const HOST_IDENTITY_TOOLKIT: &str = "identitytoolkit.googleapis.com";

/// Registra un nuevo usuario en Firebase Auth mediante Identity Toolkit REST API
/// sin alterar la sesión desktop actual del administrador ni exponer API keys hardcodeadas (OWASP A10).
pub async fn registrar_usuario_firebase_auth(
    api_key: &str,
    email: &str,
    password: &str,
) -> Result<String, String> {
    let key = api_key.trim();
    if key.is_empty() {
        return Err("No hay apiKey de Firebase disponible en la sesión actual.".to_string());
    }

    let mut parsed = Url::parse(&format!(
        "https://{}/v1/accounts:signUp",
        HOST_IDENTITY_TOOLKIT
    ))
    .map_err(|e| format!("URL Auth inválida: {}", e))?;

    if parsed.scheme() != "https" || parsed.host_str() != Some(HOST_IDENTITY_TOOLKIT) {
        return Err("Destino no autorizado para registro de identidad.".to_string());
    }
    parsed.query_pairs_mut().append_pair("key", key);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(Policy::none())
        .build()
        .map_err(|e| format!("Error inicializando cliente HTTP Auth: {}", e))?;

    let resp = client
        .post(parsed)
        .json(&json!({
            "email": email.trim().to_lowercase(),
            "password": password,
            "returnSecureToken": false
        }))
        .send()
        .await
        .map_err(|e| format!("Error de red registrando usuario en Firebase Auth: {}", e))?;

    let status = resp.status();
    let cuerpo = resp.json::<Value>().await.unwrap_or(Value::Null);
    if !status.is_success() {
        let msg = cuerpo
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(|m| m.as_str())
            .unwrap_or("Error al crear cuenta en Firebase Auth");
        if msg.contains("EMAIL_EXISTS") {
            return Err("Ya existe una cuenta registrada con ese correo electrónico.".to_string());
        }
        return Err(format!("Error Firebase Auth: {}", msg));
    }

    cuerpo
        .get("localId")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .ok_or_else(|| "Firebase Auth no devolvió el UID del nuevo usuario.".to_string())
}
