use crate::core::estado_backend::BackendState;
use crate::core::fecha_util::ahora_iso_utc;
use crate::core::organizacion_core::{
    areas_base, construir_doc_usuario, departamentos_base, validar_alta_usuario,
    validar_edicion_usuario, ActualizarUsuarioInput, CrearUsuarioInput, EstructuraOrganizacionDto,
};
use crate::core::politica_acceso::{
    area_pertenece_a_departamento, normalizar_usuario, resolver_rol_efectivo, tiene_permiso,
};
use crate::database::firebase_auth_rest::registrar_usuario_firebase_auth;
use crate::database::firestore_rest::{
    actualizar_campos, guardar_documento_id, listar_coleccion,
};
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, State};

const EVENTO_ORG: &str = "organizacion://actualizada";

/// Devuelve el organigrama completo (departamentos, áreas y nómina) validando permisos RBAC en Rust.
#[tauri::command]
pub async fn listar_estructura_organizacion(
    state: State<'_, BackendState>,
) -> Result<EstructuraOrganizacionDto, String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "organizacion:gestionar")
        && !tiene_permiso(&ctx.usuario, "usuarios:gestionar")
    {
        return Err("No tenés permiso para consultar la estructura organizacional.".to_string());
    }

    let mut departamentos =
        listar_coleccion(&ctx.project_id, &ctx.id_token, "departamentos").await?;
    if departamentos.is_empty() {
        departamentos = departamentos_base();
    }

    let mut areas = listar_coleccion(&ctx.project_id, &ctx.id_token, "areas").await?;
    if areas.is_empty() {
        areas = areas_base();
    }

    let raw_users = listar_coleccion(&ctx.project_id, &ctx.id_token, "usuarios").await?;
    let usuarios: Vec<Value> = raw_users
        .into_iter()
        .map(|u| {
            let uid = u
                .get("uid")
                .or_else(|| u.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let norm = normalizar_usuario(&uid, u.get("email").and_then(|v| v.as_str()), &u);
            serde_json::to_value(norm).unwrap_or(u)
        })
        .collect();

    Ok(EstructuraOrganizacionDto {
        departamentos,
        areas,
        usuarios,
    })
}

/// Crea o actualiza un Departamento en el organigrama.
#[tauri::command]
pub async fn guardar_departamento_backend(
    id: String,
    nombre: String,
    activo: bool,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "organizacion:gestionar") {
        return Err("No tenés permiso para gestionar departamentos.".to_string());
    }

    let codigo = id.trim().to_uppercase();
    let nom = nombre.trim();
    if codigo.is_empty() || nom.is_empty() {
        return Err("Código y nombre del departamento son obligatorios.".to_string());
    }

    guardar_documento_id(
        &ctx.project_id,
        &ctx.id_token,
        "departamentos",
        &codigo,
        &json!({
            "codigo": codigo,
            "nombre": nom,
            "activo": activo,
            "updatedAt": ahora_iso_utc(),
        }),
    )
    .await?;

    let _ = app.emit(EVENTO_ORG, ());
    Ok(())
}

/// Crea o actualiza un Área asignada a un Departamento padre.
#[tauri::command]
pub async fn guardar_area_backend(
    id: String,
    departamento_id: String,
    nombre: String,
    activa: bool,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    if !tiene_permiso(&ctx.usuario, "organizacion:gestionar") {
        return Err("No tenés permiso para gestionar áreas.".to_string());
    }

    let cod_area = id.trim().to_uppercase();
    let cod_depto = departamento_id.trim().to_uppercase();
    let nom = nombre.trim();
    if cod_area.is_empty() || cod_depto.is_empty() || nom.is_empty() {
        return Err("Código, departamento padre y nombre del área son obligatorios.".to_string());
    }

    guardar_documento_id(
        &ctx.project_id,
        &ctx.id_token,
        "areas",
        &cod_area,
        &json!({
            "departamentoId": cod_depto,
            "nombre": nom,
            "activa": activa,
            "updatedAt": ahora_iso_utc(),
        }),
    )
    .await?;

    let _ = app.emit(EVENTO_ORG, ());
    Ok(())
}

/// Da de alta un nuevo usuario (`director`, `ejecutivo`, `empleado`) en Firebase Auth + `/usuarios/{uid}` sin cerrar sesión.
#[tauri::command]
pub async fn crear_usuario_organizacion_backend(
    input: CrearUsuarioInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<Value, String> {
    let ctx = state.requerir_sesion()?;
    let (rol, depto, area) = validar_alta_usuario(&input, &ctx.usuario)?;
    let Some(ref api_key) = ctx.api_key else {
        return Err("No hay apiKey configurada en la sesión para registrar usuarios.".to_string());
    };

    let nuevo_uid = registrar_usuario_firebase_auth(api_key, &input.email, &input.password).await?;
    let doc_usuario = construir_doc_usuario(&nuevo_uid, &input, rol, depto, area, &ctx.usuario);

    guardar_documento_id(
        &ctx.project_id,
        &ctx.id_token,
        "usuarios",
        &nuevo_uid,
        &doc_usuario,
    )
    .await?;

    let _ = app.emit(EVENTO_ORG, ());
    Ok(doc_usuario)
}

/// Actualiza el rol, departamento/área o estado habilitado de un usuario del equipo.
#[tauri::command]
pub async fn actualizar_usuario_organizacion_backend(
    patch: ActualizarUsuarioInput,
    app: AppHandle,
    state: State<'_, BackendState>,
) -> Result<(), String> {
    let ctx = state.requerir_sesion()?;
    validar_edicion_usuario(&patch, &ctx.usuario)?;

    let mut mapa = Map::new();
    if let Some(ref r) = patch.role {
        let rol = resolver_rol_efectivo(Some(r), None);
        mapa.insert(
            "role".into(),
            serde_json::to_value(rol).unwrap_or(Value::String("empleado".into())),
        );
    }
    if let Some(ref d) = patch.departamento_id {
        let dl = d.trim();
        mapa.insert(
            "departamentoId".into(),
            if dl.is_empty() { Value::Null } else { Value::String(dl.to_string()) },
        );
    }
    if let Some(ref a) = patch.area_id {
        let al = a.trim();
        if !al.is_empty() {
            if let Some(ref d) = patch.departamento_id {
                if !area_pertenece_a_departamento(Some(al), Some(d.trim())) {
                    return Err("El Área elegida no pertenece al Departamento.".to_string());
                }
            }
            mapa.insert("areaId".into(), Value::String(al.to_string()));
        } else {
            mapa.insert("areaId".into(), Value::Null);
        }
    }
    if let Some(act) = patch.activo {
        mapa.insert("activo".into(), Value::Bool(act));
    }
    if let Some(ref nom) = patch.nombre_completo {
        mapa.insert("nombreCompleto".into(), Value::String(nom.trim().to_string()));
    }
    mapa.insert("updatedAt".into(), Value::String(ahora_iso_utc()));

    actualizar_campos(
        &ctx.project_id,
        &ctx.id_token,
        "usuarios",
        &patch.uid,
        &Value::Object(mapa),
    )
    .await?;

    let _ = app.emit(EVENTO_ORG, ());
    Ok(())
}
