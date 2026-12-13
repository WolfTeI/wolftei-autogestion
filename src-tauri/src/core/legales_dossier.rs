use crate::core::legales_extractores::{
    extraer_proyectos_contratados, extraer_registros_presenciales, opt_str, str_ref,
};
use crate::models::legales::{DossierLegalClienteDto, EvidenciaFirmaCliente};
use serde_json::Value;

fn extraer_propuestas_web(
    cid: &str,
    nombre: &str,
    cuit: &str,
    email: &str,
    direccion: &str,
    propuestas: &[Value],
) -> Vec<EvidenciaFirmaCliente> {
    propuestas
        .iter()
        .filter_map(|prop| {
            let prop_email = str_ref(prop, "clientEmail");
            let coincide = (!cid.is_empty() && str_ref(prop, "clientId") == cid)
                || (!email.is_empty() && prop_email.eq_ignore_ascii_case(email))
                || (!nombre.is_empty() && str_ref(prop, "clientPreviewName").eq_ignore_ascii_case(nombre));
            if !coincide {
                return None;
            }

            let status = str_ref(prop, "status");
            let accepted_at = str_ref(prop, "acceptedAt");
            if accepted_at.is_empty()
                && !matches!(status, "aceptado" | "en_desarrollo" | "finalizado")
            {
                return None;
            }

            let titulo_prop = str_ref(prop, "title");
            let token = str_ref(prop, "token");
            let garantia_dias = prop.get("warrantyDays").and_then(|v| v.as_u64()).unwrap_or(30) as u32;

            Some(EvidenciaFirmaCliente {
                id: format!("web-{}", str_ref(prop, "id")),
                fuente: "propuesta_web".to_string(),
                modalidad_firma: "web".to_string(),
                titulo_documento: if titulo_prop.is_empty() {
                    "Contrato y Propuesta Aceptada en Web".to_string()
                } else {
                    format!("Contrato / Aceptación Web · {titulo_prop}")
                },
                plantilla_codigo: "CONTRATO_MARCO".to_string(),
                proyecto_id: opt_str(prop, "proyectoId"),
                proyecto_titulo: Some(titulo_prop.to_string()),
                propuesta_token: (!token.is_empty()).then(|| token.to_string()),
                fecha_firma: if accepted_at.is_empty() {
                    str_ref(prop, "updatedAt").to_string()
                } else {
                    accepted_at.to_string()
                },
                firmado_por_nombre: opt_str(prop, "clientLegalName").unwrap_or_else(|| nombre.to_string()),
                firmado_por_cuit_dni: opt_str(prop, "clientTaxId").unwrap_or_else(|| cuit.to_string()),
                email_firmante: if prop_email.is_empty() {
                    email.to_string()
                } else {
                    prop_email.to_string()
                },
                domicilio_legal: opt_str(prop, "clientAddress").unwrap_or_else(|| direccion.to_string()),
                ip_firmante: opt_str(prop, "clientIp").or_else(|| {
                    prop.pointer("/acceptance/clientIp")
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_string)
                }),
                user_agent_firmante: opt_str(prop, "clientUserAgent").or_else(|| {
                    prop.pointer("/acceptance/clientUserAgent")
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_string)
                }),
                lugar_firma: Some("Portal Web WolfTeI".to_string()),
                codigo_verificacion: if token.is_empty() {
                    "WEB-OK".to_string()
                } else {
                    token.to_string()
                },
                estado_legal: "vigente".to_string(),
                garantia_estado: Some(format!("Cobertura base {garantia_dias} días post-entrega")),
                garantia_dias: Some(garantia_dias),
                observaciones: Some("Aceptación electrónica vinculante desde portal cliente.".to_string()),
            })
        })
        .collect()
}

fn extraer_garantias_proyecto(
    cid: &str,
    nombre: &str,
    cuit: &str,
    email: &str,
    direccion: &str,
    proyectos: &[Value],
) -> Vec<EvidenciaFirmaCliente> {
    proyectos
        .iter()
        .filter_map(|proj| {
            let coincide = (!cid.is_empty() && str_ref(proj, "clientId") == cid)
                || (!nombre.is_empty() && str_ref(proj, "clientName").eq_ignore_ascii_case(nombre));
            if !coincide {
                return None;
            }

            let status = str_ref(proj, "status");
            let fecha_acta = str_ref(proj, "actaGarantiaFecha");
            if fecha_acta.is_empty() && status != "entregado" && status != "finalizado" {
                return None;
            }

            let proj_id = str_ref(proj, "id");
            let proj_titulo = str_ref(proj, "title");
            Some(EvidenciaFirmaCliente {
                id: format!("acta-{proj_id}"),
                fuente: "proyecto_garantia".to_string(),
                modalidad_firma: if fecha_acta.is_empty() { "web" } else { "presencial" }.to_string(),
                titulo_documento: format!("Acta de Entrega y Garantía · {proj_titulo}"),
                plantilla_codigo: "ACTA_GARANTIA".to_string(),
                proyecto_id: Some(proj_id.to_string()),
                proyecto_titulo: Some(proj_titulo.to_string()),
                propuesta_token: None,
                fecha_firma: if fecha_acta.is_empty() {
                    str_ref(proj, "endDate").to_string()
                } else {
                    fecha_acta.to_string()
                },
                firmado_por_nombre: nombre.to_string(),
                firmado_por_cuit_dni: cuit.to_string(),
                email_firmante: email.to_string(),
                domicilio_legal: direccion.to_string(),
                ip_firmante: None,
                user_agent_firmante: None,
                lugar_firma: Some("Entrega de Producción".to_string()),
                codigo_verificacion: "ACTA-30D".to_string(),
                estado_legal: "vigente".to_string(),
                garantia_estado: Some(if status == "finalizado" {
                    "Ciclo cerrado / Garantía evaluada".to_string()
                } else {
                    "Proyecto entregado / En período o revisión de garantía".to_string()
                }),
                garantia_dias: Some(30),
                observaciones: opt_str(proj, "reviewComment"),
            })
        })
        .collect()
}

/// Cruza clientes, aceptaciones web en propuestas, actas/garantías en proyectos y firmas presenciales.
/// Proyecta exclusivamente evidencia probatoria jurídica, excluyendo montos y facturación.
pub fn construir_dossiers_legales(
    clientes: &[Value],
    propuestas: &[Value],
    proyectos: &[Value],
    registros_presenciales: &[Value],
    filtro: &str,
) -> Vec<DossierLegalClienteDto> {
    let q = filtro.trim().to_lowercase();
    let mut dossiers: Vec<DossierLegalClienteDto> = clientes
        .iter()
        .filter_map(|c| {
            let cid = str_ref(c, "id");
            let nombre = str_ref(c, "name");
            let empresa = str_ref(c, "company");
            let cuit = str_ref(c, "taxId");
            let email = str_ref(c, "email");
            let telefono = str_ref(c, "phone");
            let direccion = str_ref(c, "address");

            let proyectos_contratados = extraer_proyectos_contratados(cid, nombre, propuestas, proyectos);
            let mut documentos = extraer_propuestas_web(cid, nombre, cuit, email, direccion, propuestas);
            documentos.extend(extraer_garantias_proyecto(cid, nombre, cuit, email, direccion, proyectos));
            documentos.extend(extraer_registros_presenciales(cid, nombre, registros_presenciales));

            let coincide_filtro = q.is_empty()
                || nombre.to_lowercase().contains(&q)
                || empresa.to_lowercase().contains(&q)
                || cuit.to_lowercase().contains(&q)
                || proyectos_contratados.iter().any(|p| p.titulo.to_lowercase().contains(&q))
                || documentos.iter().any(|d| d.titulo_documento.to_lowercase().contains(&q));
            if !coincide_filtro {
                return None;
            }

            let total_web = documentos.iter().filter(|d| d.modalidad_firma == "web").count();
            let total_presenciales = documentos.iter().filter(|d| d.modalidad_firma == "presencial").count();
            let tiene_reclamo_abierto = documentos.iter().any(|d| d.estado_legal == "reclamo");

            Some(DossierLegalClienteDto {
                client_id: cid.to_string(),
                nombre: nombre.to_string(),
                empresa: empresa.to_string(),
                cuit_dni: cuit.to_string(),
                email: email.to_string(),
                telefono: telefono.to_string(),
                direccion: direccion.to_string(),
                total_documentos: documentos.len(),
                total_web,
                total_presenciales,
                tiene_reclamo_abierto,
                proyectos_contratados,
                documentos,
            })
        })
        .collect();

    dossiers.sort_by(|a, b| {
        b.tiene_reclamo_abierto
            .cmp(&a.tiene_reclamo_abierto)
            .then_with(|| b.total_documentos.cmp(&a.total_documentos))
            .then_with(|| a.nombre.cmp(&b.nombre))
    });
    dossiers
}
