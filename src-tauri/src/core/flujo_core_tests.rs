use super::*;
use crate::core::flujo_catalogo::{catalogo_costos_terceros_y_exclusiones, construir_registro_bitacora};
use serde_json::json;

#[test]
fn solicitud_ventas_exige_problema_raiz_y_calcula_precio_en_arquitectura() {
    let bad = preparar_solicitud_estimacion(
        &json!({ "clientName": "Acme", "tituloProyecto": "App Clima", "problemaRaiz": "corto" }),
        "u1",
        "vendedor",
    );
    assert!(bad.is_err());

    let est = preparar_solicitud_estimacion(
        &json!({
            "clientName": "Acme",
            "tituloProyecto": "App Clima Mobile",
            "problemaRaiz": "Los productores pierden datos de heladas en campo sin alertas móviles.",
            "plataforma": "Mobile"
        }),
        "u1",
        "vendedor",
    )
    .expect("solicitud válida");
    assert_eq!(est["estado"], "pendiente_arquitectura");

    let cot = aplicar_cotizacion_arquitectura(
        &json!({
            "horasTotales": 40.0,
            "tarifaHoraBase": 25.0,
            "margenRiesgoPercent": 15.0,
            "currency": "USD",
            "stackRecomendado": "Angular + Tauri / Flutter",
            "modulos": [{ "name": "Pronóstico", "description": "API clima", "horasEstimadas": 40.0 }]
        }),
        "u_arq",
        "arquitecto",
    )
    .expect("cotización válida");

    assert_eq!(cot["subtotalDesarrollo"], 1000.0);
    assert_eq!(cot["precioBaseSugerido"], 1150.0);

    let mut combinada = est;
    for (k, v) in cot.as_object().unwrap() {
        combinada[k] = v.clone();
    }
    combinada["id"] = json!("est-1");

    // Descuento fuera de rango rechazado
    assert!(construir_propuesta_desde_estimacion(&combinada, 80.0, "Mucho", "", 15, 30).is_err());

    let (prop, token) =
        construir_propuesta_desde_estimacion(&combinada, 10.0, "Cierre en el mes", "", 15, 30)
            .expect("propuesta válida");
    assert!(token.starts_with("wlf-"));
    assert_eq!(prop["totalAmount"], 1035.0);
    assert_eq!(prop["status"], "enviado");
}

#[test]
fn registra_bitacora_demo_y_catalogo_terceros() {
    assert!(!catalogo_costos_terceros_y_exclusiones().is_empty());

    let reg = construir_registro_bitacora(
        &json!({
            "areaOrigen": "DES_DEV",
            "areaDestino": "ADM_FAC",
            "tipoMovimiento": "demo",
            "titulo": "Demo v1.0 aprobada con el cliente",
            "observaciones": "Cliente revisó flujo completo y aprobó paso a pago final.",
            "linkDemo": "https://demo.wolftei.com.ar/app",
            "estadoProyectoResultante": "pago_final_pendiente"
        }),
        "u_dev",
        "dev",
    )
    .expect("registro válido");

    assert!(reg.id.starts_with("bit-"));
    assert_eq!(reg.estado_proyecto_resultante.as_deref(), Some("pago_final_pendiente"));
}
