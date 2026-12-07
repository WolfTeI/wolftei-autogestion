/**
 * Lógica del popup de WolfTeI Store Scraper.
 * Escanea en vivo la vista actual (Partner Center Summary, Play Console o ficha pública)
 * sin arrastrar caché vieja de otras pestañas, y envía los KPIs al puente local de WolfTeI.
 */

let ultimoPayloadExtraido = {};

const camposEditable = [
  'nombre',
  'plataforma',
  'paqueteId',
  'version',
  'descargasTotales',
  'usuariosActivosMes',
  'ingresoMensualEstimado',
  'calificacionPromedio',
  'totalResenas',
];

/**
 * Muestra un mensaje de estado en el popup sin usar HTML dinámico (seguro contra XSS).
 */
function mostrarEstado(texto, esError = false) {
  const box = document.getElementById('statusBox');
  box.textContent = texto;
  box.className = `status-box ${esError ? 'err' : 'ok'}`;
  box.hidden = false;
}

/**
 * Combina en vivo resultados de múltiples frames de una misma página activa.
 */
function combinarFrames(base, entrante) {
  if (!base) return entrante;
  if (!entrante) return base;

  const preferirNumero = (nuevoVal, previoVal) => {
    if (nuevoVal !== undefined && nuevoVal !== null) {
      if (nuevoVal > 0 || previoVal === undefined) return nuevoVal;
    }
    return previoVal;
  };

  // Combinar mapas por Store ID capturados desde sub-frames (`_resumenPorId`)
  const resumenPorId = {
    ...(base._resumenPorId || {}),
    ...(entrante._resumenPorId || {}),
  };

  const combinado = {
    ...base,
    ...Object.fromEntries(
      Object.entries(entrante).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ),
    // Preservar siempre el paqueteId y nombre elegidos en el frame principal (URL ?productId=...)
    paqueteId: base.paqueteId || entrante.paqueteId,
    urlTienda: base.urlTienda || entrante.urlTienda,
    nombre: base.nombre || entrante.nombre,
    descargasTotales: preferirNumero(entrante.descargasTotales, base.descargasTotales),
    usuariosActivosMes: preferirNumero(entrante.usuariosActivosMes, base.usuariosActivosMes),
    calificacionPromedio: preferirNumero(entrante.calificacionPromedio, base.calificacionPromedio),
    totalResenas: preferirNumero(entrante.totalResenas, base.totalResenas),
    ingresoMensualEstimado: preferirNumero(entrante.ingresoMensualEstimado, base.ingresoMensualEstimado),
    metricasDetalladas: entrante.metricasDetalladas || base.metricasDetalladas,
  };

  if (Object.keys(resumenPorId).length > 0) {
    combinado._resumenPorId = resumenPorId;
    const pid = (combinado.paqueteId || '').toUpperCase();
    const filaExacta = resumenPorId[pid];
    if (filaExacta) {
      if (filaExacta.adquisicionesDuracion !== undefined) {
        combinado.descargasTotales = filaExacta.adquisicionesDuracion;
        if (combinado.metricasDetalladas?.microsoft?.summary) {
          combinado.metricasDetalladas.microsoft.summary.adquisicionesDuracion =
            filaExacta.adquisicionesDuracion;
        }
      }
      if (filaExacta.nombre && (!combinado.nombre || filaExacta.nombre.length > combinado.nombre.length)) {
        combinado.nombre = filaExacta.nombre;
      }
    }
  }

  return combinado;
}

/**
 * Carga la configuración local de emparejamiento guardada en chrome.storage.local.
 */
async function cargarEmparejamiento() {
  const data = await chrome.storage.local.get(['bridgePort', 'bridgeToken']);
  document.getElementById('bridgePort').value = data.bridgePort || 47821;
  if (data.bridgeToken) {
    document.getElementById('bridgeToken').value = data.bridgeToken;
  }
}

/**
 * Rellena los campos visibles del popup con el objeto extraído de la pestaña actual.
 */
function poblarCampos(payload) {
  ultimoPayloadExtraido = payload || {};
  for (const key of camposEditable) {
    const el = document.getElementById(key);
    if (!el) continue;
    const val = payload?.[key];
    el.value = val !== undefined && val !== null ? String(val) : '';
  }

  const pill = document.getElementById('detectedSource');
  const mapPlat = {
    google_play: 'Google Play detectado',
    microsoft_store: 'Microsoft Store (Summary) detectado',
    web_app: 'Web / SaaS detectada',
    otra: 'Sitio genérico',
  };
  pill.textContent = mapPlat[payload?.plataforma] || 'Listo para completar';
}

/**
 * Construye el payload limpio combinando los KPIs editados con `metricasDetalladas`.
 */
function construirPayloadFinal() {
  const payload = { ...ultimoPayloadExtraido, origen: 'extension' };
  delete payload._resumenPorId;
  delete payload._debugResumen;
  delete payload._frameHost;
  delete payload._frameLen;
  delete payload._framesDiag;

  const leerTexto = (id) => {
    const v = document.getElementById(id).value.trim();
    return v ? v : undefined;
  };
  const leerNumero = (id) => {
    const raw = document.getElementById(id).value;
    if (raw === '' || raw === null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  payload.nombre = leerTexto('nombre');
  payload.plataforma = leerTexto('plataforma');
  payload.paqueteId = leerTexto('paqueteId');
  payload.version = leerTexto('version');
  payload.descargasTotales = leerNumero('descargasTotales');
  payload.usuariosActivosMes = leerNumero('usuariosActivosMes');
  payload.ingresoMensualEstimado = leerNumero('ingresoMensualEstimado');
  payload.calificacionPromedio = leerNumero('calificacionPromedio');
  payload.totalResenas = leerNumero('totalResenas');

  return payload;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ejecuta scraper.js sobre todos los frames de la pestaña y combina los resultados.
 */
async function ejecutarScraperEnTab(tabId) {
  const resultados = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ['scraper.js'],
  });
  let data = null;
  const framesDiag = [];
  for (const r of resultados || []) {
    if (r?.result) {
      framesDiag.push(
        `${r.result._frameHost || 'frame'}(v=${r.result.version || '-'},dl=${r.result.descargasTotales ?? '-'},len=${r.result._frameLen ?? 0})`
      );
      data = combinarFrames(data, r.result);
    }
  }
  if (data) {
    data._framesDiag = framesDiag;
  }
  return data;
}

/**
 * Inyecta scraper.js en la pestaña activa y si Partner Center tiene tablas lazy-loaded
 * debajo del pliegue (versión / descargas totales), hace un barrido breve de scroll para hidratarlas.
 */
async function escanearPestanaActual() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      mostrarEstado('No se encontró una pestaña activa válida.', true);
      return;
    }

    let data = await ejecutarScraperEnTab(tab.id);

    // En Partner Center, "Distribution by app version" y la tabla "Summary" suelen renderizarse al bajar el scroll
    if (
      data &&
      data.metricasDetalladas?.esquema === 'microsoft_store' &&
      (!data.version || data.descargasTotales === undefined)
    ) {
      mostrarEstado('Cargando tablas inferiores de Summary...');

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const candidatos = [
            document.scrollingElement,
            document.querySelector('main'),
            document.querySelector('[role="main"]'),
            ...Array.from(document.querySelectorAll('div')).filter((d) => d.scrollHeight > d.clientHeight + 200),
          ].filter(Boolean);
          window.__wolfTeiOrigScroll = candidatos.map((el) => ({ el, top: el.scrollTop }));
          for (const el of candidatos) {
            el.scrollTop = el.scrollHeight * 0.55;
          }
          window.scrollTo(0, document.body.scrollHeight * 0.55);
        },
      });
      await sleep(750);

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const candidatos = [
            document.scrollingElement,
            document.querySelector('main'),
            document.querySelector('[role="main"]'),
            ...Array.from(document.querySelectorAll('div')).filter((d) => d.scrollHeight > d.clientHeight + 200),
          ].filter(Boolean);
          for (const el of candidatos) {
            el.scrollTop = el.scrollHeight;
            el.dispatchEvent(new Event('scroll', { bubbles: true }));
          }
          const headersTabla = Array.from(document.querySelectorAll('h1, h2, h3, h4, span, div')).filter((el) =>
            /^(?:summary|resumen|acquisitions\s*\(lifetime\)|adquisiciones\s*\(duraci[oó]n\))$/i.test(
              (el.textContent || '').trim()
            )
          );
          const ultimo = headersTabla[headersTabla.length - 1];
          if (ultimo?.scrollIntoView) {
            ultimo.scrollIntoView({ behavior: 'instant', block: 'center' });
          }
          window.scrollTo(0, document.body.scrollHeight);
        },
      });
      await sleep(1400);

      const dataCompleta = await ejecutarScraperEnTab(tab.id);
      if (dataCompleta) {
        data = combinarFrames(data, dataCompleta);
        data._framesDiag = dataCompleta._framesDiag;
      }

      // Restaurar la posición original del scroll sin dejar la vista movida
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          if (Array.isArray(window.__wolfTeiOrigScroll)) {
            for (const item of window.__wolfTeiOrigScroll) {
              try {
                item.el.scrollTop = item.top;
              } catch {}
            }
            delete window.__wolfTeiOrigScroll;
          }
        },
      });
      document.getElementById('statusBox').hidden = true;
    }

    // Mensaje claro y comprensible en español si sigue faltando versión o descargas en Partner Center
    if (
      data &&
      data.metricasDetalladas?.esquema === 'microsoft_store' &&
      (!data.version || data.descargasTotales === undefined)
    ) {
      const faltantes = [];
      if (!data.version) faltantes.push('Versión');
      if (data.descargasTotales === undefined) faltantes.push('Descargas Totales');

      const dbg = data._debugResumen || {};
      const detallePaso =
        `No se pudo leer automáticamente: ${faltantes.join(' y ')}.\n` +
        `• App buscada: ${data.paqueteId || 'sin Store ID'}\n` +
        `• Columnas "add-ons" encontradas en la tabla: ${dbg.addOnsDetectados ?? 0}\n` +
        `• Store IDs leídos en pantalla: ${dbg.idsDetectados?.length ? dbg.idsDetectados.join(', ') : 'ninguno'}\n` +
        `• Números detectados luego de "add-ons": ${dbg.valoresPostAddOn?.length ? dbg.valoresPostAddOn.join(', ') : 'ninguno'}\n` +
        `Podés escribir el dato manualmente arriba o bajar el scroll hasta la tabla "Summary" y tocar ↻.`;

      console.info('[WolfTeI Scraper] Diagnóstico Summary:', { data, dbg });
      mostrarEstado(detallePaso, true);
    }

    if (data) {
      poblarCampos(data);
    } else {
      mostrarEstado(
        'No se pudieron leer datos en esta pestaña (páginas internas de Chrome no están permitidas).',
        true
      );
    }
  } catch {
    mostrarEstado('Abrí la ficha o consola (Summary) de la tienda antes de escanear.', true);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await cargarEmparejamiento();
  await escanearPestanaActual();

  document.getElementById('btnRescan').addEventListener('click', escanearPestanaActual);

  document.getElementById('btnSavePairing').addEventListener('click', async () => {
    const bridgePort = Number(document.getElementById('bridgePort').value) || 47821;
    const bridgeToken = document.getElementById('bridgeToken').value.trim();
    await chrome.storage.local.set({ bridgePort, bridgeToken });
    mostrarEstado('Emparejamiento guardado en Chrome.');
  });

  document.getElementById('btnCopyJson').addEventListener('click', async () => {
    try {
      const payload = construirPayloadFinal();
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      mostrarEstado('JSON copiado. En WolfTeI hacé clic en "Pegar JSON".');
    } catch {
      mostrarEstado('No se pudo copiar al portapapeles.', true);
    }
  });

  document.getElementById('btnSendWolfTeI').addEventListener('click', async () => {
    const port = Number(document.getElementById('bridgePort').value) || 47821;
    const token = document.getElementById('bridgeToken').value.trim();

    if (!token) {
      mostrarEstado(
        'Falta el Token de Seguridad. Copialo desde "Emparejar Extensión" en Apps & Tiendas de WolfTeI.',
        true
      );
      document.querySelector('.pairing-panel').open = true;
      return;
    }

    try {
      const payload = construirPayloadFinal();
      const resp = await fetch(`http://127.0.0.1:${port}/api/import-store`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-WolfTeI-Token': token,
        },
        body: JSON.stringify(payload),
      });

      if (resp.status === 401) {
        mostrarEstado('Token inválido. Copiá el token actualizado desde WolfTeI.', true);
        return;
      }

      if (!resp.ok) {
        mostrarEstado(`WolfTeI respondió con error (${resp.status}).`, true);
        return;
      }

      mostrarEstado('¡Datos enviados directo a WolfTeI Autogestión!');
    } catch {
      mostrarEstado('No se pudo conectar con WolfTeI. Asegurate de tener la app abierta o usá "Copiar JSON".', true);
    }
  });
});
