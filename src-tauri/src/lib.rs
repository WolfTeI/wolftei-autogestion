#![allow(linker_messages)]

mod calendar_holidays;
mod extension_bridge;
mod store_metadata;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent,
};

/// Restaura, maximiza y enfoca la ventana principal de la instancia activa.
/// Se reutiliza al detectar una segunda instancia, recibir datos de la extensión o interactuar con la bandeja.
pub(crate) fn restaurar_ventana_principal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.maximize();
        let _ = window.set_focus();
    }
}

/// Registra o elimina el arranque automático de la aplicación al iniciar sesión en Windows.
/// Opera exclusivamente sobre la clave de usuario actual (HKCU) bajo el principio de mínimo privilegio.
#[tauri::command]
fn set_autostart(enable: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::env::current_exe;
        use std::process::Command;

        let exe_path = current_exe().map_err(|e| e.to_string())?;
        let exe_str = exe_path.to_str().ok_or("Ruta de ejecutable inválida")?;

        if enable {
            let status = Command::new("reg")
                .args(&[
                    "add",
                    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                    "/v",
                    "WolfTeIAutogestion",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &format!("\"{}\"", exe_str),
                    "/f",
                ])
                .status()
                .map_err(|e| e.to_string())?;

            if !status.success() {
                return Err("No se pudo registrar en Windows Run".into());
            }
        } else {
            let _ = Command::new("reg")
                .args(&[
                    "delete",
                    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                    "/v",
                    "WolfTeIAutogestion",
                    "/f",
                ])
                .status();
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enable;
        Ok(())
    }
}

/// Consulta en el registro de usuario de Windows si el inicio automático está habilitado.
#[tauri::command]
fn get_autostart_status() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        let output = Command::new("reg")
            .args(&[
                "query",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "WolfTeIAutogestion",
            ])
            .output()
            .map_err(|e| e.to_string())?;

        Ok(output.status.success())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

/// Punto de entrada principal del entorno de escritorio Tauri.
/// Garantiza instancia única, puente local de extensión, bandeja del sistema e inicialización de plugins nativos.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Debe registrarse primero para interceptar nuevos lanzamientos antes de inicializar recursos
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            restaurar_ventana_principal(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // Iniciar receptor HTTP local seguro para sincronización con la extensión de Chrome
            let bridge_state = extension_bridge::iniciar_puente_extension(app.handle());
            app.manage(bridge_state);

            // Construir menú contextual de la bandeja del sistema
            let open_item = MenuItem::with_id(app, "open", "Abrir WolfTeI", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Salir de WolfTeI", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            // Construir icono en la bandeja del sistema (System Tray)
            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("WolfTeI Autogestión")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        restaurar_ventana_principal(app);
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                    | TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        restaurar_ventana_principal(tray.app_handle());
                    }
                    _ => {}
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Al tocar la X, ocultar la ventana en la bandeja en lugar de matar el proceso
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_autostart,
            get_autostart_status,
            store_metadata::fetch_store_metadata,
            calendar_holidays::fetch_feriados_ar,
            extension_bridge::get_extension_bridge_info,
            extension_bridge::regenerate_extension_token,
            extension_bridge::consume_last_extension_payload,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
