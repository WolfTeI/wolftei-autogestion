use super::*;

#[test]
fn blacklist_valida_tipos_y_rechaza_entradas_vacias() {
    assert!(preparar_item_blacklist(&json!({ "titulo": "OK" })).is_err());

    let bl = preparar_item_blacklist(&json!({
        "titulo": "Scraping sin permiso",
        "tipoRegla": "bloqueado",
        "reglaAlcance": "No realizable bajo ética WolfTeI"
    }))
    .unwrap();
    assert_eq!(bl["tipoRegla"], "bloqueado");
    assert_eq!(bl["activo"], true);
}

#[test]
fn plantilla_calcula_precio_sugerido_y_emite_propuesta_con_descuento_acotado() {
    let tpl = preparar_plantilla_propuesta(&json!({
        "titulo": "Web Express",
        "plataforma": "Web",
        "stackRecomendado": "Angular + Firebase",
        "tarifaHoraBase": 20.0,
        "margenRiesgoPercent": 10.0,
        "modulos": [
            { "name": "Landing", "description": "UI", "horasEstimadas": 30.0 }
        ]
    }))
    .unwrap();
    assert_eq!(tpl["horasTotales"], 30.0);
    assert_eq!(tpl["precioBaseSugerido"], 660.0);

    assert!(construir_propuesta_desde_plantilla(
        &tpl,
        &json!({ "clientName": "ACME", "descuentoPercent": 60.0 })
    )
    .is_err());

    let (prop, tok) = construir_propuesta_desde_plantilla(
        &tpl,
        &json!({
            "clientName": "ACME",
            "descuentoPercent": 10.0,
            "costosTercerosExcluidos": ["Hosting / VPS a cargo del cliente"]
        }),
    )
    .unwrap();
    assert!(tok.starts_with("wlf-"));
    assert_eq!(prop["totalAmount"], 594.0);
    assert_eq!(prop["status"], "enviado");
}
