use crate::commands::desarrollo::EVENTO_DESARROLLO;
use crate::commands::proyectos::EVENTO_PROYECTOS;
use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::flujo_catalogo::construir_registro_bitacora;
use crate::core::politica_acceso::{es_rol_transversal, tiene_permiso};
use crate::database::firestore_rest::{actualizar_campos, crear_documento, obtener_documento};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

const COL_ESTIMACIONES: &str = "estimate_requests";
const EVENTO_ESTIMACIONES: &str = "flujo://estimaciones";

/// Agrega documentación / observaciones de traspaso dentro del proyecto (y opcionalmente avanza su estado, ej. Demo o Cobro Final).
#[tauri::command]
pub async fn registrar_hito_bitacora_proyecto_backend(
    proyecto_id: String,
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    let proy = obtener_documento(&ctx.project_id, &ctx.id_token, "projects", &proyecto_id)
        .await?
        .ok_or_else(|| "Proyecto no encontrado.".to_string())?;

    let autor = ctx
        .usuario
        .nombre_completo
        .clone()
        .unwrap_or_else(|| ctx.usuario.username.clone());
    let registro = construir_registro_bitacora(&input, &ctx.usuario.uid, &autor)?;
    let reg_json = serde_json::to_value(&registro).unwrap_or_else(|_| json!({}));

    let mut bitacora = proy
        .get("bitacoraDocumentos")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    bitacora.insert(0, reg_json.clone());

    let mut patch = json!({
        "bitacoraDocumentos": bitacora,
        "updatedAt": ahora_iso_utc(),
    });

    if let Some(manual) = input
        .get("manualUso")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        patch["manualUso"] = json!(manual);
    }
    if let Some(ref link) = registro.link_demo {
        patch["demoUrl"] = json!(link);
    }
    if let Some(ref nuevo_estado) = registro.estado_proyecto_resultante {
        patch["status"] = json!(nuevo_estado);
        patch["currentPhase"] = json!(match nuevo_estado.as_str() {
            "testing" => "QA / Testing",
            "demo_cliente" => "Demo con Cliente",
            "pago_final_pendiente" => "Entrega y Cobro Final",
            "entregado" => "Entregado (Garantía)",
            _ => "En Curso",
        });
    }

    actualizar_campos(&ctx.project_id, &ctx.id_token, "projects", &proyecto_id, &patch).await?;
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(reg_json)
}

/// Resuelve o deriva un caso en la Aduana de Soporte (`DES_IMP`):
/// - `uso_resuelto`: responde leyendo manual del proyecto y archiva en Soporte.
/// - `bug_programacion`: envía ticket de bug directamente a Programación y QA.
/// - `mejora_ventas`: crea solicitud vinculada al proyecto madre hacia Ventas.
#[tauri::command]
pub async fn derivar_ticket_soporte_backend(
    input: Value,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    if !es_rol_transversal(&ctx.usuario) && !tiene_permiso(&ctx.usuario, "proyectos:gestionar") {
        return Err("No tenés permiso para operar la Aduana de Soporte.".to_string());
    }

    let proyecto_id = input
        .get("proyectoId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    let titulo = input
        .get("titulo")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    let descripcion = input
        .get("descripcion")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    let resolucion = input
        .get("resolucion")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("uso_resuelto");

    if proyecto_id.is_empty() || titulo.is_empty() || descripcion.is_empty() {
        return Err("Proyecto, título y descripción del caso son obligatorios.".to_string());
    }

    let proy = obtener_documento(&ctx.project_id, &ctx.id_token, "projects", proyecto_id)
        .await?
        .ok_or_else(|| "Proyecto no encontrado.".to_string())?;
    let ahora = ahora_iso_utc();
    let autor = ctx
        .usuario
        .nombre_completo
        .clone()
        .unwrap_or_else(|| ctx.usuario.username.clone());

    let (area_destino, estado_col, tipo_tarea, notas_derivacion) = match resolucion {
        "bug_programacion" => (
            "programacion_qa",
            "por_hacer",
            "bug",
            "Derivado por Soporte como BUG en garantía/mantenimiento hacia Programación.",
        ),
        "mejora_ventas" => (
            "soporte",
            "mejora_cotizable",
            "cambio_alcance",
            "Requerimiento nuevo fuera de garantía: derivado a Ventas para cotización.",
        ),
        _ => (
            "soporte",
            "resuelto",
            "tecnica",
            "Duda de uso evacuada desde documentación técnica del proyecto.",
        ),
    };

    let tarea = crear_documento(
        &ctx.project_id,
        &ctx.id_token,
        "project_tasks",
        &json!({
            "proyectoId": proyecto_id,
            "area": area_destino,
            "estado": estado_col,
            "titulo": titulo,
            "descripcion": format!("{descripcion}\n\n[{notas_derivacion}]"),
            "tipo": tipo_tarea,
            "prioridad": if resolucion == "bug_programacion" { "alta" } else { "media" },
            "asignadoPorUid": ctx.usuario.uid,
            "createdAt": ahora,
            "updatedAt": ahora,
        }),
    )
    .await?;

    if resolucion == "mejora_ventas" {
        let _ = crear_documento(
            &ctx.project_id,
            &ctx.id_token,
            COL_ESTIMACIONES,
            &json!({
                "clientId": proy.get("clientId").and_then(|v| v.as_str()).unwrap_or(""),
                "clientName": proy.get("clientName").and_then(|v| v.as_str()).unwrap_or("Cliente"),
                "tituloProyecto": format!("Evolución: {titulo}"),
                "problemaRaiz": descripcion,
                "objetivoNegocio": format!(
                    "Actualización solicitada sobre proyecto {}",
                    proy.get("title").and_then(|v| v.as_str()).unwrap_or("")
                ),
                "plataforma": "Fullstack",
                "proyectoMadreId": proyecto_id,
                "ticketSoporteOrigen": tarea["id"],
                "estado": "pendiente_arquitectura",
                "solicitadoPorUid": ctx.usuario.uid,
                "solicitadoPorNombre": format!("Soporte -> Ventas ({autor})"),
                "createdAt": ahora,
                "updatedAt": ahora,
            }),
        )
        .await;
        let _ = app.emit(EVENTO_ESTIMACIONES, ());
    }

    let _ = app.emit(EVENTO_DESARROLLO, ());
    let _ = app.emit(EVENTO_PROYECTOS, ());
    Ok(tarea)
}
