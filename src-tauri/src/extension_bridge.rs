use crate::restaurar_ventana_principal;
use crate::store_metadata::StoreMetadata;
use rand::RngCore;
use serde::Serialize;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

const PUERTO_INICIAL: u16 = 47821;
const PUERTO_FINAL: u16 = 47830;
// Ampliado a 128 KB para aceptar el JSON consolidado de métricas y tablas multi-sección
const MAX_BODY_BYTES: usize = 128 * 1024;

/// Información de conexión local expuesta a la interfaz para emparejar la extensión de Chrome.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionBridgeInfo {
    pub port: u16,
    pub token: String,
    pub active: bool,
}

/// Estado compartido del puente HTTP local entre la extensión de Chrome y la app Tauri.
pub struct ExtensionBridgeState {
    pub port: u16,
    pub token: Arc<Mutex<String>>,
    pub last_payload: Arc<Mutex<Option<StoreMetadata>>>,
    pub active: bool,
}

/// Genera un token criptográfico aleatorio de 128 bits (32 caracteres hexadecimales) mediante CSPRNG.
fn generar_token_csprng() -> String {
    let mut bytes = [0u8; 16];
    rand::rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Obtiene la ruta donde se persiste localmente el token de emparejamiento de la extensión.
fn obtener_ruta_token(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_local_data_dir()
        .ok()
        .map(|dir| dir.join("extension_bridge_token.txt"))
}

/// Carga un token CSPRNG persistido o crea uno nuevo si todavía no existe en este equipo.
fn cargar_o_crear_token(app: &AppHandle) -> String {
    if let Some(ruta) = obtener_ruta_token(app) {
        if let Ok(contenido) = fs::read_to_string(&ruta) {
            let limpio = contenido.trim().to_string();
            if limpio.len() >= 32 && limpio.chars().all(|c| c.is_ascii_hexdigit()) {
                return limpio;
            }
        }
        let nuevo = generar_token_csprng();
        if let Some(parent) = ruta.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(&ruta, &nuevo);
        return nuevo;
    }
    generar_token_csprng()
}

/// Comparación en tiempo constante para validar el token de seguridad del puente local.
fn tokens_iguales(a: &str, b: &str) -> bool {
    if a.len() != b.len() || a.is_empty() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.as_bytes().iter().zip(b.as_bytes().iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Envía una respuesta HTTP/1.1 minimalista con cabeceras CORS restringidas al entorno local/extensión.
fn enviar_respuesta(stream: &mut TcpStream, status: &str, origin_header: Option<&str>, body: &str) {
    let allow_origin = match origin_header {
        Some(orig) if orig.starts_with("chrome-extension://") => orig,
        _ => "null",
    };

    let response = format!(
        "HTTP/1.1 {status}\r\n\
        Content-Type: application/json; charset=utf-8\r\n\
        Access-Control-Allow-Origin: {allow_origin}\r\n\
        Access-Control-Allow-Methods: POST, GET, OPTIONS\r\n\
        Access-Control-Allow-Headers: Content-Type, X-WolfTeI-Token\r\n\
        Content-Length: {}\r\n\
        Connection: close\r\n\r\n\
        {body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

/// Procesa una conexión HTTP entrante sobre `127.0.0.1` validando origen, tamaño y token.
fn manejar_conexion(
    mut stream: TcpStream,
    app: &AppHandle,
    token_ref: &Arc<Mutex<String>>,
    last_payload_ref: &Arc<Mutex<Option<StoreMetadata>>>,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() || request_line.is_empty() {
        return;
    }

    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];
    let path = parts[1];

    let mut content_length: usize = 0;
    let mut header_token: Option<String> = None;
    let mut origin: Option<String> = None;

    for _ in 0..64 {
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() {
            return;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_ascii_lowercase();
            let val = v.trim().to_string();
            match key.as_str() {
                "content-length" => {
                    content_length = val.parse::<usize>().unwrap_or(0);
                }
                "x-wolftei-token" => {
                    header_token = Some(val);
                }
                "origin" => {
                    origin = Some(val);
                }
                _ => {}
            }
        }
    }

    // Rechazar orígenes web externos para evitar ataques CSRF desde pestañas arbitrarias
    if let Some(ref orig) = origin {
        if !orig.starts_with("chrome-extension://") {
            enviar_respuesta(
                &mut stream,
                "403 Forbidden",
                Some(orig),
                r#"{"error":"Origen no autorizado"}"#,
            );
            return;
        }
    }

    if method == "OPTIONS" {
        enviar_respuesta(&mut stream, "204 No Content", origin.as_deref(), "");
        return;
    }

    let esperado = token_ref.lock().map(|g| g.clone()).unwrap_or_default();
    let recibido = header_token.as_deref().unwrap_or("");
    if !tokens_iguales(recibido, &esperado) {
        enviar_respuesta(
            &mut stream,
            "401 Unauthorized",
            origin.as_deref(),
            r#"{"error":"Token de emparejamiento inválido"}"#,
        );
        return;
    }

    if method == "GET" && path == "/api/health" {
        enviar_respuesta(
            &mut stream,
            "200 OK",
            origin.as_deref(),
            r#"{"status":"ok","app":"wolftei-autogestion"}"#,
        );
        return;
    }

    if method == "POST" && path == "/api/import-store" {
        if content_length == 0 || content_length > MAX_BODY_BYTES {
            enviar_respuesta(
                &mut stream,
                "400 Bad Request",
                origin.as_deref(),
                r#"{"error":"Tamaño de carga inválido"}"#,
            );
            return;
        }

        let mut buf = vec![0u8; content_length];
        if reader.read_exact(&mut buf).is_err() {
            enviar_respuesta(
                &mut stream,
                "400 Bad Request",
                origin.as_deref(),
                r#"{"error":"No se pudo leer el cuerpo JSON"}"#,
            );
            return;
        }

        match serde_json::from_slice::<StoreMetadata>(&buf) {
            Ok(mut payload) => {
                payload.origen = Some("extension".to_string());
                if let Ok(mut guard) = last_payload_ref.lock() {
                    *guard = Some(payload.clone());
                }
                let _ = app.emit("store-extension-payload", &payload);
                restaurar_ventana_principal(app);

                enviar_respuesta(
                    &mut stream,
                    "200 OK",
                    origin.as_deref(),
                    r#"{"ok":true,"message":"Datos recibidos en WolfTeI"}"#,
                );
            }
            Err(_) => {
                enviar_respuesta(
                    &mut stream,
                    "400 Bad Request",
                    origin.as_deref(),
                    r#"{"error":"Formato JSON inválido"}"#,
                );
            }
        }
        return;
    }

    enviar_respuesta(
        &mut stream,
        "404 Not Found",
        origin.as_deref(),
        r#"{"error":"Ruta no encontrada"}"#,
    );
}

/// Inicializa el receptor HTTP en `127.0.0.1` en un hilo de fondo y devuelve el estado gestionado por Tauri.
pub fn iniciar_puente_extension(app: &AppHandle) -> ExtensionBridgeState {
    let token = cargar_o_crear_token(app);
    let token_arc = Arc::new(Mutex::new(token));
    let last_payload_arc = Arc::new(Mutex::new(None));

    let mut listener_opt: Option<(TcpListener, u16)> = None;
    for port in PUERTO_INICIAL..=PUERTO_FINAL {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
            listener_opt = Some((listener, port));
            break;
        }
    }

    if let Some((listener, port)) = listener_opt {
        let app_clone = app.clone();
        let token_clone = Arc::clone(&token_arc);
        let payload_clone = Arc::clone(&last_payload_arc);

        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                manejar_conexion(stream, &app_clone, &token_clone, &payload_clone);
            }
        });

        ExtensionBridgeState {
            port,
            token: token_arc,
            last_payload: last_payload_arc,
            active: true,
        }
    } else {
        ExtensionBridgeState {
            port: PUERTO_INICIAL,
            token: token_arc,
            last_payload: last_payload_arc,
            active: false,
        }
    }
}

/// Devuelve el puerto local y el token actual para emparejar la extensión de Chrome.
#[tauri::command]
pub fn get_extension_bridge_info(state: State<'_, ExtensionBridgeState>) -> ExtensionBridgeInfo {
    let token = state.token.lock().map(|g| g.clone()).unwrap_or_default();
    ExtensionBridgeInfo {
        port: state.port,
        token,
        active: state.active,
    }
}

/// Rota el token de seguridad del puente local y lo persiste para futuras sesiones.
#[tauri::command]
pub fn regenerate_extension_token(
    app: AppHandle,
    state: State<'_, ExtensionBridgeState>,
) -> Result<String, String> {
    let nuevo = generar_token_csprng();
    if let Ok(mut guard) = state.token.lock() {
        *guard = nuevo.clone();
    }
    if let Some(ruta) = obtener_ruta_token(&app) {
        if let Some(parent) = ruta.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(ruta, &nuevo).map_err(|e| e.to_string())?;
    }
    Ok(nuevo)
}

/// Recupera y limpia el último paquete enviado desde la extensión de Chrome si el diálogo recién se abrió.
#[tauri::command]
pub fn consume_last_extension_payload(
    state: State<'_, ExtensionBridgeState>,
) -> Option<StoreMetadata> {
    state
        .last_payload
        .lock()
        .ok()
        .and_then(|mut guard| guard.take())
}
