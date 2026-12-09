use super::*;
use serde_json::Map;

fn proyecto_mock(status: &str, total: f64) -> Proyecto {
    Proyecto {
        id: Some("p1".into()),
        client_id: "c1".into(),
        client_name: Some("Cliente".into()),
        client_phone: None,
        client_email: Some("privado@cliente.com".into()),
        client_company: None,
        client_tax_id: Some("20-12345678-9".into()),
        propuesta_id: None,
        title: "ERP WolfTeI".into(),
        description: None,
        status: status.into(),
        current_phase: String::new(),
        total_amount: total,
        currency: "USD".into(),
        fecha_entrega: None,
        archivado_fecha: None,
        review_token: None,
        review_completed: None,
        review_stars: None,
        review_comment: None,
        review_publicada: None,
        parent_project_id: None,
        created_at: None,
        updated_at: None,
        extras: Map::new(),
    }
}

#[test]
fn auto_heal_libera_proyecto_con_anticipo_o_30_por_ciento() {
    let p = proyecto_mock("esperando_anticipo", 1000.0);
    assert_eq!(evaluar_auto_heal_pagos(&p, &[json!({ "concept": "parcial", "amount": 200.0 })]), None);
    assert_eq!(evaluar_auto_heal_pagos(&p, &[json!({ "concept": "parcial", "amount": 350.0 })]), Some(false));
    assert_eq!(evaluar_auto_heal_pagos(&p, &[json!({ "concept": "total", "amount": 1000.0 })]), Some(true));
}

#[test]
fn vitrina_publica_filtra_solo_aprobadas_y_no_filtra_pii() {
    let mut aprobado = proyecto_mock("entregado", 500.0);
    aprobado.review_completed = Some(true);
    aprobado.review_publicada = Some(true);
    aprobado.review_stars = Some(5.0);
    aprobado.review_comment = Some("Excelente trabajo".into());

    let mut privado = proyecto_mock("entregado", 500.0);
    privado.id = Some("p2".into());
    privado.review_completed = Some(true);
    privado.review_publicada = Some(false);
    privado.review_comment = Some("No publicar".into());

    let reviews = construir_reviews_vitrina(&[aprobado, privado]);
    assert_eq!(reviews.len(), 1);
    assert_eq!(reviews[0]["projectTitle"], "ERP WolfTeI");
    assert!(reviews[0].get("clientEmail").is_none());
    assert!(reviews[0].get("clientTaxId").is_none());
}

#[test]
fn detecta_vencimiento_de_24_horas_en_entregados() {
    let mut p = proyecto_mock("entregado", 100.0);
    p.fecha_entrega = Some("2026-12-01T10:00:00Z".into());

    let ts_23h = epoch_secs_desde_iso("2026-12-02T09:00:00Z").unwrap();
    let ts_25h = epoch_secs_desde_iso("2026-12-02T11:00:00Z").unwrap();
    assert!(!proyecto_entrega_vencida(&p, ts_23h));
    assert!(proyecto_entrega_vencida(&p, ts_25h));
}

#[test]
fn genera_tokens_encuesta_csprng_con_prefijo_srv() {
    let t1 = generar_token_encuesta();
    let t2 = generar_token_encuesta();
    assert!(t1.starts_with("srv-"));
    assert_eq!(t1.len(), 16);
    assert_ne!(t1, t2);
}
