use regex::Regex;
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::OnceLock;
use std::time::Duration;
use url::Url;

/// Modelo unificado de metadatos de una aplicación obtenidos desde una ficha pública
/// de tienda oficial o enviados por la extensión de Chrome de WolfTeI.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StoreMetadata {
    pub nombre: Option<String>,
    pub plataforma: Option<String>,
    pub paquete_id: Option<String>,
    pub url_tienda: Option<String>,
    pub version: Option<String>,
    pub modelo_monetizacion: Option<String>,
    pub precio: Option<f64>,
    pub currency: Option<String>,
    pub descargas_totales: Option<u64>,
    pub usuarios_activos_mes: Option<u64>,
    pub calificacion_promedio: Option<f64>,
    pub total_resenas: Option<u64>,
    pub ingreso_mensual_estimado: Option<f64>,
    pub moneda_ingreso: Option<String>,
    pub estado: Option<String>,
    pub fecha_lanzamiento: Option<String>,
    pub icono_url: Option<String>,
    pub origen: Option<String>,
    /// JSON incrustado con métricas detalladas específicas por plataforma (`microsoft_store` / `google_play`).
    pub metricas_detalladas: Option<Value>,
}

/// Decodifica entidades HTML nominales, decimales (`&#...;`) y hexadecimales (`&#x...;`).
fn decodificar_entidades_html(texto: &str) -> String {
    static RE_HEX: OnceLock<Regex> = OnceLock::new();
    static RE_DEC: OnceLock<Regex> = OnceLock::new();

    let mut salida = texto
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
        .replace('\u{00A0}', " ");

    if salida.contains("&#") {
        let re_hex = RE_HEX.get_or_init(|| Regex::new(r"&#x([0-9a-fA-F]+);").unwrap());
        salida = re_hex
            .replace_all(&salida, |caps: &regex::Captures| {
                u32::from_str_radix(&caps[1], 16)
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string())
                    .unwrap_or_default()
            })
            .into_owned();

        let re_dec = RE_DEC.get_or_init(|| Regex::new(r"&#(\d+);").unwrap());
        salida = re_dec
            .replace_all(&salida, |caps: &regex::Captures| {
                caps[1]
                    .parse::<u32>()
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string())
                    .unwrap_or_default()
            })
            .into_owned();
    }

    salida.trim().to_string()
}

/// Convierte indicadores públicos de descargas (ej. "1K+", "10,000+", "5M+") a su base numérica entera.
fn parsear_badge_descargas(raw: &str) -> Option<u64> {
    let limpio = raw
        .replace('\u{00A0}', " ")
        .replace(',', "")
        .replace('.', "")
        .replace('+', "")
        .trim()
        .to_uppercase();

    if limpio.is_empty() {
        return None;
    }

    let multiplicador: u64 = if limpio.ends_with('B') {
        1_000_000_000
    } else if limpio.ends_with('M') {
        1_000_000
    } else if limpio.ends_with('K') {
        1_000
    } else {
        1
    };

    let solo_digitos: String = limpio.chars().filter(|c| c.is_ascii_digit()).collect();
    let base = solo_digitos.parse::<u64>().ok()?;
    base.checked_mul(multiplicador)
}

/// Extrae el contenido del primer grupo de captura para una expresión regular dada.
fn extraer_regex(html: &str, patron: &str) -> Option<String> {
    let re = Regex::new(patron).ok()?;
    re.captures(html)
        .and_then(|caps| caps.get(1))
        .map(|m| m.as_str().to_string())
}

/// Realiza una petición HTTPS segura con timeout y User-Agent estándar de escritorio.
async fn descargar_html_tienda(url: &str) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(Policy::limited(5))
        .build()
        .map_err(|e| format!("No se pudo inicializar cliente HTTP: {}", e))?;

    let resp = client
        .get(url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        )
        .header("Accept-Language", "en-US,en;q=0.9,es;q=0.8")
        .send()
        .await
        .map_err(|e| format!("Error al conectar con la tienda: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "La tienda respondió con estado HTTP {}. Verificá que la app sea pública.",
            resp.status().as_u16()
        ));
    }

    resp.text()
        .await
        .map_err(|e| format!("Error leyendo respuesta de la tienda: {}", e))
}

/// Extrae metadatos públicos desde una ficha de Google Play Store.
fn parsear_google_play(html: &str, paquete_id: &str, url_original: &str) -> StoreMetadata {
    let mut meta = StoreMetadata {
        plataforma: Some("google_play".to_string()),
        paquete_id: Some(paquete_id.to_string()),
        url_tienda: Some(url_original.to_string()),
        estado: Some("publicada".to_string()),
        origen: Some("link".to_string()),
        ..Default::default()
    };

    // 1. Bloque Schema.org JSON-LD presente en la ficha pública de Play Store
    if let Some(json_str) = extraer_regex(
        html,
        r#"(?is)<script[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>"#,
    ) {
        if let Ok(json) = serde_json::from_str::<Value>(&json_str) {
            if let Some(nombre) = json.get("name").and_then(|v| v.as_str()) {
                meta.nombre = Some(decodificar_entidades_html(nombre));
            }
            if let Some(img) = json.get("image").and_then(|v| v.as_str()) {
                meta.icono_url = Some(img.to_string());
            }
            if let Some(rating_obj) = json.get("aggregateRating") {
                if let Some(val) = rating_obj
                    .get("ratingValue")
                    .and_then(|v| v.as_str().and_then(|s| s.parse::<f64>().ok()).or_else(|| v.as_f64()))
                {
                    meta.calificacion_promedio = Some((val * 10.0).round() / 10.0);
                }
                if let Some(count) = rating_obj
                    .get("ratingCount")
                    .and_then(|v| v.as_str().and_then(|s| s.parse::<u64>().ok()).or_else(|| v.as_u64()))
                {
                    meta.total_resenas = Some(count);
                }
            }
            if let Some(offer) = json
                .get("offers")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first())
            {
                let precio = offer
                    .get("price")
                    .and_then(|v| v.as_str().and_then(|s| s.parse::<f64>().ok()).or_else(|| v.as_f64()))
                    .unwrap_or(0.0);
                meta.precio = Some(precio);
                meta.modelo_monetizacion = Some(if precio > 0.0 {
                    "pago".to_string()
                } else {
                    "gratis".to_string()
                });
                if let Some(curr) = offer.get("priceCurrency").and_then(|v| v.as_str()) {
                    if curr == "ARS" || curr == "USD" {
                        meta.currency = Some(curr.to_string());
                        meta.moneda_ingreso = Some(curr.to_string());
                    }
                }
            }
        }
    }

    // 2. Fallback por og:title si JSON-LD no incluyó el nombre
    if meta.nombre.is_none() {
        if let Some(og_title) = extraer_regex(
            html,
            r#"(?is)<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']"#,
        ) {
            let limpio = og_title
                .replace(" - Apps on Google Play", "")
                .replace(" - Apps en Google Play", "");
            meta.nombre = Some(decodificar_entidades_html(&limpio));
        }
    }

    // 3. Fallback de ícono por og:image
    if meta.icono_url.is_none() {
        meta.icono_url = extraer_regex(
            html,
            r#"(?is)<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']"#,
        );
    }

    // 4. Indicador de descargas (cuando se solicita con hl=en)
    if let Some(dl_raw) = extraer_regex(
        html,
        r#"(?is)>([^<]{1,25})</div>\s*<div[^>]*>(?:Downloads|Descargas)</div>"#,
    ) {
        meta.descargas_totales = parsear_badge_descargas(&dl_raw);
    }

    meta
}

/// Extrae metadatos públicos desde una ficha de Microsoft Store.
fn parsear_microsoft_store(html: &str, product_id: &str, url_original: &str) -> StoreMetadata {
    let mut meta = StoreMetadata {
        plataforma: Some("microsoft_store".to_string()),
        paquete_id: Some(product_id.to_uppercase()),
        url_tienda: Some(url_original.to_string()),
        estado: Some("publicada".to_string()),
        origen: Some("link".to_string()),
        ..Default::default()
    };

    // 1. Nombre desde og:title limpiando sufijos SEO de Microsoft Store
    if let Some(og_title) = extraer_regex(
        html,
        r#"(?is)<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']"#,
    )
    .or_else(|| extraer_regex(html, r#"(?is)<title>(.*?)</title>"#))
    {
        let dec = decodificar_entidades_html(&og_title);
        let lower = dec.to_ascii_lowercase();
        let mut end = dec.len();
        for marcador in [
            " | microsoft store",
            " - microsoft store",
            " - free download",
            ": free download",
            " - official app",
            " - descarga",
            ": descarga",
        ] {
            if let Some(idx) = lower[..end].find(marcador) {
                end = idx;
            }
        }
        let limpio = dec[..end].trim();
        if !limpio.is_empty() {
            meta.nombre = Some(limpio.to_string());
        }
    }

    // 2. Ícono desde og:image
    meta.icono_url = extraer_regex(
        html,
        r#"(?is)<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']"#,
    );

    // 3. Rating y cantidad de reseñas desde estado embebido
    if let Some(rating_str) = extraer_regex(html, r#""averageRating"\s*:\s*([0-9.]+)"#) {
        if let Ok(r) = rating_str.parse::<f64>() {
            meta.calificacion_promedio = Some((r * 10.0).round() / 10.0);
        }
    }
    if let Some(count_str) = extraer_regex(html, r#""ratingCount"\s*:\s*(\d+)"#) {
        if let Ok(c) = count_str.parse::<u64>() {
            meta.total_resenas = Some(c);
        }
    }

    // 4. Precio y monetización
    if let Some(price_str) = extraer_regex(html, r#""price"\s*:\s*([0-9.]+)"#) {
        if let Ok(p) = price_str.parse::<f64>() {
            meta.precio = Some(p);
            meta.modelo_monetizacion = Some(if p > 0.0 {
                "pago".to_string()
            } else {
                "gratis".to_string()
            });
        }
    } else if let Some(disp) = extraer_regex(html, r#""displayPrice"\s*:\s*"([^"]+)""#) {
        if disp.eq_ignore_ascii_case("Free") || disp.eq_ignore_ascii_case("Gratis") {
            meta.precio = Some(0.0);
            meta.modelo_monetizacion = Some("gratis".to_string());
        }
    }

    // 5. Fecha de lanzamiento (omitimos "version" del HTML porque corresponde al build del portal web de Microsoft Store)
    if let Some(rel) = extraer_regex(html, r#""releaseDateUtc"\s*:\s*"(\d{4}-\d{2}-\d{2})"#) {
        meta.fecha_lanzamiento = Some(rel);
    }

    meta
}

/// Comando Tauri que obtiene metadatos públicos desde una URL oficial de Google Play o Microsoft Store.
/// Aplica validación estricta anti-SSRF (OWASP A10) permitiendo únicamente dominios de tiendas autorizados sobre HTTPS.
#[tauri::command]
pub async fn fetch_store_metadata(url: String) -> Result<StoreMetadata, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("Ingresá una URL válida de tienda para importar.".to_string());
    }

    let parsed = Url::parse(trimmed).map_err(|_| "El formato del enlace ingresado no es una URL válida.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Por seguridad solo se aceptan enlaces HTTPS oficiales.".to_string());
    }

    let host = parsed
        .host_str()
        .map(|h| h.to_ascii_lowercase())
        .ok_or_else(|| "La URL no contiene un dominio válido.".to_string())?;

    if host == "play.google.com" {
        if !parsed.path().starts_with("/store/apps/details") {
            return Err("En Google Play usá el enlace directo de la ficha (/store/apps/details?id=...).".to_string());
        }
        let paquete_id = parsed
            .query_pairs()
            .find(|(k, _)| k == "id")
            .map(|(_, v)| v.to_string())
            .filter(|id| !id.is_empty())
            .ok_or_else(|| "El enlace de Google Play no incluye el parámetro '?id=' del paquete.".to_string())?;

        // Validación básica de caracteres permitidos para el ID de paquete Android
        if !paquete_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
        {
            return Err("El Package ID de Google Play contiene caracteres inválidos.".to_string());
        }

        let fetch_url = format!(
            "https://play.google.com/store/apps/details?id={}&hl=en&gl=US",
            paquete_id
        );
        let html = descargar_html_tienda(&fetch_url).await?;
        let meta = parsear_google_play(&html, &paquete_id, trimmed);

        if meta.nombre.is_none() && meta.calificacion_promedio.is_none() {
            return Err("No se encontraron metadatos públicos en la ficha. Verificá que la app esté publicada.".to_string());
        }
        return Ok(meta);
    }

    if host == "apps.microsoft.com" || host == "www.microsoft.com" {
        let product_id = parsed
            .path_segments()
            .and_then(|segs| {
                segs.filter(|s| s.len() >= 10 && s.len() <= 16 && s.chars().all(|c| c.is_ascii_alphanumeric()))
                    .last()
                    .map(|s| s.to_string())
            })
            .ok_or_else(|| "No se pudo identificar el Product ID (ej. 9NBLGGH...) en la URL de Microsoft Store.".to_string())?;

        let fetch_url = format!(
            "https://apps.microsoft.com/detail/{}?hl=en-US&gl=US",
            product_id
        );
        let html = descargar_html_tienda(&fetch_url).await?;
        let meta = parsear_microsoft_store(&html, &product_id, trimmed);

        if meta.nombre.is_none() && meta.calificacion_promedio.is_none() {
            return Err("No se pudieron leer los metadatos públicos de Microsoft Store.".to_string());
        }
        return Ok(meta);
    }

    Err("Dominio no autorizado. Solo se importan links de play.google.com o apps.microsoft.com; para consolas privadas usá la extensión de Chrome.".to_string())
}
