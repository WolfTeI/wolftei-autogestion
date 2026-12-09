use super::*;

#[test]
fn genera_tokens_comerciales_csprng_con_prefijos_esperados() {
    let wp1 = generar_token_propuesta();
    let wp2 = generar_token_propuesta();
    assert!(wp1.starts_with("wlf-"));
    assert_eq!(wp1.len(), 12);
    assert_ne!(wp1, wp2);

    let inf1 = generar_token_informe();
    let inf2 = generar_token_informe();
    assert!(inf1.starts_with("inf-"));
    assert_eq!(inf1.len(), 16);
    assert_ne!(inf1, inf2);
}

#[test]
fn prepara_propuesta_e_informe_con_defaults_seguros() {
    let (prop, tok_p) = preparar_nueva_propuesta(json!({ "title": "  ERP Web  ", "validDays": 20 })).unwrap();
    assert!(tok_p.starts_with("wlf-"));
    assert_eq!(prop["title"], "ERP Web");
    assert_eq!(prop["status"], "borrador");

    assert!(preparar_nuevo_informe(json!({ "title": "  " })).is_err());
    let (inf, tok_i) = preparar_nuevo_informe(json!({ "title": "Relevamiento" })).unwrap();
    assert!(tok_i.starts_with("inf-"));
    assert_eq!(inf["status"], "borrador");
}

#[test]
fn valida_campos_requeridos_en_mensaje_contacto() {
    assert!(preparar_mensaje_contacto(&json!({ "name": "Ana", "email": "", "message": "Hola" })).is_err());
    let ok = preparar_mensaje_contacto(&json!({
        "name": " Ana ",
        "email": "ana@empresa.com",
        "subject": "Consulta",
        "message": "Necesito presupuesto"
    }))
    .unwrap();
    assert_eq!(ok["name"], "Ana");
}
