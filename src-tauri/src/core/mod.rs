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
/// Reglas financieras, recibos CSPRNG, conciliación de pagos y gastos.
pub mod finanzas_core;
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
