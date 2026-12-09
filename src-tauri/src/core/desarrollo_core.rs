use crate::core::fecha_util::{ahora_iso_utc, normalizar_fecha_iso};
use crate::core::politica_acceso::{es_rol_transversal, puede_ver_area, puede_ver_departamento, tiene_permiso};
use crate::models::desarrollo::{
    AreaDesarrollo, ColumnaTableroDto, CrearSprintInput, CrearTareaInput,
    DefinicionAreaTablero, EstadoSprint, SprintProyecto, TareaDesarrollo, TipoTarea,
};
use crate::models::organizacion::{RolUsuario, UsuarioSistema};

/// Devuelve los IDs de columnas válidas para una sub-área de Desarrollo y Soporte.
pub fn estados_por_area(area: AreaDesarrollo) -> &'static [(&'static str, &'static str)] {
    match area {
        AreaDesarrollo::Analisis => &[
            ("por_analizar", "Por Analizar"),
            ("relevando", "Relevando con Cliente"),
            ("disenando", "Diseño / Arquitectura BD"),
            ("listo_para_sprint", "Listo para Sprint"),
        ],
        AreaDesarrollo::ProgramacionQa => &[
            ("por_hacer", "Por Hacer (Sprint)"),
            ("en_programacion", "En Programación"),
            ("en_revision", "En Revisión"),
            ("en_qa", "En Pruebas (QA)"),
            ("bloqueado", "Bloqueado"),
            ("aprobado_qa", "Aprobado QA"),
            ("demo_cliente", "Demo con Cliente"),
        ],
        AreaDesarrollo::Implementacion => &[
            ("listo_desplegar", "Listo para Desplegar"),
            ("en_staging", "En Staging / Demo"),
            ("en_produccion", "En Producción"),
            ("pago_final_pendiente", "Pago Final (A Cobros)"),
            ("entregado", "Acta Firmada / Entregado"),
        ],
        AreaDesarrollo::Soporte => &[
            ("nuevo_triage", "Nuevo (Triage)"),
            ("en_diagnostico", "En Diagnóstico"),
            ("bug_garantia", "Bug en Garantía"),
            ("mejora_cotizable", "Mejora Nueva (A Ventas)"),
            ("resuelto", "Resuelto"),
        ],
    }
}

/// Estado inicial por defecto cuando se crea una tarjeta en un área sin columna explícita.
pub fn estado_inicial_area(area: AreaDesarrollo) -> &'static str {
    estados_por_area(area)[0].0
}

/// Valida si un estado pertenece efectivamente a la definición del área indicada.
pub fn es_estado_valido(area: AreaDesarrollo, estado: &str) -> bool {
    estados_por_area(area).iter().any(|(id, _)| *id == estado)
}

/// Traduce `AreaDesarrollo` al código de área organizacional (`DES_ARQ`, `DES_DEV`, `DES_IMP`).
pub fn codigo_area_org(area: AreaDesarrollo) -> &'static str {
    match area {
        AreaDesarrollo::Analisis => "DES_ARQ",
        AreaDesarrollo::ProgramacionQa => "DES_DEV",
        AreaDesarrollo::Implementacion | AreaDesarrollo::Soporte => "DES_IMP",
    }
}

/// Genera el catálogo descriptivo de tableros por área para que Angular lo renderice (Single Source of Truth).
pub fn construir_catalogo_tableros() -> Vec<DefinicionAreaTablero> {
    let areas = [
        (AreaDesarrollo::Analisis, "Análisis y Arquitectura"),
        (AreaDesarrollo::ProgramacionQa, "Programación y Pruebas (QA)"),
        (AreaDesarrollo::Implementacion, "Implementación y Despliegue"),
        (AreaDesarrollo::Soporte, "Soporte Post-Venta (Tickets)"),
    ];

    areas
        .into_iter()
        .map(|(area, nombre)| DefinicionAreaTablero {
            area,
            nombre: nombre.to_string(),
            columnas: estados_por_area(area)
                .iter()
                .map(|(id, label)| ColumnaTableroDto {
                    id: (*id).to_string(),
                    label: (*label).to_string(),
                })
                .collect(),
        })
        .collect()
}

/// Evalúa autorización jerárquica para operar en un área puntual de Desarrollo (OWASP A01).
pub fn validar_permiso_area_desarrollo(
    usuario: &UsuarioSistema,
    area: AreaDesarrollo,
) -> Result<(), String> {
    if !usuario.activo {
        return Err("Cuenta deshabilitada.".to_string());
    }
    if es_rol_transversal(usuario) {
        return Ok(());
    }
    if usuario.role == RolUsuario::Ejecutivo && puede_ver_departamento(usuario, "DES") {
        return Ok(());
    }
    if puede_ver_area(usuario, "DES", codigo_area_org(area)) {
        return Ok(());
    }
    if tiene_permiso(usuario, "proyectos:gestionar") && usuario.departamento_id.is_none() {
        return Ok(());
    }
    Err("Tu área asignada no tiene permisos para modificar tarjetas en esta mesa de Desarrollo.".to_string())
}

/// Evalúa autorización jerárquica para crear, activar o cerrar Sprints de Desarrollo (OWASP A01).
pub fn validar_permiso_sprint(usuario: &UsuarioSistema) -> Result<(), String> {
    if !usuario.activo {
        return Err("Usuario inactivo.".to_string());
    }
    if es_rol_transversal(usuario) {
        return Ok(());
    }
    if usuario.role == RolUsuario::Ejecutivo && puede_ver_departamento(usuario, "DES") {
        return Ok(());
    }
    if tiene_permiso(usuario, "proyectos:gestionar") && usuario.departamento_id.is_none() {
        return Ok(());
    }
    Err("Solo Dirección o el Departamento de Desarrollo y Soporte pueden gestionar Sprints.".to_string())
}

/// Valida y construye un nuevo Sprint asegurando coherencia cronológica (`fechaInicio <= fechaFin`).
pub fn preparar_nuevo_sprint(
    input: CrearSprintInput,
    usuario: &UsuarioSistema,
) -> Result<SprintProyecto, String> {
    validar_permiso_sprint(usuario)?;

    let nombre: String = input.nombre.trim().chars().take(100).collect();
    if nombre.is_empty() {
        return Err("El nombre del Sprint es obligatorio.".to_string());
    }
    if input.proyecto_id.trim().is_empty() {
        return Err("Falta identificar el proyecto.".to_string());
    }

    let inicio = normalizar_fecha_iso(&input.fecha_inicio)?;
    let fin = normalizar_fecha_iso(&input.fecha_fin)?;
    if fin < inicio {
        return Err("La fecha de fin del Sprint no puede ser anterior al inicio.".to_string());
    }

    let ahora = ahora_iso_utc();
    Ok(SprintProyecto {
        id: None,
        proyecto_id: input.proyecto_id.trim().to_string(),
        nombre,
        objetivo: input
            .objetivo
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.chars().take(300).collect()),
        fecha_inicio: inicio,
        fecha_fin: fin,
        estado: if input.activar_ahora {
            EstadoSprint::Activo
        } else {
            EstadoSprint::Planificado
        },
        creado_por_uid: Some(usuario.uid.clone()),
        created_at: Some(ahora.clone()),
        updated_at: Some(ahora),
    })
}

/// Valida y construye una tarjeta nueva para el Backlog (`sprint_id = None`) o un Sprint concreto.
pub fn preparar_nueva_tarea(
    input: CrearTareaInput,
    usuario: &UsuarioSistema,
) -> Result<TareaDesarrollo, String> {
    validar_permiso_area_desarrollo(usuario, input.area)?;

    let titulo: String = input.titulo.trim().chars().take(140).collect();
    if titulo.is_empty() {
        return Err("El título de la tarea es obligatorio.".to_string());
    }
    if input.proyecto_id.trim().is_empty() {
        return Err("El proyecto es obligatorio.".to_string());
    }

    let estado = input
        .estado
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| estado_inicial_area(input.area))
        .to_string();

    if !es_estado_valido(input.area, &estado) {
        return Err("El estado elegido no corresponde a esta área de Desarrollo.".to_string());
    }

    let ahora = ahora_iso_utc();
    Ok(TareaDesarrollo {
        id: None,
        proyecto_id: input.proyecto_id.trim().to_string(),
        sprint_id: input
            .sprint_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string),
        area: input.area,
        estado,
        titulo,
        descripcion: input
            .descripcion
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.chars().take(500).collect()),
        tipo: input.tipo,
        prioridad: input.prioridad,
        estimacion_horas: input.estimacion_horas.filter(|h| *h >= 0.0 && *h <= 1000.0),
        reporte_falla: None,
        creado_por_uid: Some(usuario.uid.clone()),
        creado_por_nombre: Some(usuario.username.clone()),
        created_at: Some(ahora.clone()),
        updated_at: Some(ahora),
    })
}

/// Aplica y valida una transición de columna, reasignación de Sprint o devolución desde QA/Soporte.
pub fn aplicar_movimiento_tarea(
    existente: &TareaDesarrollo,
    nueva_area: Option<AreaDesarrollo>,
    nuevo_estado: Option<String>,
    nuevo_sprint_id: Option<Option<String>>,
    reporte_falla: Option<String>,
    usuario: &UsuarioSistema,
) -> Result<TareaDesarrollo, String> {
    let area_destino = nueva_area.unwrap_or(existente.area);
    validar_permiso_area_desarrollo(usuario, existente.area)?;
    validar_permiso_area_desarrollo(usuario, area_destino)?;

    let mut act = existente.clone();
    act.area = area_destino;

    let estado_final = nuevo_estado
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| {
            if nueva_area.is_some() && nueva_area != Some(existente.area) {
                estado_inicial_area(area_destino).to_string()
            } else {
                existente.estado.clone()
            }
        });

    if !es_estado_valido(area_destino, &estado_final) {
        return Err(format!(
            "El estado '{}' no pertenece al área seleccionada.",
            estado_final
        ));
    }

    // Regla de Aduana de Soporte: si pasa a 'mejora_cotizable', se etiqueta como cambio de alcance
    if area_destino == AreaDesarrollo::Soporte && estado_final == "mejora_cotizable" {
        act.tipo = TipoTarea::CambioAlcance;
    }

    // Si vuelve desde QA a Programación con observación de bug, registrar el reporte
    if let Some(obs) = reporte_falla.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        act.reporte_falla = Some(obs.chars().take(400).collect());
    }

    act.estado = estado_final;

    if let Some(sp) = nuevo_sprint_id {
        act.sprint_id = sp
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
    }

    act.updated_at = Some(ahora_iso_utc());
    Ok(act)
}

#[cfg(test)]
#[path = "desarrollo_core_tests.rs"]
mod tests;
