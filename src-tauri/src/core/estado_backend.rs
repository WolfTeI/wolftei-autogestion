use crate::models::organizacion::{SesionActivaDto, UsuarioSistema};
use std::sync::RwLock;

/// Contexto completo de la sesión autenticada que reside exclusivamente en el backend Rust.
#[derive(Debug, Clone)]
pub struct ContextoSesion {
    /// Identificador del proyecto Firebase activo.
    pub project_id: String,
    /// Clave pública Web de Firebase para operaciones Identity Toolkit REST autorizadas.
    pub api_key: Option<String>,
    /// Token JWT Bearer emitido por Firebase Authentication.
    pub id_token: String,
    /// Ficha normalizada del usuario con su rol, departamento y área.
    pub usuario: UsuarioSistema,
    /// Capacidades efectivas calculadas para el usuario.
    pub permisos: Vec<String>,
    /// Indicador rápido de rol transversal (`Admin` o `Director`).
    pub es_transversal: bool,
}

impl ContextoSesion {
    /// Convierte el contexto interno seguro (sin exponer `id_token` ni `project_id`) a DTO de UI.
    pub fn a_dto(&self) -> SesionActivaDto {
        SesionActivaDto {
            usuario: self.usuario.clone(),
            permisos: self.permisos.clone(),
            es_transversal: self.es_transversal,
        }
    }
}

/// Estado compartido thread-safe administrado por Tauri.
pub struct BackendState {
    sesion: RwLock<Option<ContextoSesion>>,
}

impl BackendState {
    /// Inicializa un estado sin sesión activa.
    pub fn nuevo() -> Self {
        Self {
            sesion: RwLock::new(None),
        }
    }

    /// Reemplaza el contexto de sesión activo en memoria.
    pub fn establecer_sesion(&self, ctx: ContextoSesion) -> Result<(), String> {
        let mut guard = self
            .sesion
            .write()
            .map_err(|_| "Error interno accediendo al estado de sesión.".to_string())?;
        *guard = Some(ctx);
        Ok(())
    }

    /// Limpia por completo la sesión en memoria al cerrar sesión.
    pub fn limpiar_sesion(&self) -> Result<(), String> {
        let mut guard = self
            .sesion
            .write()
            .map_err(|_| "Error interno limpiando la sesión.".to_string())?;
        *guard = None;
        Ok(())
    }

    /// Devuelve una copia del contexto activo si hay un usuario autenticado y habilitado.
    pub fn requerir_sesion(&self) -> Result<ContextoSesion, String> {
        let guard = self
            .sesion
            .read()
            .map_err(|_| "Error interno leyendo estado de sesión.".to_string())?;
        let Some(ctx) = guard.as_ref() else {
            return Err("No hay sesión autenticada activa en el backend.".to_string());
        };
        if !ctx.usuario.activo {
            return Err("La cuenta de usuario se encuentra deshabilitada.".to_string());
        }
        Ok(ctx.clone())
    }
}
