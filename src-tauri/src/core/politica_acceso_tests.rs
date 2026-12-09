use super::*;
use serde_json::json;

#[test]
fn resuelve_minimo_privilegio_salvo_raiz_wolftei() {
    assert_eq!(resolver_rol_efectivo(None, Some("juan")), RolUsuario::Empleado);
    assert_eq!(resolver_rol_efectivo(Some("hacker"), Some("ana")), RolUsuario::Empleado);
    assert_eq!(resolver_rol_efectivo(None, Some("wolftei")), RolUsuario::Admin);
    assert_eq!(resolver_rol_efectivo(Some("director"), Some("carlos")), RolUsuario::Director);
}

#[test]
fn ejecutivo_ve_todas_las_areas_de_su_departamento_y_no_ajenas() {
    let ej = normalizar_usuario(
        "u_ej",
        Some("com@wolftei.com.ar"),
        &json!({
            "username": "lider_comercial",
            "role": "ejecutivo",
            "departamentoId": "COM",
            "activo": true
        }),
    );

    assert!(puede_ver_departamento(&ej, "COM"));
    assert!(!puede_ver_departamento(&ej, "DES"));
    assert!(puede_ver_area(&ej, "COM", "COM_MKT"));
    assert!(puede_ver_area(&ej, "COM", "COM_VTA"));
    assert!(!puede_ver_area(&ej, "DES", "DES_DEV"));
    assert!(tiene_permiso(&ej, "calendario:publicar_area"));
    assert!(!tiene_permiso(&ej, "calendario:publicar_global"));
}

#[test]
fn empleado_queda_restringido_a_su_area_y_descarta_incoherencias() {
    let incoherente = normalizar_usuario(
        "u_emp_bad",
        None,
        &json!({
            "username": "dev1",
            "role": "empleado",
            "departamentoId": "DES",
            "areaId": "COM_VTA"
        }),
    );
    assert_eq!(incoherente.area_id, None);
    assert!(!puede_ver_area(&incoherente, "DES", "DES_DEV"));

    let dev = normalizar_usuario(
        "u_emp",
        None,
        &json!({
            "username": "dev2",
            "role": "empleado",
            "departamentoId": "DES",
            "areaId": "DES_DEV"
        }),
    );
    assert!(puede_ver_area(&dev, "DES", "DES_DEV"));
    assert!(!puede_ver_area(&dev, "DES", "DES_IMP"));
    assert!(tiene_permiso(&dev, "proyectos:gestionar"));
    assert!(!tiene_permiso(&dev, "propuestas:gestionar"));
    assert!(!tiene_permiso(&dev, "calendario:publicar_global"));

    let vendedor = normalizar_usuario(
        "u_vta",
        None,
        &json!({
            "username": "vendedor1",
            "role": "empleado",
            "departamentoId": "COM",
            "areaId": "COM_VTA"
        }),
    );
    assert!(puede_ver_area(&vendedor, "COM", "COM_VTA"));
    assert!(!puede_ver_area(&vendedor, "COM", "COM_MKT"));
    assert!(tiene_permiso(&vendedor, "propuestas:gestionar"));
    assert!(tiene_permiso(&vendedor, "clientes:gestionar"));
    assert!(!tiene_permiso(&vendedor, "mensajes:ver"));
    assert!(!tiene_permiso(&vendedor, "finanzas:ver_area"));
}

#[test]
fn usuario_inactivo_pierde_todos_los_permisos_y_alcances() {
    let inactivo = normalizar_usuario(
        "u_off",
        None,
        &json!({
            "username": "ex_dir",
            "role": "director",
            "activo": false
        }),
    );
    assert!(obtener_permisos_efectivos(&inactivo).is_empty());
    assert!(!es_rol_transversal(&inactivo));
    assert!(!puede_ver_area(&inactivo, "COM", "COM_VTA"));
}
