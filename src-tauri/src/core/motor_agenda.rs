use crate::core::politica_acceso::{
    es_rol_transversal, puede_ver_area, puede_ver_departamento, tiene_permiso,
};
use crate::models::agenda::{
    ActualizarEventoInput, AmbitoEvento, CrearEventoInput, EventoCalendario, OrigenContextoEvento,
};
use crate::models::organizacion::UsuarioSistema;

pub use crate::core::fecha_util::{ahora_iso_utc, normalizar_fecha_iso};

/// Resuelve el ámbito efectivo de un evento manteniendo compatibilidad con datos heredados.
pub fn resolver_ambito_evento(ev: &EventoCalendario) -> AmbitoEvento {
    if let Some(a) = ev.ambito {
        return a;
    }
    if ev.proyecto_id.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
        return AmbitoEvento::Proyecto;
    }
    AmbitoEvento::Personal
}

/// Regla estricta de backend para privacidad y visibilidad de eventos (OWASP A01).
pub fn usuario_puede_ver_evento(ev: &EventoCalendario, usuario: &UsuarioSistema) -> bool {
    if !usuario.activo {
        return false;
    }

    match resolver_ambito_evento(ev) {
        AmbitoEvento::Global => true,
        AmbitoEvento::Proyecto => match ev.departamento_id.as_deref() {
            Some(depto) if !depto.trim().is_empty() => puede_ver_departamento(usuario, depto),
            _ => true,
        },
        AmbitoEvento::Area => {
            if es_rol_transversal(usuario) {
                return true;
            }
            let Some(depto) = ev.departamento_id.as_deref() else {
                return false;
            };
            if let Some(area) = ev.area_id.as_deref() {
                puede_ver_area(usuario, depto, area)
            } else {
                puede_ver_departamento(usuario, depto)
            }
        }
        AmbitoEvento::Personal => {
            if let Some(creador) = ev.creado_por_uid.as_deref().filter(|s| !s.is_empty()) {
                creador == usuario.uid
            } else {
                es_rol_transversal(usuario)
            }
        }
    }
}

/// Valida si el usuario puede modificar o eliminar un evento existente.
pub fn usuario_puede_mutar_evento(ev: &EventoCalendario, usuario: &UsuarioSistema) -> Result<(), String> {
    if !usuario.activo {
        return Err("Usuario inactivo.".to_string());
    }

    match resolver_ambito_evento(ev) {
        AmbitoEvento::Global => {
            if tiene_permiso(usuario, "calendario:publicar_global") {
                Ok(())
            } else {
                Err("Solo dirección o administración puede modificar o eliminar eventos globales.".to_string())
            }
        }
        AmbitoEvento::Personal => {
            let es_dueno = ev
                .creado_por_uid
                .as_deref()
                .map(|id| id == usuario.uid)
                .unwrap_or(false);
            let es_legacy_admin =
                ev.creado_por_uid.as_deref().map(str::is_empty).unwrap_or(true)
                    && es_rol_transversal(usuario);
            if es_dueno || es_legacy_admin {
                Ok(())
            } else {
                Err("No podés modificar un evento personal de otro usuario.".to_string())
            }
        }
        AmbitoEvento::Area | AmbitoEvento::Proyecto => {
            if usuario_puede_ver_evento(ev, usuario) {
                Ok(())
            } else {
                Err("No tenés alcance sobre este evento.".to_string())
            }
        }
    }
}

/// Limita y sanitiza texto respetando la longitud máxima.
fn limpiar_texto(raw: &str, max_chars: usize) -> String {
    raw.trim().chars().take(max_chars).collect()
}

/// Construye y sella un nuevo `EventoCalendario` aplicando validaciones de ámbito, autoría y RBAC.
pub fn preparar_nuevo_evento(
    input: CrearEventoInput,
    usuario: &UsuarioSistema,
) -> Result<EventoCalendario, String> {
    if !usuario.activo {
        return Err("Cuenta deshabilitada para crear eventos.".to_string());
    }

    let titulo = limpiar_texto(&input.titulo, 120);
    if titulo.is_empty() {
        return Err("El título del evento es obligatorio.".to_string());
    }

    let fecha = normalizar_fecha_iso(&input.fecha)?;
    let categoria = limpiar_texto(&input.categoria, 40);
    if categoria.is_empty() {
        return Err("La categoría es obligatoria.".to_string());
    }

    let ambito = input.ambito.unwrap_or_else(|| {
        if input
            .proyecto_id
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false)
        {
            AmbitoEvento::Proyecto
        } else {
            AmbitoEvento::Personal
        }
    });

    if ambito == AmbitoEvento::Global && !tiene_permiso(usuario, "calendario:publicar_global") {
        return Err("No tenés permiso para emitir recordatorios globales.".to_string());
    }
    if ambito == AmbitoEvento::Area && !tiene_permiso(usuario, "calendario:publicar_area") {
        return Err("No tenés permiso para emitir eventos de área.".to_string());
    }
    if ambito == AmbitoEvento::Proyecto
        && input
            .proyecto_id
            .as_deref()
            .map(|s| s.trim().is_empty())
            .unwrap_or(true)
    {
        return Err("Un evento de proyecto debe indicar un proyectoId válido.".to_string());
    }

    let ahora = ahora_iso_utc();
    let bloquea = input
        .bloquea_agenda
        .unwrap_or_else(|| categoria == "bloqueo_ocupado");

    Ok(EventoCalendario {
        id: None,
        titulo,
        fecha,
        hora: input
            .hora
            .as_deref()
            .map(|h| limpiar_texto(h, 10))
            .filter(|h| !h.is_empty()),
        categoria,
        descripcion: input
            .descripcion
            .as_deref()
            .map(|d| limpiar_texto(d, 400))
            .filter(|d| !d.is_empty()),
        ambito: Some(ambito),
        origen_contexto: Some(input.origen_contexto.unwrap_or(match ambito {
            AmbitoEvento::Proyecto => OrigenContextoEvento::DetalleProyecto,
            _ => OrigenContextoEvento::CalendarioUsuario,
        })),
        creado_por_uid: Some(usuario.uid.clone()),
        creado_por_nombre: Some(usuario.username.clone()),
        bloquea_agenda: Some(bloquea),
        departamento_id: if ambito == AmbitoEvento::Area {
            input.departamento_id.map(|s| limpiar_texto(&s, 20))
        } else {
            None
        },
        area_id: if ambito == AmbitoEvento::Area {
            input.area_id.map(|s| limpiar_texto(&s, 30))
        } else {
            None
        },
        proyecto_id: if ambito == AmbitoEvento::Proyecto {
            input.proyecto_id.map(|s| limpiar_texto(&s, 80))
        } else {
            None
        },
        proyecto_titulo: if ambito == AmbitoEvento::Proyecto {
            input.proyecto_titulo.map(|s| limpiar_texto(&s, 140))
        } else {
            None
        },
        cliente_id: if ambito == AmbitoEvento::Proyecto {
            input.cliente_id.map(|s| limpiar_texto(&s, 80))
        } else {
            None
        },
        cliente_nombre: if ambito == AmbitoEvento::Proyecto {
            input.cliente_nombre.map(|s| limpiar_texto(&s, 140))
        } else {
            None
        },
        created_at: Some(ahora.clone()),
        updated_at: Some(ahora),
    })
}

/// Valida una actualización parcial sobre un evento ya existente en base de datos.
pub fn aplicar_actualizacion_evento(
    existente: &EventoCalendario,
    patch: ActualizarEventoInput,
    usuario: &UsuarioSistema,
) -> Result<EventoCalendario, String> {
    usuario_puede_mutar_evento(existente, usuario)?;

    if patch.ambito == Some(AmbitoEvento::Global)
        && !tiene_permiso(usuario, "calendario:publicar_global")
    {
        return Err("No podés promover un evento a global sin permiso superior.".to_string());
    }

    let mut actualizado = existente.clone();
    if let Some(t) = patch.titulo {
        let limpio = limpiar_texto(&t, 120);
        if limpio.is_empty() {
            return Err("El título no puede quedar vacío.".to_string());
        }
        actualizado.titulo = limpio;
    }
    if let Some(f) = patch.fecha {
        actualizado.fecha = normalizar_fecha_iso(&f)?;
    }
    if let Some(h) = patch.hora {
        let lh = limpiar_texto(&h, 10);
        actualizado.hora = if lh.is_empty() { None } else { Some(lh) };
    }
    if let Some(c) = patch.categoria {
        actualizado.categoria = limpiar_texto(&c, 40);
    }
    if let Some(d) = patch.descripcion {
        let ld = limpiar_texto(&d, 400);
        actualizado.descripcion = if ld.is_empty() { None } else { Some(ld) };
    }
    if let Some(a) = patch.ambito {
        actualizado.ambito = Some(a);
    }
    if let Some(b) = patch.bloquea_agenda {
        actualizado.bloquea_agenda = Some(b);
    }
    actualizado.updated_at = Some(ahora_iso_utc());

    Ok(actualizado)
}

#[cfg(test)]
#[path = "motor_agenda_tests.rs"]
mod tests;
