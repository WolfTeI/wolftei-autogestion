use crate::models::legales::{EvidenciaFirmaCliente, ProyectoContratadoLegalDto};
use serde_json::Value;

pub fn extraer_str(doc: &Value, clave: &str) -> String {
    doc.get(clave)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string()
}

pub fn opt_str(doc: &Value, clave: &str) -> Option<String> {
    doc.get(clave)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

pub fn extraer_proyectos_contratados(
    cid: &str,
    nombre: &str,
    propuestas: &[Value],
    proyectos: &[Value],
) -> Vec<ProyectoContratadoLegalDto> {
    let mut salida = Vec::new();
    for proj in proyectos {
        let coincide = (!cid.is_empty() && extraer_str(proj, "clientId") == cid)
            || (!nombre.is_empty() && extraer_str(proj, "clientName").eq_ignore_ascii_case(nombre));
        if !coincide {
            continue;
        }

        let pid = extraer_str(proj, "id");
        let titulo = extraer_str(proj, "title");
        let prop_rel = propuestas.iter().find(|p| {
            extraer_str(p, "proyectoId") == pid
                || (!extraer_str(p, "title").is_empty()
                    && extraer_str(p, "title").eq_ignore_ascii_case(&titulo))
        });

        salida.push(ProyectoContratadoLegalDto {
            proyecto_id: pid,
            titulo,
            estado_operativo: extraer_str(proj, "status"),
            fase_actual: extraer_str(proj, "phase"),
            fecha_propuesta: prop_rel.and_then(|p| opt_str(p, "createdAt")),
            fecha_visto_cliente: prop_rel.and_then(|p| opt_str(p, "viewedAt")),
            fecha_aceptacion_web: prop_rel.and_then(|p| opt_str(p, "acceptedAt")),
            fecha_inicio_desarrollo: opt_str(proj, "startDate").or_else(|| opt_str(proj, "createdAt")),
            plazo_pactado_dias: proj
                .get("deliveryDays")
                .and_then(|v| v.as_u64())
                .map(|v| v as u32),
            fecha_entrega_acta: opt_str(proj, "actaGarantiaFecha").or_else(|| opt_str(proj, "endDate")),
            garantia_dias: prop_rel
                .and_then(|p| p.get("warrantyDays"))
                .and_then(|v| v.as_u64())
                .unwrap_or(30) as u32,
            propuesta_token: prop_rel.and_then(|p| opt_str(p, "token")),
            ip_aceptacion: prop_rel.and_then(|p| {
                opt_str(p, "clientIp").or_else(|| {
                    p.pointer("/acceptance/clientIp")
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_string)
                })
            }),
        });
    }
    salida
}

pub fn extraer_registros_presenciales(
    cid: &str,
    nombre: &str,
    registros: &[Value],
) -> Vec<EvidenciaFirmaCliente> {
    registros
        .iter()
        .filter(|rec| {
            (!cid.is_empty() && extraer_str(rec, "clientId") == cid)
                || (!nombre.is_empty() && extraer_str(rec, "clientName").eq_ignore_ascii_case(nombre))
        })
        .map(|rec| EvidenciaFirmaCliente {
            id: extraer_str(rec, "id"),
            fuente: "registro_legal".to_string(),
            modalidad_firma: extraer_str(rec, "modalidadFirma"),
            titulo_documento: extraer_str(rec, "tituloDocumento"),
            plantilla_codigo: extraer_str(rec, "plantillaCodigo"),
            proyecto_id: opt_str(rec, "proyectoId"),
            proyecto_titulo: opt_str(rec, "proyectoTitulo"),
            propuesta_token: None,
            fecha_firma: extraer_str(rec, "fechaFirma"),
            firmado_por_nombre: extraer_str(rec, "firmadoPorNombre"),
            firmado_por_cuit_dni: extraer_str(rec, "firmadoPorCuitDni"),
            email_firmante: extraer_str(rec, "emailFirmante"),
            domicilio_legal: extraer_str(rec, "domicilioLegal"),
            ip_firmante: None,
            user_agent_firmante: None,
            lugar_firma: opt_str(rec, "lugarFirma"),
            codigo_verificacion: extraer_str(rec, "codigoVerificacion"),
            estado_legal: extraer_str(rec, "estadoLegal"),
            garantia_estado: None,
            garantia_dias: None,
            observaciones: opt_str(rec, "observaciones"),
        })
        .collect()
}
