use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

/// Abono o servicio recurrente de mantenimiento asociado a un cliente.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServicioMantenimiento {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proyecto_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proyecto_titulo: Option<String>,
    pub tipo: String,
    pub nombre: String,
    pub monto: f64,
    pub currency: String,
    pub dia_cobro: u8,
    pub estado_pago: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ultimo_pago_fecha: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proximo_vencimiento: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub horas_incluidas: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub horas_consumidas: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notas_sla: Option<String>,
    pub created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

/// Ficha de cliente CRM persistida en `clients`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cliente {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tax_id: Option<String>,
    pub email: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub phone: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub company: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub address: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub servicios_soporte: Option<Vec<ServicioMantenimiento>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reputation_score: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reviews_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
    #[serde(flatten)]
    pub extras: Map<String, Value>,
}
