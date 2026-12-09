use serde::{Deserialize, Serialize};

/// Plantilla o documento legal maestro vigente que WolfTeI utiliza frente a clientes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlantillaLegal {
    pub id: String,
    pub codigo: String,
    pub titulo: String,
    pub categoria: String,
    pub version: String,
    pub vigente: bool,
    pub contenido_markdown: String,
    #[serde(default)]
    pub notas_internas: String,
    #[serde(default)]
    pub ultima_revision: String,
    #[serde(default)]
    pub actualizado_por_uid: Option<String>,
}

/// Evidencia individual de un documento firmado (por sistema web o en persona).
/// Nunca incluye montos financieros ni precios de contratos.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenciaFirmaCliente {
    pub id: String,
    pub fuente: String,
    pub modalidad_firma: String,
    pub titulo_documento: String,
    pub plantilla_codigo: String,
    pub proyecto_id: Option<String>,
    pub proyecto_titulo: Option<String>,
    pub propuesta_token: Option<String>,
    pub fecha_firma: String,
    pub firmado_por_nombre: String,
    pub firmado_por_cuit_dni: String,
    pub email_firmante: String,
    pub domicilio_legal: String,
    pub ip_firmante: Option<String>,
    pub user_agent_firmante: Option<String>,
    pub lugar_firma: Option<String>,
    pub codigo_verificacion: String,
    pub estado_legal: String,
    pub garantia_estado: Option<String>,
    pub garantia_dias: Option<u32>,
    pub observaciones: Option<String>,
}

/// Ficha jurídica de un proyecto contratado por el cliente (alcance, documentos y tiempos, sin cifras).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProyectoContratadoLegalDto {
    pub proyecto_id: String,
    pub titulo: String,
    pub estado_operativo: String,
    pub fase_actual: String,
    pub fecha_propuesta: Option<String>,
    pub fecha_visto_cliente: Option<String>,
    pub fecha_aceptacion_web: Option<String>,
    pub fecha_inicio_desarrollo: Option<String>,
    pub plazo_pactado_dias: Option<u32>,
    pub fecha_entrega_acta: Option<String>,
    pub garantia_dias: u32,
    pub propuesta_token: Option<String>,
    pub ip_aceptacion: Option<String>,
}

/// Dossier probatorio consolidado de un cliente para consulta del departamento Legales.
/// Excluye deliberadamente cifras monetarias (facturación, saldos y costos).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DossierLegalClienteDto {
    pub client_id: String,
    pub nombre: String,
    pub empresa: String,
    pub cuit_dni: String,
    pub email: String,
    pub telefono: String,
    pub direccion: String,
    pub total_documentos: usize,
    pub total_web: usize,
    pub total_presenciales: usize,
    pub tiene_reclamo_abierto: bool,
    pub proyectos_contratados: Vec<ProyectoContratadoLegalDto>,
    pub documentos: Vec<EvidenciaFirmaCliente>,
}
