use crate::core::fecha_util::ahora_iso_utc;
use crate::core::politica_acceso::{area_pertenece_a_departamento, resolver_rol_efectivo, tiene_permiso};
use crate::models::organizacion::{RolUsuario, UsuarioSistema};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// Entrada para dar de alta una cuenta en Firebase Auth + `/usuarios/{uid}` sin cerrar sesión.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrearUsuarioInput {
    pub email: String,
    pub username: String,
    pub password: String,
    pub nombre_completo: Option<String>,
    pub role: String,
    pub departamento_id: Option<String>,
    pub area_id: Option<String>,
}

/// Entrada para modificar rol, departamento/área o estado habilitado de un usuario existente.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActualizarUsuarioInput {
    pub uid: String,
    pub role: Option<String>,
    pub departamento_id: Option<String>,
    pub area_id: Option<String>,
    pub activo: Option<bool>,
    pub nombre_completo: Option<String>,
}

/// Estructura completa del organigrama y nómina devuelta a la UI de Administración.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstructuraOrganizacionDto {
    pub departamentos: Vec<Value>,
    pub areas: Vec<Value>,
    pub usuarios: Vec<Value>,
}

/// Catálogo inicial por defecto de Departamentos según `ARQUITECTURA_ORGANIZACIONAL.md`.
pub fn departamentos_base() -> Vec<Value> {
    vec![
        json!({ "id": "DIR", "nombre": "Dirección", "codigo": "DIR", "activo": true }),
        json!({ "id": "LEG", "nombre": "Legales", "codigo": "LEG", "activo": true }),
        json!({ "id": "COM", "nombre": "Comercial", "codigo": "COM", "activo": true }),
        json!({ "id": "DES", "nombre": "Desarrollo y Soporte", "codigo": "DES", "activo": true }),
        json!({ "id": "ADM", "nombre": "Administración y Finanzas", "codigo": "ADM", "activo": true }),
        json!({ "id": "RRHH", "nombre": "Recursos Humanos", "codigo": "RRHH", "activo": true }),
    ]
}

/// Catálogo inicial por defecto de Áreas según `ARQUITECTURA_ORGANIZACIONAL.md`.
pub fn areas_base() -> Vec<Value> {
    vec![
        json!({ "id": "DIR_GRAL", "departamentoId": "DIR", "nombre": "Dirección General", "activa": true }),
        json!({ "id": "LEG_COMP", "departamentoId": "LEG", "nombre": "Contratos, Garantías y Compliance", "activa": true }),
        json!({ "id": "COM_MKT", "departamentoId": "COM", "nombre": "Marketing y Difusión", "activa": true }),
        json!({ "id": "COM_VTA", "departamentoId": "COM", "nombre": "Ventas y Presupuestos", "activa": true }),
        json!({ "id": "DES_ARQ", "departamentoId": "DES", "nombre": "Análisis y Arquitectura", "activa": true }),
        json!({ "id": "DES_DEV", "departamentoId": "DES", "nombre": "Programación y Pruebas (QA)", "activa": true }),
        json!({ "id": "DES_IMP", "departamentoId": "DES", "nombre": "Implementación y Soporte Técnico", "activa": true }),
        json!({ "id": "ADM_FAC", "departamentoId": "ADM", "nombre": "Facturación y Cobranzas", "activa": true }),
        json!({ "id": "ADM_PAG", "departamentoId": "ADM", "nombre": "Pagos y Compras", "activa": true }),
        json!({ "id": "ADM_CON", "departamentoId": "ADM", "nombre": "Contabilidad e Impuestos", "activa": true }),
        json!({ "id": "RH_SEL", "departamentoId": "RRHH", "nombre": "Selección e Ingresos", "activa": true }),
        json!({ "id": "RH_LIQ", "departamentoId": "RRHH", "nombre": "Liquidación y Asistencia", "activa": true }),
        json!({ "id": "RH_CAP", "departamentoId": "RRHH", "nombre": "Capacitación", "activa": true }),
    ]
}

/// Valida reglas de seguridad y coherencia jerárquica antes de dar de alta un nuevo usuario (OWASP A01).
pub fn validar_alta_usuario(
    input: &CrearUsuarioInput,
    creador: &UsuarioSistema,
) -> Result<(RolUsuario, Option<String>, Option<String>), String> {
    if !tiene_permiso(creador, "usuarios:gestionar") {
        return Err("No tenés permiso para crear cuentas de usuario.".to_string());
    }

    let email = input.email.trim();
    if email.is_empty() || !email.contains('@') {
        return Err("Ingresá un correo electrónico válido.".to_string());
    }
    if input.username.trim().len() < 3 {
        return Err("El nombre de usuario debe tener al menos 3 caracteres.".to_string());
    }
    if input.password.len() < 8 {
        return Err("La contraseña inicial debe tener al menos 8 caracteres (OWASP A07).".to_string());
    }

    let rol = resolver_rol_efectivo(Some(&input.role), None);
    if rol == RolUsuario::Admin && creador.role != RolUsuario::Admin {
        return Err("Solo una cuenta Admin raíz puede asignar el rol Admin.".to_string());
    }

    let depto = input
        .departamento_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let area = input
        .area_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    match rol {
        RolUsuario::Admin | RolUsuario::Director => Ok((rol, None, None)),
        RolUsuario::Ejecutivo => {
            let d = depto.ok_or_else(|| "Un Ejecutivo debe tener un Departamento asignado.".to_string())?;
            Ok((rol, Some(d), None))
        }
        RolUsuario::Empleado => {
            let d = depto.ok_or_else(|| "Un Empleado debe tener un Departamento asignado.".to_string())?;
            let a = area.ok_or_else(|| "Un Empleado debe tener un Área asignada.".to_string())?;
            if !area_pertenece_a_departamento(Some(&a), Some(&d)) {
                return Err("El Área elegida no corresponde al Departamento seleccionado.".to_string());
            }
            Ok((rol, Some(d), Some(a)))
        }
    }
}

/// Construye el documento `/usuarios/{uid}` listo para persistir en Firestore.
pub fn construir_doc_usuario(
    nuevo_uid: &str,
    input: &CrearUsuarioInput,
    rol: RolUsuario,
    depto: Option<String>,
    area: Option<String>,
    creador: &UsuarioSistema,
) -> Value {
    let ahora = ahora_iso_utc();
    json!({
        "uid": nuevo_uid,
        "username": input.username.trim(),
        "email": input.email.trim().to_lowercase(),
        "nombreCompleto": input.nombre_completo.as_deref().map(str::trim).unwrap_or(input.username.trim()),
        "role": serde_json::to_value(rol).unwrap_or(Value::String("empleado".into())),
        "departamentoId": depto,
        "areaId": area,
        "activo": true,
        "createdByUid": creador.uid,
        "createdAt": ahora,
        "updatedAt": ahora,
    })
}

/// Valida que una edición de usuario no permita auto-bloqueo ni escalada indebida.
pub fn validar_edicion_usuario(
    patch: &ActualizarUsuarioInput,
    actor: &UsuarioSistema,
) -> Result<(), String> {
    if !tiene_permiso(actor, "usuarios:gestionar") {
        return Err("No tenés permiso para administrar usuarios.".to_string());
    }
    if patch.uid.trim() == actor.uid && patch.activo == Some(false) {
        return Err("No podés deshabilitar tu propia cuenta activa.".to_string());
    }
    if let Some(ref r) = patch.role {
        let nuevo_rol = resolver_rol_efectivo(Some(r), None);
        if nuevo_rol == RolUsuario::Admin && actor.role != RolUsuario::Admin {
            return Err("Solo una cuenta Admin puede otorgar rol Admin.".to_string());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn usuario_con_rol(uid: &str, role: RolUsuario) -> UsuarioSistema {
        UsuarioSistema {
            uid: uid.into(),
            username: uid.into(),
            email: None,
            nombre_completo: None,
            role,
            departamento_id: None,
            area_id: None,
            activo: true,
            permisos_extra: vec![],
            permisos_restringidos: vec![],
        }
    }

    #[test]
    fn impide_escalada_de_privilegios_y_auto_bloqueo() {
        let director = usuario_con_rol("dir1", RolUsuario::Director);
        let empleado = usuario_con_rol("emp1", RolUsuario::Empleado);

        let intento_admin = CrearUsuarioInput {
            email: "nuevo@wolftei.com.ar".into(),
            username: "nuevo".into(),
            password: "ClaveSegura123!".into(),
            nombre_completo: None,
            role: "admin".into(),
            departamento_id: None,
            area_id: None,
        };
        assert!(validar_alta_usuario(&intento_admin, &director).is_err());
        assert!(validar_alta_usuario(&intento_admin, &empleado).is_err());

        assert!(validar_edicion_usuario(
            &ActualizarUsuarioInput {
                uid: "dir1".into(),
                role: None,
                departamento_id: None,
                area_id: None,
                activo: Some(false),
                nombre_completo: None,
            },
            &director
        )
        .is_err());
    }

    #[test]
    fn exige_departamento_y_area_coherentes_al_crear_empleado() {
        let admin = usuario_con_rol("adm1", RolUsuario::Admin);
        let err_cruzada = validar_alta_usuario(
            &CrearUsuarioInput {
                email: "dev@wolftei.com.ar".into(),
                username: "dev1".into(),
                password: "ClaveSegura123!".into(),
                nombre_completo: None,
                role: "empleado".into(),
                departamento_id: Some("DES".into()),
                area_id: Some("COM_VTA".into()),
            },
            &admin,
        );
        assert!(err_cruzada.is_err());

        let ok = validar_alta_usuario(
            &CrearUsuarioInput {
                email: "dev@wolftei.com.ar".into(),
                username: "dev1".into(),
                password: "ClaveSegura123!".into(),
                nombre_completo: None,
                role: "empleado".into(),
                departamento_id: Some("DES".into()),
                area_id: Some("DES_DEV".into()),
            },
            &admin,
        )
        .unwrap();
        assert_eq!(ok.0, RolUsuario::Empleado);
        assert_eq!(ok.1.as_deref(), Some("DES"));
        assert_eq!(ok.2.as_deref(), Some("DES_DEV"));
    }
}
