use crate::core::fecha_util::ahora_iso_utc;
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

fn str_campo(v: &Value, clave: &str) -> String {
    v.get(clave)
        .and_then(|x| x.as_str())
        .map(str::trim)
        .unwrap_or("")
        .to_string()
}

/// Construye una entrada inmutable de bitácora / documentación de traspaso dentro del proyecto.
pub fn construir_registro_bitacora(
    input: &Value,
    uid: &str,
    autor: &str,
) -> Result<RegistroBitacoraProyecto, String> {
    let titulo = str_campo(input, "titulo");
    let observaciones = str_campo(input, "observaciones");
    if titulo.is_empty() || observaciones.is_empty() {
        return Err("El título y las observaciones / documentación son obligatorios.".to_string());
    }

    let mut bytes = [0u8; 4];
    rand::rng().fill_bytes(&mut bytes);
    let suf = u32::from_be_bytes(bytes) % 1_000_000;

    Ok(RegistroBitacoraProyecto {
        id: format!("bit-{suf:06}"),
        area_origen: {
            let o = str_campo(input, "areaOrigen");
            if o.is_empty() { "DES".to_string() } else { o }
        },
        area_destino: {
            let d = str_campo(input, "areaDestino");
            if d.is_empty() { "PROYECTO".to_string() } else { d }
        },
        autor_nombre: autor.to_string(),
        autor_uid: uid.to_string(),
        tipo_movimiento: {
            let t = str_campo(input, "tipoMovimiento");
            if t.is_empty() { "traspaso".to_string() } else { t }
        },
        titulo,
        observaciones,
        link_demo: {
            let l = str_campo(input, "linkDemo");
            (!l.is_empty()).then_some(l)
        },
        estado_proyecto_resultante: {
            let e = str_campo(input, "estadoProyectoResultante");
            (!e.is_empty()).then_some(e)
        },
        fecha_iso: ahora_iso_utc(),
    })
}
