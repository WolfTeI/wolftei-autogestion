/// Reglas de dominio CRM para clientes y servicios de mantenimiento.
pub mod clientes_core;
/// Reglas comerciales (presupuestos, informes técnicos y contacto web).
pub mod comercial_core;
/// Reglas de negocio de tableros ágiles, Backlog, Sprints y Desarrollo por área.
pub mod desarrollo_core;
/// Estado seguro de sesión autenticada en memoria del backend.
pub mod estado_backend;
/// Utilidades de fecha y hora UTC sin dependencias externas.
pub mod fecha_util;
/// Reglas financieras, recibos CSPRNG y conciliación de pagos.
pub mod finanzas_core;
/// Validación de egresos OPEX, compras CAPEX, sueldos y retiros de capital.
pub mod finanzas_core_egresos;
/// Catálogo de costos externos y bitácoras documentales de traspaso entre áreas.
pub mod flujo_catalogo;
/// Reglas de flujo completo (Ventas ↔ Arquitectura, Demo al cliente, Bitácora y Terceros).
pub mod flujo_core;
/// Catálogos editables de Blacklist comercial, exclusiones y plantillas rápidas de propuestas.
pub mod flujo_plantillas;
/// Definiciones base estáticas para Blacklist y plantillas rápidas de propuestas.
pub mod flujo_plantillas_base;
/// Reglas jurídicas de documentación vigente y validación de firmas de clientes.
pub mod legales_core;
/// Constructor probatorio de dossiers legales sin exposición de datos financieros.
pub mod legales_dossier;
/// Extractores auxiliares de proyectos y actas para dossiers legales.
pub mod legales_extractores;
/// Catálogo maestro oficial de contratos, NDA, actas, estatuto y empleo de WolfTeI.
pub mod legales_plantillas_base;
/// Motor de agenda, privacidad por usuario, validación de eventos y sanitización.
pub mod motor_agenda;
/// Reglas de gestión organizacional (departamentos, áreas y alta de usuarios).
pub mod organizacion_core;
/// Motor determinístico RBAC, permisos y visibilidad jerárquica.
pub mod politica_acceso;
/// Reglas de dominio de proyectos, conciliación de pagos, vitrina y vencimientos.
pub mod proyectos_core;
/// Reglas de catálogo en tiendas oficiales y configuración global.
pub mod tiendas_core;

/// Genera un identificador CSPRNG con prefijo y bytes hexadecimales sin asignaciones intermedias (DRY / OWASP A02).
pub(crate) fn generar_id_csprng(prefijo: &str, bytes_len: usize, mayusculas: bool) -> String {
    use rand::RngCore;
    use std::fmt::Write;
    let len = bytes_len.min(32);
    let mut buf = [0u8; 32];
    rand::rng().fill_bytes(&mut buf[..len]);
    let mut salida = String::with_capacity(prefijo.len() + len * 2);
    salida.push_str(prefijo);
    for &b in &buf[..len] {
        let _ = if mayusculas {
            write!(&mut salida, "{b:02X}")
        } else {
            write!(&mut salida, "{b:02x}")
        };
    }
    salida
}

/// Extrae una referencia `&str` recortada desde un campo JSON sin alocar `String`.
pub(crate) fn str_trim<'a>(v: &'a serde_json::Value, clave: &str) -> &'a str {
    v.get(clave).and_then(|x| x.as_str()).map(str::trim).unwrap_or("")
}
