use super::*;

#[test]
fn genera_recibos_unicos_con_csprng_y_formato_valido() {
    let r1 = generar_numero_recibo_csprng();
    let r2 = generar_numero_recibo_csprng();
    assert!(r1.starts_with("REC-"));
    assert_eq!(r1.len(), 17);
    assert_ne!(r1, r2);
}

#[test]
fn sincroniza_proyecto_al_acreditar_anticipo_o_total() {
    let patch_ant = calcular_sync_proyecto_al_pagar("anticipo", "esperando_anticipo", false).unwrap();
    assert_eq!(patch_ant["anticipoCobrado"], true);
    assert_eq!(patch_ant["status"], "en_progreso");
    assert_eq!(patch_ant["currentPhase"], "Desarrollo");

    let patch_tot = calcular_sync_proyecto_al_pagar("total", "en_progreso", false).unwrap();
    assert_eq!(patch_tot["anticipoCobrado"], true);
    assert_eq!(patch_tot["saldoCobrado"], true);
    assert!(patch_tot.get("status").is_none());

    let patch_final =
        calcular_sync_proyecto_al_pagar("saldo", "pago_final_pendiente", true).unwrap();
    assert_eq!(patch_final["saldoCobrado"], true);
    assert_eq!(patch_final["status"], "entregado");
    assert!(patch_final["fechaEntrega"].as_str().is_some());

    let patch_demo = calcular_sync_proyecto_al_pagar("cuota", "demo_cliente", true).unwrap();
    assert_eq!(patch_demo["status"], "entregado");

    assert!(calcular_sync_proyecto_al_pagar("cuota", "en_progreso", false).is_none());
}

#[test]
fn rechaza_montos_no_positivos_en_pagos_y_gastos() {
    assert!(preparar_nuevo_pago(&json!({ "amount": 0 })).is_err());
    assert!(preparar_nuevo_pago(&json!({ "amount": -50 })).is_err());
    assert!(preparar_nuevo_gasto(&json!({ "concepto": "VPS", "monto": -1 })).is_err());
    assert!(preparar_nuevo_gasto(&json!({ "concepto": "  ", "monto": 20 })).is_err());

    let ok = preparar_nuevo_gasto(&json!({ "concepto": " Servidor VPS ", "monto": 45.5 })).unwrap();
    assert_eq!(ok["concepto"], "Servidor VPS");
    assert_eq!(ok["estadoPago"], "pagado");

    assert!(preparar_nuevo_gasto(&json!({
        "concepto": "Algo",
        "monto": 100,
        "tipoDestino": "cualquiera"
    }))
    .is_err());

    let orden = preparar_nuevo_gasto(&json!({
        "concepto": "Retiro de Ganancias Socio",
        "monto": 500,
        "tipoDestino": "retiro_capital",
        "estadoPago": "pendiente_pago",
        "periodoMes": "2026-12",
        "beneficiario": "Carlos Prost",
        "origenArea": "RH_LIQ"
    }))
    .unwrap();
    assert_eq!(orden["estadoPago"], "pendiente_pago");
    assert_eq!(orden["tipoDestino"], "retiro_capital");
    assert_eq!(orden["periodoMes"], "2026-12");

    let confirmacion = preparar_confirmacion_pago_egreso(
        &orden,
        &json!({ "metodoPago": "usdt", "comprobanteRef": "TX-991" }),
        "Tesorero WolfTeI",
    )
    .unwrap();
    assert_eq!(confirmacion["estadoPago"], "pagado");
    assert_eq!(confirmacion["comprobanteRef"], "TX-991");
    assert!(preparar_confirmacion_pago_egreso(&confirmacion, &json!({}), "X").is_err());
}

#[test]
fn prepara_pago_con_fecha_cobro_real_y_periodo() {
    let p = preparar_nuevo_pago(&json!({
        "amount": 750.0,
        "currency": "USD",
        "fechaCobro": "2026-11-18"
    }))
    .unwrap();
    assert_eq!(p["fechaCobro"], "2026-11-18");
    assert_eq!(p["periodoMes"], "2026-11");

    // Exige cotización > 1 si pagan en ARS sobre contrato en USD
    assert!(preparar_nuevo_pago(&json!({
        "amount": 600000.0,
        "currency": "ARS",
        "contractCurrency": "USD",
        "exchangeRate": 1.0
    }))
    .is_err());

    let p_ars = preparar_nuevo_pago(&json!({
        "amount": 600000.0,
        "currency": "ARS",
        "contractCurrency": "USD",
        "exchangeRate": 1200.0,
        "fechaCobro": "2026-12-05"
    }))
    .unwrap();
    assert_eq!(p_ars["montoEquivalenteContrato"], 500.0);
    assert_eq!(equivalente_en_moneda_contrato(500.0, "USD", "ARS", 1200.0), 600000.0);
}

#[test]
fn resuelve_cliente_en_pagos_huerfanos_cruzando_propuestas_y_proyectos() {
    let pago = json!({ "id": "p1", "propuestaId": "prop_9" });
    let props = vec![json!({ "id": "prop_9", "clientId": "cli_77" })];
    assert_eq!(
        resolver_cliente_pago_huerfano(&pago, &props, &[]),
        Some("cli_77".to_string())
    );
}
