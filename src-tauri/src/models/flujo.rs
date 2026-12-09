use serde::{Deserialize, Serialize};

/// Ítem de referencia sobre servicios de terceros con costo externo o fuera de alcance estándar.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenciaCostoTercero {
    pub codigo: String,
    pub categoria: String,
    pub titulo: String,
    pub regla_alcance: String,
    pub costo_adicional_tipo: String,
}

/// Entrada de bitácora / documentación de traspaso almacenada dentro de cada Proyecto.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistroBitacoraProyecto {
    pub id: String,
    pub area_origen: String,
    pub area_destino: String,
    pub autor_nombre: String,
    pub autor_uid: String,
    pub tipo_movimiento: String,
    pub titulo: String,
    pub observaciones: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link_demo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub estado_proyecto_resultante: Option<String>,
    pub fecha_iso: String,
}
