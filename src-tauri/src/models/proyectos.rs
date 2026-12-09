use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

/// Entidad de proyecto en desarrollo persistida en la colección `projects`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Proyecto {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub client_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_phone: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_company: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_tax_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub propuesta_id: Option<String>,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub status: String,
    #[serde(default)]
    pub current_phase: String,
    #[serde(default)]
    pub total_amount: f64,
    #[serde(default)]
    pub currency: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fecha_entrega: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub archivado_fecha: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review_completed: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review_stars: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review_comment: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review_publicada: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
    /// Campos adicionales (hitos, bóveda cifrada, actas, versiones) preservados sin pérdida.
    #[serde(flatten)]
    pub extras: Map<String, Value>,
}

/// Parámetros de entrada para registrar una nueva versión o módulo evolutivo.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrearEvolucionInput {
    pub parent_project_id: String,
    pub parent_project_title: String,
    pub client_id: String,
    pub version_tag: String,
    pub title: String,
    pub description: String,
    pub tipo_evolucion: String,
    pub changelog: String,
    pub total_amount: Option<f64>,
    pub currency: Option<String>,
}

/// Parámetros para crear u obtener un proyecto a partir de una propuesta comercial.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropuestaOrigenInput {
    pub id: Option<String>,
    pub client_id: Option<String>,
    pub title: String,
    pub objective: Option<String>,
    pub notes: Option<String>,
    pub total_amount: Option<f64>,
    pub currency: Option<String>,
    pub delivery_time_days: Option<u32>,
    pub client_legal_name: Option<String>,
    pub client_preview_name: Option<String>,
    pub client_email: Option<String>,
    pub client_preview_email: Option<String>,
    pub client_tax_id: Option<String>,
}
