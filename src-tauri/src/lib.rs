#![allow(linker_messages)]

mod calendar_holidays;
mod commands;
mod core;
mod database;
mod extension_bridge;
mod models;
mod store_metadata;

use crate::core::estado_backend::BackendState;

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
        let status = Command::new("reg")
            .args(&[
                "query",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "WolfTeIAutogestion",
            ])
            .status()
            .map_err(|e| e.to_string())?;

        Ok(status.success())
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
        .manage(BackendState::nuevo())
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
            commands::sesion::sincronizar_sesion_backend,
            commands::sesion::obtener_sesion_backend,
            commands::sesion::cerrar_sesion_backend,
            commands::sesion::evaluar_acceso_backend,
            commands::agenda::listar_eventos_calendario,
            commands::agenda::crear_evento_calendario,
            commands::agenda::actualizar_evento_calendario,
            commands::agenda::eliminar_evento_calendario,
            commands::agenda::actualizar_hito_proyecto,
            commands::agenda::obtener_feriados_calendario,
            commands::clientes::listar_clientes_backend,
            commands::clientes::obtener_cliente_backend,
            commands::clientes::crear_cliente_backend,
            commands::clientes::actualizar_cliente_backend,
            commands::clientes::eliminar_cliente_backend,
            commands::clientes::agregar_servicio_soporte_backend,
            commands::clientes::mutar_servicio_soporte_backend,
            commands::proyectos::listar_proyectos_backend,
            commands::proyectos::listar_proyectos_cliente_backend,
            commands::proyectos::obtener_proyecto_backend,
            commands::proyectos::crear_proyecto_backend,
            commands::proyectos::actualizar_proyecto_backend,
            commands::proyectos::crear_evolucion_proyecto_backend,
            commands::proyectos::eliminar_proyecto_backend,
            commands::proyectos_ciclo::generar_link_encuesta_backend,
            commands::proyectos_ciclo::alternar_publicacion_resena_backend,
            commands::proyectos_ciclo::archivar_proyecto_backend,
            commands::proyectos_ciclo::verificar_y_archivar_entregados_backend,
            commands::proyectos_sync::crear_o_obtener_proyecto_propuesta_backend,
            commands::proyectos_sync::auto_heal_proyectos_pagos_backend,
            commands::proyectos_sync::sincronizar_vitrina_backend,
            commands::organizacion::listar_estructura_organizacion,
            commands::organizacion::guardar_departamento_backend,
            commands::organizacion::guardar_area_backend,
            commands::organizacion::crear_usuario_organizacion_backend,
            commands::organizacion::actualizar_usuario_organizacion_backend,
            commands::desarrollo::listar_tableros_proyecto_backend,
            commands::desarrollo_sprints::crear_sprint_backend,
            commands::desarrollo_sprints::cambiar_estado_sprint_backend,
            commands::desarrollo::crear_tarea_desarrollo_backend,
            commands::desarrollo::mover_tarea_desarrollo_backend,
            commands::desarrollo::eliminar_tarea_desarrollo_backend,
            commands::finanzas::listar_pagos_backend,
            commands::finanzas::listar_pagos_por_campo_backend,
            commands::finanzas::registrar_pago_backend,
            commands::finanzas::eliminar_pago_backend,
            commands::finanzas::auto_sanar_pagos_huerfanos_backend,
            commands::finanzas_liquidaciones::listar_gastos_backend,
            commands::finanzas_liquidaciones::registrar_gasto_backend,
            commands::finanzas_liquidaciones::eliminar_gasto_backend,
            commands::finanzas_liquidaciones::confirmar_pago_egreso_backend,
            commands::fiscal::obtener_fiscal_backend,
            commands::fiscal::guardar_fiscal_backend,
            commands::comercial::listar_propuestas_backend,
            commands::comercial::obtener_propuesta_backend,
            commands::comercial::obtener_propuesta_token_backend,
            commands::comercial::crear_propuesta_backend,
            commands::comercial::actualizar_propuesta_backend,
            commands::comercial::eliminar_propuesta_backend,
            commands::comercial::aceptar_propuesta_backend,
            commands::informes::listar_informes_backend,
            commands::informes::obtener_informe_backend,
            commands::informes::obtener_informe_token_backend,
            commands::informes::crear_informe_backend,
            commands::informes::actualizar_informe_backend,
            commands::informes::eliminar_informe_backend,
            commands::contacto::listar_mensajes_backend,
            commands::contacto::enviar_mensaje_backend,
            commands::contacto::eliminar_mensaje_backend,
            commands::tiendas::listar_apps_stores_backend,
            commands::tiendas::crear_app_store_backend,
            commands::tiendas::actualizar_app_store_backend,
            commands::tiendas::eliminar_app_store_backend,
            commands::tiendas::obtener_settings_global_backend,
            commands::tiendas::actualizar_settings_global_backend,
            commands::legales::listar_plantillas_legales_backend,
            commands::legales::guardar_plantilla_legal_backend,
            commands::legales::buscar_dossiers_legales_backend,
            commands::legales::registrar_firma_presencial_backend,
            commands::legales::actualizar_estado_documento_legal_backend,
            commands::flujo::obtener_catalogo_costos_terceros_backend,
            commands::flujo::listar_estimaciones_backend,
            commands::flujo::crear_estimacion_ventas_backend,
            commands::flujo::cotizar_estimacion_arquitectura_backend,
            commands::flujo::convertir_estimacion_a_propuesta_backend,
            commands::flujo_operaciones::registrar_hito_bitacora_proyecto_backend,
            commands::flujo_operaciones::derivar_ticket_soporte_backend,
            commands::flujo_config::listar_blacklist_comercial_backend,
            commands::flujo_config::guardar_item_blacklist_backend,
            commands::flujo_config::eliminar_item_blacklist_backend,
            commands::flujo_config::listar_plantillas_propuesta_backend,
            commands::flujo_config::guardar_plantilla_propuesta_backend,
            commands::flujo_config::eliminar_plantilla_propuesta_backend,
            commands::flujo_config::crear_propuesta_rapida_plantilla_backend,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
