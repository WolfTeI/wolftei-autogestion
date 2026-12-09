use serde::{Deserialize, Serialize};

/// Sub-áreas operativas del Departamento de Desarrollo y Soporte.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AreaDesarrollo {
    /// Análisis funcional, relevamiento y arquitectura/BD.
    Analisis,
    /// Programación por sprints, revisión técnica y pruebas QA.
    ProgramacionQa,
    /// Despliegue en servidores/tiendas y firma de entrega.
    Implementacion,
    /// Mesa de tickets post-venta (bugs en garantía vs mejoras nuevas).
    Soporte,
}

/// Clasificación de cada ítem del Backlog o tablero.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TipoTarea {
    Feature,
    Bug,
    Tecnica,
    CambioAlcance,
}

/// Nivel de prioridad en Backlog y Sprints.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PrioridadTarea {
    Alta,
    Media,
    Baja,
}

/// Ciclo de vida de un Sprint corto dentro de un proyecto.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EstadoSprint {
    Planificado,
    Activo,
    Cerrado,
}

/// Sprint o ciclo de ejecución corto dentro de `project_sprints`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SprintProyecto {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub proyecto_id: String,
    pub nombre: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub objetivo: Option<String>,
    pub fecha_inicio: String,
    pub fecha_fin: String,
    pub estado: EstadoSprint,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creado_por_uid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

/// Tarjeta / ítem individual en Backlog, Sprint o tablero por área (`project_tasks`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TareaDesarrollo {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub proyecto_id: String,
    /// `None` indica que el ítem permanece pendiente en el Backlog del proyecto.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sprint_id: Option<String>,
    pub area: AreaDesarrollo,
    pub estado: String,
    pub titulo: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub descripcion: Option<String>,
    pub tipo: TipoTarea,
    pub prioridad: PrioridadTarea,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub estimacion_horas: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reporte_falla: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creado_por_uid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub creado_por_nombre: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

/// Definición declarativa de columna para renderizar tableros en UI desde la verdad del backend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefinicionAreaTablero {
    pub area: AreaDesarrollo,
    pub nombre: String,
    pub columnas: Vec<ColumnaTableroDto>,
}

/// Columna individual de un tablero de Desarrollo.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnaTableroDto {
    pub id: String,
    pub label: String,
}

/// Paquete completo devuelto a la UI del proyecto (`sprints`, `tareas` y esquema de columnas).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableroProyectoDto {
    pub sprints: Vec<SprintProyecto>,
    pub tareas: Vec<TareaDesarrollo>,
    pub catalogo_areas: Vec<DefinicionAreaTablero>,
}

/// Carga de entrada para crear un nuevo Sprint.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrearSprintInput {
    pub proyecto_id: String,
    pub proyecto_titulo: Option<String>,
    pub nombre: String,
    pub objetivo: Option<String>,
    pub fecha_inicio: String,
    pub fecha_fin: String,
    #[serde(default)]
    pub activar_ahora: bool,
    #[serde(default)]
    pub agendar_cierre_en_calendario: bool,
}

/// Carga de entrada para crear una nueva tarjeta en Backlog o Sprint.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrearTareaInput {
    pub proyecto_id: String,
    pub sprint_id: Option<String>,
    pub area: AreaDesarrollo,
    pub estado: Option<String>,
    pub titulo: String,
    pub descripcion: Option<String>,
    pub tipo: TipoTarea,
    pub prioridad: PrioridadTarea,
    pub estimacion_horas: Option<f64>,
}
