use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;
use url::Url;

const HOSTS_FERIADOS_PERMITIDOS: &[&str] = &["api.argentinadatos.com", "date.nager.at"];

/// Representa un feriado nacional devuelto por fuentes oficiales abiertas de Argentina.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeriadoExternoDto {
    pub fecha: String,
    pub nombre: String,
    pub tipo: String,
}

/// Realiza una petición HTTPS segura contra una lista blanca estricta de dominios de feriados (OWASP A10).
async fn consultar_json_feriados(url_str: &str) -> Result<Value, String> {
    let parsed = Url::parse(url_str).map_err(|e| format!("URL inválida: {}", e))?;
    if parsed.scheme() != "https" {
        return Err("Solo se permiten consultas HTTPS.".to_string());
    }
    let host = parsed.host_str().unwrap_or("");
    if !HOSTS_FERIADOS_PERMITIDOS.contains(&host) {
        return Err("Dominio no autorizado para consulta de feriados.".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(Policy::none())
        .build()
        .map_err(|e| format!("No se pudo inicializar cliente HTTP: {}", e))?;

    let resp = client
        .get(parsed)
        .header("Accept", "application/json")
        .header("User-Agent", "WolfTeI-Autogestion/1.0")
        .send()
        .await
        .map_err(|e| format!("Error de red consultando feriados: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("El proveedor respondió HTTP {}", resp.status().as_u16()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("Respuesta JSON inválida: {}", e))
}

/// Normaliza la respuesta de `api.argentinadatos.com/v1/feriados/{anio}`.
fn parsear_argentina_datos(val: Value) -> Vec<FeriadoExternoDto> {
    let Some(arr) = val.as_array() else {
        return Vec::new();
    };
    arr.iter()
        .take(60)
        .filter_map(|item| {
            let fecha = item.get("fecha").and_then(|v| v.as_str()).unwrap_or("").trim();
            let nombre = item.get("nombre").and_then(|v| v.as_str()).unwrap_or("").trim();
            if fecha.len() != 10 || nombre.is_empty() {
                return None;
            }
            let tipo = item
                .get("tipo")
                .and_then(|v| v.as_str())
                .unwrap_or("inamovible")
                .trim();
            Some(FeriadoExternoDto {
                fecha: fecha.to_string(),
                nombre: nombre.chars().take(120).collect(),
                tipo: tipo.chars().take(30).collect(),
            })
        })
        .collect()
}

/// Normaliza la respuesta de respaldo `date.nager.at/api/v3/PublicHolidays/{anio}/AR`.
fn parsear_nager_date(val: Value) -> Vec<FeriadoExternoDto> {
    let Some(arr) = val.as_array() else {
        return Vec::new();
    };
    arr.iter()
        .take(60)
        .filter_map(|item| {
            let fecha = item.get("date").and_then(|v| v.as_str()).unwrap_or("").trim();
            let nombre = item
                .get("localName")
                .or_else(|| item.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if fecha.len() != 10 || nombre.is_empty() {
                return None;
            }
            Some(FeriadoExternoDto {
                fecha: fecha.to_string(),
                nombre: nombre.chars().take(120).collect(),
                tipo: "oficial".to_string(),
            })
        })
        .collect()
}

/// Obtiene los feriados nacionales de Argentina (incluyendo puente/turísticos decretados) para un año válido.
/// Intenta primero `api.argentinadatos.com` y cae de forma resiliente en `date.nager.at`.
#[tauri::command]
pub async fn fetch_feriados_ar(anio: u16) -> Result<Vec<FeriadoExternoDto>, String> {
    if !(2000..=2100).contains(&anio) {
        return Err("El año solicitado está fuera del rango permitido (2000-2100).".to_string());
    }

    let url_primaria = format!("https://api.argentinadatos.com/v1/feriados/{}", anio);
    if let Ok(json) = consultar_json_feriados(&url_primaria).await {
        let lista = parsear_argentina_datos(json);
        if !lista.is_empty() {
            return Ok(lista);
        }
    }

    let url_respaldo = format!("https://date.nager.at/api/v3/PublicHolidays/{}/AR", anio);
    let json_respaldo = consultar_json_feriados(&url_respaldo).await?;
    let lista_respaldo = parsear_nager_date(json_respaldo);
    if lista_respaldo.is_empty() {
        return Err("No se encontraron feriados disponibles para ese año.".to_string());
    }
    Ok(lista_respaldo)
}
