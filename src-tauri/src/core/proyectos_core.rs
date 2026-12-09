use crate::core::fecha_util::{ahora_epoch_secs, ahora_iso_utc, epoch_secs_desde_iso};
use crate::models::proyectos::Proyecto;
use rand::RngCore;
use serde_json::{json, Value};

const SEGUNDOS_24H: i64 = 24 * 60 * 60;

/// Genera un token único de encuesta mediante CSPRNG (OWASP A02).
pub fn generar_token_encuesta() -> String {
    let mut bytes = [0u8; 6];
    rand::rng().fill_bytes(&mut bytes);
    let hex: String = bytes.iter().map(|b| format!("{:02x}", b)).collect();
    format!("srv-{}", hex)
}

/// Prepara un proyecto nuevo normalizando estado, fechas y removiendo `id` redundante.
pub fn preparar_nuevo_proyecto(mut input: Value) -> Result<Value, String> {
    let Some(obj) = input.as_object_mut() else {
        return Err("Formato de proyecto inválido.".to_string());
    };
    obj.remove("id");

    let titulo = obj
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if titulo.is_empty() {
        return Err("El título del proyecto es obligatorio.".to_string());
    }

    let ahora = ahora_iso_utc();
    obj.insert("title".into(), Value::String(titulo.chars().take(180).collect()));
    if !obj.contains_key("status") {
        obj.insert("status".into(), Value::String("esperando_anticipo".into()));
    }
    if !obj.contains_key("currentPhase") {
        obj.insert("currentPhase".into(), Value::String("Planificación Inicial".into()));
    }
    if !obj.contains_key("esProyectoMadre") {
        obj.insert("esProyectoMadre".into(), Value::Bool(true));
    }
    if !obj.contains_key("versionTag") {
        obj.insert("versionTag".into(), Value::String("v1.0".into()));
    }
    if !obj.contains_key("tipoEvolucion") {
        obj.insert("tipoEvolucion".into(), Value::String("inicial".into()));
    }
    if !obj.contains_key("reviewCompleted") {
        obj.insert("reviewCompleted".into(), Value::Bool(false));
    }
    obj.insert("createdAt".into(), Value::String(ahora.clone()));
    obj.insert("updatedAt".into(), Value::String(ahora));
    Ok(input)
}

/// Evalúa si un proyecto en estado `entregado` superó las 24 horas y corresponde archivarlo.
pub fn proyecto_entrega_vencida(proyecto: &Proyecto, ahora_epoch: i64) -> bool {
    if proyecto.status != "entregado" {
        return false;
    }
    let fecha_ref = proyecto
        .fecha_entrega
        .as_deref()
        .or(proyecto.updated_at.as_deref());
    let Some(ref_iso) = fecha_ref else {
        return false;
    };
    let Some(ts) = epoch_secs_desde_iso(ref_iso) else {
        return false;
    };
    ahora_epoch - ts >= SEGUNDOS_24H
}

/// Evalúa la regla de conciliación automática para liberar proyectos `esperando_anticipo`.
/// Retorna `Some(saldo_cobrado)` si los pagos acreditan anticipo o >= 30% del monto total.
pub fn evaluar_auto_heal_pagos(proyecto: &Proyecto, pagos: &[Value]) -> Option<bool> {
    if proyecto.status != "esperando_anticipo" || pagos.is_empty() {
        return None;
    }
    let tiene_anticipo = pagos.iter().any(|p| {
        matches!(
            p.get("concept").and_then(|c| c.as_str()),
            Some("anticipo") | Some("total")
        )
    });
    let total_pagado: f64 = pagos
        .iter()
        .filter_map(|p| p.get("amount").and_then(|a| a.as_f64()))
        .sum();

    if tiene_anticipo || (proyecto.total_amount > 0.0 && total_pagado >= proyecto.total_amount * 0.3)
    {
        Some(total_pagado >= proyecto.total_amount)
    } else {
        None
    }
}

/// Extrae exclusivamente reseñas aprobadas y públicas libres de PII para `/showcase/home` (OWASP A01).
pub fn construir_reviews_vitrina(proyectos: &[Proyecto]) -> Vec<Value> {
    proyectos
        .iter()
        .filter(|p| p.status == "entregado" || p.status == "archivado")
        .filter(|p| {
            p.review_completed.unwrap_or(false)
                && p.review_publicada.unwrap_or(false)
                && p.review_comment
                    .as_deref()
                    .map(|c| !c.trim().is_empty())
                    .unwrap_or(false)
        })
        .map(|p| {
            json!({
                "id": p.id.clone().unwrap_or_default(),
                "stars": p.review_stars.unwrap_or(5.0),
                "comment": p.review_comment.clone().unwrap_or_default(),
                "projectTitle": if p.title.trim().is_empty() { "Desarrollo de Software".to_string() } else { p.title.clone() }
            })
        })
        .collect()
}

/// Alias conveniente para evaluar vencimiento usando reloj actual del sistema.
pub fn esta_vencido_para_archivar(proyecto: &Proyecto) -> bool {
    proyecto_entrega_vencida(proyecto, ahora_epoch_secs())
}

#[cfg(test)]
#[path = "proyectos_core_tests.rs"]
mod tests;
