use crate::core::fecha_util::ahora_iso_utc;
use crate::core::legales_plantillas_base::plantillas_oficiales_wolftei;
use crate::models::legales::PlantillaLegal;
use rand::RngCore;
use serde_json::{json, Value};

const CATEGORIAS_VALIDAS: &[&str] = &[
    "contrato",
    "nda",
    "garantia",
    "mantenimiento",
    "empleado",
    "desvinculacion",
    "capacitacion",
    "estatuto",
    "politica",
];
const MODALIDADES_VALIDAS: &[&str] = &["web", "presencial"];
const ESTADOS_LEGALES_VALIDOS: &[&str] = &["vigente", "en_revision", "reclamo", "rescindido"];

/// Genera un código verificador CSPRNG con prefijo `LEG-` para actas o contratos físicos.
pub fn generar_codigo_verificacion_legal() -> String {
    let mut bytes = [0u8; 4];
    rand::rng().fill_bytes(&mut bytes);
    let num = u32::from_be_bytes(bytes) % 1_000_000;
    format!("LEG-{num:06}")
}

/// Devuelve el catálogo inicial de documentos legales vigentes oficiales de WolfTeI.
pub fn plantillas_vigentes_por_defecto() -> Vec<PlantillaLegal> {
    plantillas_oficiales_wolftei()
}

/// Valida y normaliza una plantilla legal antes de persistirla en `/legal_templates`.
pub fn preparar_plantilla_legal(input: &Value, uid: &str) -> Result<(String, Value), String> {
    let titulo = input
        .get("titulo")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if titulo.is_empty() {
        return Err("El título del documento legal es obligatorio.".to_string());
    }

    let contenido = input
        .get("contenidoMarkdown")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if contenido.is_empty() {
        return Err("El texto / cláusulas del documento no pueden estar vacíos.".to_string());
    }

    let categoria = input
        .get("categoria")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|c| CATEGORIAS_VALIDAS.contains(c))
        .unwrap_or("contrato");

    let codigo_raw = input
        .get("codigo")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_uppercase().replace(' ', "_"))
        .unwrap_or_else(|| "DOC_LEGAL".to_string());
    let codigo = if codigo_raw.is_empty() {
        "DOC_LEGAL".to_string()
    } else {
        codigo_raw
    };

    let doc_id = input
        .get("id")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("tpl-{}", codigo.to_lowercase()));

    let version = input
        .get("version")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("v1.0");

    let vigente = input
        .get("vigente")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let notas_internas = input
        .get("notasInternas")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");

    let payload = json!({
        "id": doc_id,
        "codigo": codigo,
        "titulo": titulo,
        "categoria": categoria,
        "version": version,
        "vigente": vigente,
        "contenidoMarkdown": contenido,
        "notasInternas": notas_internas,
        "ultimaRevision": ahora_iso_utc(),
        "actualizadoPorUid": uid,
    });

    Ok((doc_id, payload))
}

/// Valida y prepara el registro de un documento firmado (especialmente presencial o respaldo físico).
pub fn preparar_documento_firmado(input: &Value, uid: &str) -> Result<Value, String> {
    let client_id = input
        .get("clientId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    let client_name = input
        .get("clientName")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if client_id.is_empty() && client_name.is_empty() {
        return Err("Debés indicar el cliente asociado al documento firmado.".to_string());
    }

    let titulo = input
        .get("tituloDocumento")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if titulo.is_empty() {
        return Err("El título del documento firmado es obligatorio.".to_string());
    }

    let modalidad = input
        .get("modalidadFirma")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|m| MODALIDADES_VALIDAS.contains(m))
        .unwrap_or("presencial");

    let estado_legal = input
        .get("estadoLegal")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|e| ESTADOS_LEGALES_VALIDOS.contains(e))
        .unwrap_or("vigente");

    let fecha_firma = input
        .get("fechaFirma")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(ahora_iso_utc);

    let ahora = ahora_iso_utc();
    Ok(json!({
        "clientId": client_id,
        "clientName": client_name,
        "proyectoId": input.get("proyectoId").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()),
        "proyectoTitulo": input.get("proyectoTitulo").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()),
        "plantillaCodigo": input.get("plantillaCodigo").and_then(|v| v.as_str()).map(str::trim).unwrap_or("CONTRATO_MARCO"),
        "tituloDocumento": titulo,
        "modalidadFirma": modalidad,
        "fechaFirma": fecha_firma,
        "firmadoPorNombre": input.get("firmadoPorNombre").and_then(|v| v.as_str()).map(str::trim).unwrap_or(client_name),
        "firmadoPorCuitDni": input.get("firmadoPorCuitDni").and_then(|v| v.as_str()).map(str::trim).unwrap_or(""),
        "emailFirmante": input.get("emailFirmante").and_then(|v| v.as_str()).map(str::trim).unwrap_or(""),
        "domicilioLegal": input.get("domicilioLegal").and_then(|v| v.as_str()).map(str::trim).unwrap_or(""),
        "lugarFirma": input.get("lugarFirma").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()),
        "ipFirmante": Value::Null,
        "codigoVerificacion": generar_codigo_verificacion_legal(),
        "estadoLegal": estado_legal,
        "observaciones": input.get("observaciones").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()),
        "registradoPorUid": uid,
        "createdAt": ahora,
        "updatedAt": ahora,
    }))
}

#[cfg(test)]
#[path = "legales_core_tests.rs"]
mod tests;
