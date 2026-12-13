use crate::core::fecha_util::ahora_iso_utc;
use crate::core::str_trim;
use crate::models::flujo::{ReferenciaCostoTercero, RegistroBitacoraProyecto};
use rand::RngCore;
use serde_json::Value;

/// Catálogo maestro de servicios de terceros y exclusiones para orientar a Ventas y Arquitectura.
pub fn catalogo_costos_terceros_y_exclusiones() -> Vec<ReferenciaCostoTercero> {
    vec![
        ReferenciaCostoTercero {
            codigo: "HOSTING_VPS".to_string(),
            categoria: "Infraestructura".to_string(),
            titulo: "Hosting / VPS / Cloud (Hostinger, AWS, Firebase Blaze)".to_string(),
            regla_alcance: "Costo recurrente directo del cliente; WolfTeI configura y entrega credenciales al finalizar.".to_string(),
            costo_adicional_tipo: "Abono externo mensual/anual del cliente".to_string(),
        },
        ReferenciaCostoTercero {
            codigo: "DOMINIO_DNS".to_string(),
            categoria: "Infraestructura".to_string(),
            titulo: "Dominio (.com / .com.ar) y SSL".to_string(),
            regla_alcance: "Registro anual a nombre del cliente en NIC.ar o registrador internacional.".to_string(),
            costo_adicional_tipo: "Renovación anual externa".to_string(),
        },
        ReferenciaCostoTercero {
            codigo: "STORES_PUBLICACION".to_string(),
            categoria: "Tiendas Móviles / Desktop".to_string(),
            titulo: "Cuentas Google Play Console, Apple Developer o Microsoft Store".to_string(),
            regla_alcance: "La cuenta desarrolladora pertenece al cliente o se cotiza tarifa de gestión/publicación aparte.".to_string(),
            costo_adicional_tipo: "Fee oficial de tienda (USD 25 / USD 99 anual)".to_string(),
        },
        ReferenciaCostoTercero {
            codigo: "APIS_TERCEROS".to_string(),
            categoria: "Integraciones Externas".to_string(),
            titulo: "WhatsApp Business API, SMS, Maps, OpenAI o Facturación ARCA de terceros".to_string(),
            regla_alcance: "Consumo por volumen facturado por el proveedor externo; no incluido en licencia base.".to_string(),
            costo_adicional_tipo: "Pago por uso externo".to_string(),
        },
        ReferenciaCostoTercero {
            codigo: "NO_INCLUIDO_ALCANCE".to_string(),
            categoria: "Límite de Alcance".to_string(),
            titulo: "Carga masiva histórica de datos no estructurados / Rediseño de marca".to_string(),
            regla_alcance: "Excluido del desarrollo estándar salvo cotización específica de Arquitectura.".to_string(),
            costo_adicional_tipo: "Cotización separada".to_string(),
        },
    ]
}

/// Construye una entrada inmutable de bitácora / documentación de traspaso dentro del proyecto.
pub fn construir_registro_bitacora(
    input: &Value,
    uid: &str,
    autor: &str,
) -> Result<RegistroBitacoraProyecto, String> {
    let titulo = str_trim(input, "titulo");
    let observaciones = str_trim(input, "observaciones");
    if titulo.is_empty() || observaciones.is_empty() {
        return Err("El título y las observaciones / documentación son obligatorios.".to_string());
    }

    let mut bytes = [0u8; 4];
    rand::rng().fill_bytes(&mut bytes);
    let suf = u32::from_be_bytes(bytes) % 1_000_000;

    let opt = |k: &str| match str_trim(input, k) {
        "" => None,
        s => Some(s.to_string()),
    };

    Ok(RegistroBitacoraProyecto {
        id: format!("bit-{suf:06}"),
        area_origen: opt("areaOrigen").unwrap_or_else(|| "DES".to_string()),
        area_destino: opt("areaDestino").unwrap_or_else(|| "PROYECTO".to_string()),
        autor_nombre: autor.to_string(),
        autor_uid: uid.to_string(),
        tipo_movimiento: opt("tipoMovimiento").unwrap_or_else(|| "traspaso".to_string()),
        titulo: titulo.to_string(),
        observaciones: observaciones.to_string(),
        link_demo: opt("linkDemo"),
        estado_proyecto_resultante: opt("estadoProyectoResultante"),
        fecha_iso: ahora_iso_utc(),
    })
}
