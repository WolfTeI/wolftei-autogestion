use std::time::{SystemTime, UNIX_EPOCH};

/// Formatea un epoch UNIX UTC (segundos) a cadena ISO-8601 `YYYY-MM-DDTHH:MM:SSZ`.
pub fn iso_utc_desde_epoch(secs: i64) -> String {
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hh = rem / 3600;
    let mm = (rem % 3600) / 60;
    let ss = rem % 60;

    // Conversión civil determinística desde epoch UNIX (algoritmo Hinnant)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };

    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z", year, m, d, hh, mm, ss)
}

/// Genera una marca temporal ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SSZ`) sin dependencias externas.
pub fn ahora_iso_utc() -> String {
    iso_utc_desde_epoch(ahora_epoch_secs())
}

/// Suma `dias` días calendario a la fecha actual devolviendo ISO-8601 UTC.
pub fn sumar_dias_iso_utc(dias: i64) -> String {
    iso_utc_desde_epoch(ahora_epoch_secs().saturating_add(dias.saturating_mul(86_400)))
}

/// Normaliza y valida fechas calendario en formato estricto `YYYY-MM-DD`.
pub fn normalizar_fecha_iso(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.len() < 10 {
        return Err("La fecha debe tener formato YYYY-MM-DD.".to_string());
    }
    let slice = &trimmed[..10];
    let bytes = slice.as_bytes();
    let formato_valido = bytes[4] == b'-'
        && bytes[7] == b'-'
        && slice[..4].chars().all(|c| c.is_ascii_digit())
        && slice[5..7].chars().all(|c| c.is_ascii_digit())
        && slice[8..10].chars().all(|c| c.is_ascii_digit());

    if !formato_valido {
        return Err("Formato de fecha inválido (se esperaba YYYY-MM-DD).".to_string());
    }

    let mes: u32 = slice[5..7].parse().unwrap_or(0);
    let dia: u32 = slice[8..10].parse().unwrap_or(0);
    if !(1..=12).contains(&mes) || !(1..=31).contains(&dia) {
        return Err("Mes o día fuera de rango en la fecha.".to_string());
    }

    Ok(slice.to_string())
}

/// Convierte una fecha ISO `YYYY-MM-DD[THH:MM:SS...]` a segundos epoch UNIX UTC (algoritmo civil).
pub fn epoch_secs_desde_iso(raw: &str) -> Option<i64> {
    let s = raw.trim();
    if s.len() < 10 {
        return None;
    }
    let y: i64 = s[0..4].parse().ok()?;
    let m: i64 = s[5..7].parse().ok()?;
    let d: i64 = s[8..10].parse().ok()?;

    let (hh, mm, ss) = if s.len() >= 19 && (s.as_bytes()[10] == b'T' || s.as_bytes()[10] == b' ') {
        (
            s[11..13].parse::<i64>().unwrap_or(0),
            s[14..16].parse::<i64>().unwrap_or(0),
            s[17..19].parse::<i64>().unwrap_or(0),
        )
    } else {
        (0, 0, 0)
    };

    let y_adj = y - if m <= 2 { 1 } else { 0 };
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = (y_adj - era * 400) as u64;
    let mp = (if m > 2 { m - 3 } else { m + 9 }) as u64;
    let doy = (153 * mp + 2) / 5 + (d as u64) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + (doe as i64) - 719_468;

    Some(days * 86_400 + hh * 3600 + mm * 60 + ss)
}

/// Devuelve los segundos UNIX actuales del reloj del sistema.
pub fn ahora_epoch_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
