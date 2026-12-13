/// Comandos IPC de agenda personal, proyectos, feriados y recordatorios globales.
pub mod agenda;
/// Comandos IPC CRM de clientes y servicios recurrentes.
pub mod clientes;
/// Comandos IPC comerciales de presupuestos y aceptación.
pub mod comercial;
/// Comandos IPC de mensajes entrantes y contacto web.
pub mod contacto;
/// Comandos IPC de tableros ágiles, Backlog y Sprints por área de Desarrollo.
pub mod desarrollo;
/// Comandos IPC de creación, activación y cierre de Sprints en proyectos.
pub mod desarrollo_sprints;
/// Comandos IPC de cobranzas, conciliación de pagos y gastos.
pub mod finanzas;
/// Comandos IPC de acreditación de órdenes de sueldo y retiros en Tesorería.
pub mod finanzas_liquidaciones;
/// Comandos IPC de configuración fiscal confidencial.
pub mod fiscal;
/// Comandos IPC del flujo completo entre Ventas, Arquitectura, Cobros, Desarrollo y Soporte.
pub mod flujo;
/// Comandos IPC para Blacklist comercial y plantillas rápidas de propuestas.
pub mod flujo_config;
/// Comandos IPC operativos de Bitácora documental, Demo al cliente y Aduana de Soporte.
pub mod flujo_operaciones;
/// Comandos IPC de informes técnicos diagnósticos.
pub mod informes;
/// Comandos IPC de documentación legal vigente y evidencia probatoria de clientes.
pub mod legales;
/// Comandos IPC de gestión de organización, departamentos, áreas y alta de usuarios.
pub mod organizacion;
/// Comandos IPC CRUD de proyectos y evoluciones.
pub mod proyectos;
/// Comandos IPC de encuestas, moderación de reseñas y archivado de ciclo.
pub mod proyectos_ciclo;
/// Comandos IPC de conciliación, creación desde propuesta y sincronización de vitrina.
pub mod proyectos_sync;
/// Comandos IPC de autenticación, sesión y evaluación RBAC.
pub mod sesion;
/// Comandos IPC de catálogo Apps & Tiendas y configuración promocional.
pub mod tiendas;
