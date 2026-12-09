use super::*;
use crate::models::organizacion::RolUsuario;

fn usuario_demo(uid: &str, role: RolUsuario) -> UsuarioSistema {
    UsuarioSistema {
        uid: uid.to_string(),
        username: uid.to_string(),
        email: None,
        nombre_completo: None,
        role,
        departamento_id: if matches!(role, RolUsuario::Admin | RolUsuario::Director) {
            None
        } else {
            Some("DES".to_string())
        },
        area_id: if role == RolUsuario::Empleado {
            Some("DES_DEV".to_string())
        } else {
            None
        },
        activo: true,
        permisos_extra: vec![],
        permisos_restringidos: vec![],
    }
}

#[test]
fn impide_que_empleado_publique_evento_global() {
    let emp = usuario_demo("emp1", RolUsuario::Empleado);
    let res = preparar_nuevo_evento(
        CrearEventoInput {
            titulo: "Aviso para todos".to_string(),
            fecha: "2026-12-22".to_string(),
            hora: None,
            categoria: "reunion".to_string(),
            descripcion: None,
            ambito: Some(AmbitoEvento::Global),
            origen_contexto: None,
            bloquea_agenda: None,
            departamento_id: None,
            area_id: None,
            proyecto_id: None,
            proyecto_titulo: None,
            cliente_id: None,
            cliente_nombre: None,
        },
        &emp,
    );
    assert!(res.is_err());
}

#[test]
fn evento_personal_es_estrictamente_privado_y_protegido_contra_mutacion_ajena() {
    let emp1 = usuario_demo("emp1", RolUsuario::Empleado);
    let emp2 = usuario_demo("emp2", RolUsuario::Empleado);
    let dir = usuario_demo("dir1", RolUsuario::Director);

    let ev = preparar_nuevo_evento(
        CrearEventoInput {
            titulo: "Médico".to_string(),
            fecha: "2026-12-18".to_string(),
            hora: Some("09:00".to_string()),
            categoria: "bloqueo_ocupado".to_string(),
            descripcion: None,
            ambito: Some(AmbitoEvento::Personal),
            origen_contexto: None,
            bloquea_agenda: None,
            departamento_id: None,
            area_id: None,
            proyecto_id: Some("ignorado".to_string()),
            proyecto_titulo: None,
            cliente_id: None,
            cliente_nombre: None,
        },
        &emp1,
    )
    .expect("Debe crear evento personal");

    assert_eq!(ev.proyecto_id, None);
    assert_eq!(ev.bloquea_agenda, Some(true));
    assert!(usuario_puede_ver_evento(&ev, &emp1));
    assert!(!usuario_puede_ver_evento(&ev, &emp2));
    assert!(!usuario_puede_ver_evento(&ev, &dir));
    assert!(usuario_puede_mutar_evento(&ev, &emp2).is_err());
    assert!(usuario_puede_mutar_evento(&ev, &dir).is_err());
}

#[test]
fn director_puede_crear_global_y_cualquier_usuario_activo_lo_ve() {
    let dir = usuario_demo("dir1", RolUsuario::Director);
    let emp = usuario_demo("emp1", RolUsuario::Empleado);

    let global = preparar_nuevo_evento(
        CrearEventoInput {
            titulo: "Cierre anual".to_string(),
            fecha: "2026-12-30".to_string(),
            hora: None,
            categoria: "reunion".to_string(),
            descripcion: None,
            ambito: Some(AmbitoEvento::Global),
            origen_contexto: None,
            bloquea_agenda: None,
            departamento_id: None,
            area_id: None,
            proyecto_id: None,
            proyecto_titulo: None,
            cliente_id: None,
            cliente_nombre: None,
        },
        &dir,
    )
    .expect("Director puede crear global");

    assert!(usuario_puede_ver_evento(&global, &emp));
    assert!(usuario_puede_mutar_evento(&global, &emp).is_err());
    assert!(usuario_puede_mutar_evento(&global, &dir).is_ok());
}

#[test]
fn valida_formato_estricto_de_fecha_iso() {
    assert_eq!(normalizar_fecha_iso("2026-12-08").unwrap(), "2026-12-08");
    assert!(normalizar_fecha_iso("2026-13-01").is_err());
    assert!(normalizar_fecha_iso("08/12/2026").is_err());
}
