use crate::core::legales_extractores::{
    extraer_proyectos_contratados, extraer_registros_presenciales, extraer_str, opt_str,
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
    let mut salida = Vec::new();
    for prop in propuestas {
        let prop_email = extraer_str(prop, "clientEmail");
        let coincide = (!cid.is_empty() && extraer_str(prop, "clientId") == cid)
            || (!email.is_empty() && prop_email.eq_ignore_ascii_case(email))
            || (!nombre.is_empty() && extraer_str(prop, "clientPreviewName").eq_ignore_ascii_case(nombre));
        if !coincide {
            continue;
        }

        let status = extraer_str(prop, "status");
        let accepted_at = extraer_str(prop, "acceptedAt");
        if accepted_at.is_empty()
            && !matches!(status.as_str(), "aceptado" | "en_desarrollo" | "finalizado")
        {
            continue;
        }

        let titulo_prop = extraer_str(prop, "title");
        let token = extraer_str(prop, "token");
        let garantia_dias = prop.get("warrantyDays").and_then(|v| v.as_u64()).unwrap_or(30) as u32;

        salida.push(EvidenciaFirmaCliente {
            id: format!("web-{}", extraer_str(prop, "id")),
            fuente: "propuesta_web".to_string(),
            modalidad_firma: "web".to_string(),
            titulo_documento: if titulo_prop.is_empty() {
                "Contrato y Propuesta Aceptada en Web".to_string()
            } else {
                format!("Contrato / Aceptación Web · {titulo_prop}")
            },
            plantilla_codigo: "CONTRATO_MARCO".to_string(),
            proyecto_id: opt_str(prop, "proyectoId"),
            proyecto_titulo: Some(titulo_prop),
            propuesta_token: (!token.is_empty()).then_some(token.clone()),
            fecha_firma: if accepted_at.is_empty() { extraer_str(prop, "updatedAt") } else { accepted_at },
            firmado_por_nombre: opt_str(prop, "clientLegalName").unwrap_or_else(|| nombre.to_string()),
            firmado_por_cuit_dni: opt_str(prop, "clientTaxId").unwrap_or_else(|| cuit.to_string()),
            email_firmante: if prop_email.is_empty() { email.to_string() } else { prop_email },
            domicilio_legal: opt_str(prop, "clientAddress").unwrap_or_else(|| direccion.to_string()),
            ip_firmante: opt_str(prop, "clientIp").or_else(|| {
                prop.pointer("/acceptance/clientIp")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
            }),
            user_agent_firmante: opt_str(prop, "clientUserAgent").or_else(|| {
                prop.pointer("/acceptance/clientUserAgent")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
            }),
            lugar_firma: Some("Portal Web WolfTeI".to_string()),
            codigo_verificacion: if token.is_empty() { "WEB-OK".to_string() } else { token },
            estado_legal: "vigente".to_string(),
            garantia_estado: Some(format!("Cobertura base {garantia_dias} días post-entrega")),
            garantia_dias: Some(garantia_dias),
            observaciones: Some("Aceptación electrónica vinculante desde portal cliente.".to_string()),
        });
    }
    salida
}

fn extraer_garantias_proyecto(
    cid: &str,
    nombre: &str,
    cuit: &str,
    email: &str,
    direccion: &str,
    proyectos: &[Value],
) -> Vec<EvidenciaFirmaCliente> {
    let mut salida = Vec::new();
    for proj in proyectos {
        let coincide = (!cid.is_empty() && extraer_str(proj, "clientId") == cid)
            || (!nombre.is_empty() && extraer_str(proj, "clientName").eq_ignore_ascii_case(nombre));
        if !coincide {
            continue;
        }

        let status = extraer_str(proj, "status");
        let fecha_acta = extraer_str(proj, "actaGarantiaFecha");
        let fecha_fin = extraer_str(proj, "endDate");
        if fecha_acta.is_empty() && status != "entregado" && status != "finalizado" {
            continue;
        }

        let proj_titulo = extraer_str(proj, "title");
        salida.push(EvidenciaFirmaCliente {
            id: format!("acta-{}", extraer_str(proj, "id")),
            fuente: "proyecto_garantia".to_string(),
            modalidad_firma: if fecha_acta.is_empty() { "web" } else { "presencial" }.to_string(),
            titulo_documento: format!("Acta de Entrega y Garantía · {proj_titulo}"),
            plantilla_codigo: "ACTA_GARANTIA".to_string(),
            proyecto_id: Some(extraer_str(proj, "id")),
            proyecto_titulo: Some(proj_titulo),
            propuesta_token: None,
            fecha_firma: if fecha_acta.is_empty() { fecha_fin } else { fecha_acta },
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
        });
    }
    salida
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
    let mut dossiers = Vec::new();

    for c in clientes {
        let cid = extraer_str(c, "id");
        let nombre = extraer_str(c, "name");
        let empresa = extraer_str(c, "company");
        let cuit = extraer_str(c, "taxId");
        let email = extraer_str(c, "email");
        let telefono = extraer_str(c, "phone");
        let direccion = extraer_str(c, "address");

        let proyectos_contratados = extraer_proyectos_contratados(&cid, &nombre, propuestas, proyectos);
        let mut documentos = extraer_propuestas_web(&cid, &nombre, &cuit, &email, &direccion, propuestas);
        documentos.extend(extraer_garantias_proyecto(&cid, &nombre, &cuit, &email, &direccion, proyectos));
        documentos.extend(extraer_registros_presenciales(&cid, &nombre, registros_presenciales));

        let coincide_filtro = q.is_empty()
            || nombre.to_lowercase().contains(&q)
            || empresa.to_lowercase().contains(&q)
            || cuit.to_lowercase().contains(&q)
            || proyectos_contratados.iter().any(|p| p.titulo.to_lowercase().contains(&q))
            || documentos.iter().any(|d| d.titulo_documento.to_lowercase().contains(&q));
        if !coincide_filtro {
            continue;
        }

        let total_web = documentos.iter().filter(|d| d.modalidad_firma == "web").count();
        let total_presenciales = documentos.iter().filter(|d| d.modalidad_firma == "presencial").count();
        let tiene_reclamo_abierto = documentos.iter().any(|d| d.estado_legal == "reclamo");

        dossiers.push(DossierLegalClienteDto {
            client_id: cid,
            nombre,
            empresa,
            cuit_dni: cuit,
            email,
            telefono,
            direccion,
            total_documentos: documentos.len(),
            total_web,
            total_presenciales,
            tiene_reclamo_abierto,
            proyectos_contratados,
            documentos,
        });
    }

    dossiers.sort_by(|a, b| {
        b.tiene_reclamo_abierto
            .cmp(&a.tiene_reclamo_abierto)
            .then_with(|| b.total_documentos.cmp(&a.total_documentos))
            .then_with(|| a.nombre.cmp(&b.nombre))
    });
    dossiers
}
