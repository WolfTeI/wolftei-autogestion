use serde::{Deserialize, Serialize};

/// Ámbito que determina la visibilidad y privacidad de un evento agendado.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AmbitoEvento {
    /// Evento privado exclusivo del usuario creador (`creado_por_uid`).
    Personal,
    /// Cita, revisión o entrega vinculada a un proyecto/cliente específico.
    Proyecto,
    /// Aviso o hito interno restringido a un departamento/área.
    Area,
    /// Recordatorio global para todo el equipo (solo roles superiores).
    Global,
}

/// Contexto que originó automáticamente el evento.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrigenContextoEvento {
    /// Creado manualmente desde el Calendario o panel lateral.
    CalendarioUsuario,
    /// Creado desde el expediente de un Proyecto.
    DetalleProyecto,
    /// Derivado de las fechas principales del proyecto.
    HitoProyectoBase,
}

/// Representación completa de un evento almacenado en `calendar_events`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventoCalendario {
    /// Identificador del documento en Firestore.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// Título descriptivo del evento o cita.
    pub titulo: String,
    /// Fecha calendario en formato ISO `YYYY-MM-DD`.
    pub fecha: String,
    /// Hora opcional `HH:mm`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hora: Option<String>,
    /// Categoría funcional (`reunion`, `bloqueo_ocupado`, `cita_cliente`, etc.).
    pub categoria: String,
    /// Notas o detalle opcional.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub descripcion: Option<String>,
    /// Ámbito resuelto del evento.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ambito: Option<AmbitoEvento>,
    /// Contexto desde donde se generó el registro.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origen_contexto: Option<OrigenContextoEvento>,
    /// UID del operador que generó el evento.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creado_por_uid: Option<String>,
    /// Nombre visible del operador creador.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creado_por_nombre: Option<String>,
    /// Marca si bloquea disponibilidad en agenda.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bloquea_agenda: Option<bool>,
    /// Departamento vinculado cuando aplica alcance organizacional.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub departamento_id: Option<String>,
    /// Área vinculada cuando aplica alcance organizacional.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub area_id: Option<String>,
    /// ID del proyecto asociado (solo cuando `ambito == Proyecto`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proyecto_id: Option<String>,
    /// Título del proyecto asociado.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proyecto_titulo: Option<String>,
    /// ID del cliente asociado al proyecto.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cliente_id: Option<String>,
    /// Nombre del cliente asociado.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cliente_nombre: Option<String>,
    /// Marca temporal ISO de creación.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    /// Marca temporal ISO de última modificación.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

/// Carga de entrada enviada desde la interfaz para crear un nuevo evento.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrearEventoInput {
    pub titulo: String,
    pub fecha: String,
    pub hora: Option<String>,
    pub categoria: String,
    pub descripcion: Option<String>,
    pub ambito: Option<AmbitoEvento>,
    pub origen_contexto: Option<OrigenContextoEvento>,
    pub bloquea_agenda: Option<bool>,
    pub departamento_id: Option<String>,
    pub area_id: Option<String>,
    pub proyecto_id: Option<String>,
    pub proyecto_titulo: Option<String>,
    pub cliente_id: Option<String>,
    pub cliente_nombre: Option<String>,
}

/// Carga parcial enviada desde la interfaz para actualizar un evento existente.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActualizarEventoInput {
    pub titulo: Option<String>,
    pub fecha: Option<String>,
    pub hora: Option<String>,
    pub categoria: Option<String>,
    pub descripcion: Option<String>,
    pub ambito: Option<AmbitoEvento>,
    pub bloquea_agenda: Option<bool>,
}
