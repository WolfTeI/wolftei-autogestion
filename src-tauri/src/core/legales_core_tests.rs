use super::*;
use crate::core::legales_dossier::construir_dossiers_legales;
use serde_json::json;

#[test]
fn prepara_plantilla_legal_valida_y_defaults() {
    assert!(preparar_plantilla_legal(&json!({ "titulo": "", "contenidoMarkdown": "abc" }), "u1").is_err());
    assert!(preparar_plantilla_legal(&json!({ "titulo": "NDA", "contenidoMarkdown": "" }), "u1").is_err());

    let (id, doc) = preparar_plantilla_legal(
        &json!({
            "codigo": "contrato servicio",
            "titulo": "Contrato Servicio Cloud",
            "categoria": "contrato",
            "version": "v2.1",
            "contenidoMarkdown": "Cláusula primera..."
        }),
        "uid-leg",
    )
    .expect("plantilla válida");

    assert_eq!(id, "tpl-contrato_servicio");
    assert_eq!(doc["codigo"], "CONTRATO_SERVICIO");
    assert_eq!(doc["version"], "v2.1");
    assert_eq!(doc["vigente"], true);
}

#[test]
fn prepara_documento_presencial_con_codigo_csprng() {
    assert!(preparar_documento_firmado(&json!({ "tituloDocumento": "NDA" }), "u1").is_err());

    let doc = preparar_documento_firmado(
        &json!({
            "clientId": "c1",
            "clientName": "Ferni Garage",
            "tituloDocumento": "Anexo NDA Presencial",
            "modalidadFirma": "presencial",
            "lugarFirma": "Bahía Blanca"
        }),
        "uid-leg",
    )
    .expect("firma presencial válida");

    let cod = doc["codigoVerificacion"].as_str().unwrap_or("");
    assert!(cod.starts_with("LEG-"));
    assert_eq!(doc["estadoLegal"], "vigente");
}

#[test]
fn dossiers_legales_cruzan_web_y_presencial_sin_exponer_dinero() {
    let clientes = vec![json!({
        "id": "c1",
        "name": "Ferni Garage",
        "company": "Ferni Garage SRL",
        "taxId": "30-71234567-9",
        "email": "ferni@garage.com",
        "phone": "2914000000",
        "address": "Av Alem 100"
    })];
    let propuestas = vec![json!({
        "id": "p1",
        "clientId": "c1",
        "title": "App Taller BHPH",
        "status": "aceptado",
        "acceptedAt": "2026-10-01T14:00:00Z",
        "token": "wlf-998877",
        "clientIp": "190.12.34.56",
        "totalAmount": 9500,
        "currency": "USD"
    })];
    let proyectos = vec![json!({
        "id": "pr1",
        "clientId": "c1",
        "title": "App Taller BHPH",
        "status": "finalizado",
        "actaGarantiaFecha": "2026-11-16",
        "totalAmount": 9500
    })];
    let presenciales = vec![json!({
        "id": "leg-1",
        "clientId": "c1",
        "clientName": "Ferni Garage",
        "tituloDocumento": "NDA Firmado en Escribanía",
        "plantillaCodigo": "NDA",
        "modalidadFirma": "presencial",
        "fechaFirma": "2026-09-20",
        "codigoVerificacion": "LEG-123456",
        "estadoLegal": "reclamo"
    })];

    let salida = construir_dossiers_legales(&clientes, &propuestas, &proyectos, &presenciales, "ferni");
    assert_eq!(salida.len(), 1);
    assert_eq!(salida[0].total_web, 1);
    assert_eq!(salida[0].total_presenciales, 2);
    assert_eq!(salida[0].proyectos_contratados.len(), 1);
    assert_eq!(salida[0].proyectos_contratados[0].fecha_entrega_acta.as_deref(), Some("2026-11-16"));
    assert!(salida[0].tiene_reclamo_abierto);

    let serializado = serde_json::to_string(&salida).expect("json válido");
    assert!(!serializado.contains("9500"));
    assert!(!serializado.contains("totalAmount"));
    assert!(!serializado.contains("USD"));
}

#[test]
fn catalogo_oficial_incluye_contratos_reales_estatuto_y_empleados() {
    let base = plantillas_vigentes_por_defecto();
    let codigos: Vec<&str> = base.iter().map(|p| p.codigo.as_str()).collect();
    assert!(codigos.contains(&"CONTRATO_MARCO"));
    assert!(codigos.contains(&"NDA"));
    assert!(codigos.contains(&"ACTA_GARANTIA"));
    assert!(codigos.contains(&"CONTRATO_EMPLEADO"));
    assert!(codigos.contains(&"ACTA_DESVINCULACION"));
    assert!(codigos.contains(&"ACTA_CAPACITACION"));
    assert!(codigos.contains(&"ESTATUTO_WOLFTEI"));

    let contrato = base.iter().find(|p| p.codigo == "CONTRATO_MARCO").unwrap();
    assert!(contrato.contenido_markdown.contains("Departamento Judicial de Morón"));
    assert!(contrato.contenido_markdown.contains("OCTAVA"));
}
