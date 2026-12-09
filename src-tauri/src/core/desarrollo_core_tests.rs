use super::*;
use crate::models::desarrollo::PrioridadTarea;

fn usr(uid: &str, role: RolUsuario, depto: Option<&str>, area: Option<&str>) -> UsuarioSistema {
    UsuarioSistema {
        uid: uid.into(),
        username: uid.into(),
        email: None,
        nombre_completo: None,
        role,
        departamento_id: depto.map(str::to_string),
        area_id: area.map(str::to_string),
        activo: true,
        permisos_extra: vec![],
        permisos_restringidos: vec![],
    }
}

#[test]
fn valida_fechas_de_sprint_y_permiso_creacion() {
    let dir = usr("d1", RolUsuario::Director, None, None);
    let com = usr("e_com", RolUsuario::Ejecutivo, Some("COM"), None);

    let err_com = preparar_nuevo_sprint(
        CrearSprintInput {
            proyecto_id: "p1".into(),
            proyecto_titulo: None,
            nombre: "Sprint 1".into(),
            objetivo: None,
            fecha_inicio: "2026-12-10".into(),
            fecha_fin: "2026-12-20".into(),
            activar_ahora: true,
            agendar_cierre_en_calendario: false,
        },
        &com,
    );
    assert!(err_com.is_err());

    let err_fecha = preparar_nuevo_sprint(
        CrearSprintInput {
            proyecto_id: "p1".into(),
            proyecto_titulo: None,
            nombre: "Sprint 1".into(),
            objetivo: None,
            fecha_inicio: "2026-12-20".into(),
            fecha_fin: "2026-12-10".into(),
            activar_ahora: true,
            agendar_cierre_en_calendario: false,
        },
        &dir,
    );
    assert!(err_fecha.is_err());

    let ok = preparar_nuevo_sprint(
        CrearSprintInput {
            proyecto_id: "p1".into(),
            proyecto_titulo: None,
            nombre: "Sprint 1".into(),
            objetivo: Some("API Rest".into()),
            fecha_inicio: "2026-12-10".into(),
            fecha_fin: "2026-12-20".into(),
            activar_ahora: true,
            agendar_cierre_en_calendario: false,
        },
        &dir,
    )
    .unwrap();
    assert_eq!(ok.estado, EstadoSprint::Activo);
}

#[test]
fn impide_mover_tarjeta_a_columna_de_otra_area_o_por_empleado_ajeno() {
    let dev = usr("dev1", RolUsuario::Empleado, Some("DES"), Some("DES_DEV"));

    let err_area = preparar_nueva_tarea(
        CrearTareaInput {
            proyecto_id: "p1".into(),
            sprint_id: None,
            area: AreaDesarrollo::Implementacion,
            estado: None,
            titulo: "Deploy VPS".into(),
            descripcion: None,
            tipo: TipoTarea::Tecnica,
            prioridad: PrioridadTarea::Media,
            estimacion_horas: Some(2.0),
        },
        &dev,
    );
    assert!(err_area.is_err());

    let tarea = preparar_nueva_tarea(
        CrearTareaInput {
            proyecto_id: "p1".into(),
            sprint_id: None,
            area: AreaDesarrollo::ProgramacionQa,
            estado: None,
            titulo: "Endpoint Login".into(),
            descripcion: None,
            tipo: TipoTarea::Feature,
            prioridad: PrioridadTarea::Alta,
            estimacion_horas: Some(6.0),
        },
        &dev,
    )
    .unwrap();
    assert_eq!(tarea.estado, "por_hacer");

    let err_col = aplicar_movimiento_tarea(
        &tarea,
        None,
        Some("entregado".into()), // Pertenece a Implementación, no a Programación/QA
        None,
        None,
        &dev,
    );
    assert!(err_col.is_err());
}

#[test]
fn aduana_de_soporte_etiqueta_mejora_cotizable_como_cambio_alcance() {
    let soporte = usr("sop1", RolUsuario::Empleado, Some("DES"), Some("DES_IMP"));
    let ticket = preparar_nueva_tarea(
        CrearTareaInput {
            proyecto_id: "p1".into(),
            sprint_id: None,
            area: AreaDesarrollo::Soporte,
            estado: None,
            titulo: "Agregar exportación PDF nueva".into(),
            descripcion: None,
            tipo: TipoTarea::Bug,
            prioridad: PrioridadTarea::Media,
            estimacion_horas: None,
        },
        &soporte,
    )
    .unwrap();

    let clasificado = aplicar_movimiento_tarea(
        &ticket,
        None,
        Some("mejora_cotizable".into()),
        None,
        None,
        &soporte,
    )
    .unwrap();
    assert_eq!(clasificado.tipo, TipoTarea::CambioAlcance);
    assert_eq!(clasificado.estado, "mejora_cotizable");
}
