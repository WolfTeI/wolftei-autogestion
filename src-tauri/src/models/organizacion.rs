use serde::{Deserialize, Serialize};

/// Roles jerárquicos oficiales dentro de WolfTeI Autogestión.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RolUsuario {
    /// Cuenta raíz técnica del sistema (`wolftei`).
    Admin,
    /// Conducción general transversal con agenda personal propia.
    Director,
    /// Responsable jerárquico de un departamento completo.
    Ejecutivo,
    /// Operador asignado a un área puntual dentro de su departamento.
    Empleado,
}

/// Ficha normalizada de usuario autorizado junto a su rol y alcance organizacional.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsuarioSistema {
    /// Identificador único de Firebase Authentication.
    pub uid: String,
    /// Nombre corto de operador o alias interno.
    pub username: String,
    /// Correo electrónico autenticado.
    pub email: Option<String>,
    /// Nombre completo visible en el panel.
    pub nombre_completo: Option<String>,
    /// Rol jerárquico resuelto bajo principio de mínimo privilegio.
    pub role: RolUsuario,
    /// Código de departamento asignado (`null` para roles transversales).
    pub departamento_id: Option<String>,
    /// Código de área asignada (`null` si es transversal o ejecutivo de departamento).
    pub area_id: Option<String>,
    /// Indica si la cuenta se encuentra habilitada para operar.
    pub activo: bool,
    /// Permisos adicionales puntuales asignados al usuario.
    #[serde(default)]
    pub permisos_extra: Vec<String>,
    /// Permisos revocados explícitamente sobre el rol base.
    #[serde(default)]
    pub permisos_restringidos: Vec<String>,
}

/// Respuesta entregada a la interfaz Angular luego de autenticar y validar RBAC en Rust.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SesionActivaDto {
    /// Ficha normalizada del usuario autenticado.
    pub usuario: UsuarioSistema,
    /// Lista efectiva de capacidades autorizadas para controles visuales y rutas.
    pub permisos: Vec<String>,
    /// Indica si posee alcance transversal sobre todos los departamentos.
    pub es_transversal: bool,
}
