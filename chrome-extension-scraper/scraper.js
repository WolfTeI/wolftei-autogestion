/**
 * Script inyectado en la pestaña activa para extraer metadatos públicos y los KPIs clave
 * de Google Play Store/Console y Microsoft Partner Center (enfocado en la vista Summary) / Microsoft Store.
 * Soporta Microsoft Partner Center tanto en español como en inglés, tablas Fluent UI y Shadow DOM.
 * No realiza llamadas externas ni modifica el DOM de la página visitada.
 */
(() => {
  const urlActual = window.location.href;
  const host = window.location.hostname.toLowerCase();

  /**
   * Busca elementos en el DOM atravesando también Shadow DOM abiertos (`shadowRoot`).
   */
  const querySelectorAllDeep = (selector, root = document) => {
    const encontrados = [];
    const visitar = (nodo) => {
      if (!nodo || !nodo.querySelectorAll) return;
      try {
        encontrados.push(...Array.from(nodo.querySelectorAll(selector)));
      } catch {}
      const hijos = nodo.querySelectorAll('*');
      for (const el of hijos) {
        if (el.shadowRoot) {
          visitar(el.shadowRoot);
        }
      }
    };
    visitar(root);
    return encontrados;
  };

  /**
   * Recolecta texto visible incluyendo contenido dentro de Shadow DOM abiertos (omitiendo `<style>`/`<script>`).
   */
  const obtenerTextoConShadow = (nodo) => {
    if (!nodo) return '';
    let acumulado = '';
    if (nodo instanceof ShadowRoot) {
      for (const child of nodo.children) {
        const tag = child.tagName;
        if (tag === 'STYLE' || tag === 'SCRIPT') continue;
        acumulado += '\n' + (child.innerText || child.textContent || '');
      }
    } else {
      acumulado = nodo.innerText || nodo.textContent || '';
    }
    const hijos = nodo.querySelectorAll ? nodo.querySelectorAll('*') : [];
    for (const el of hijos) {
      if (el.shadowRoot) {
        acumulado += '\n' + obtenerTextoConShadow(el.shadowRoot);
      }
    }
    return acumulado;
  };

  const rootEl = document.querySelector('main, [role="main"]') || document.body;
  const textoPagina = obtenerTextoConShadow(rootEl);
  const textoCompleto = obtenerTextoConShadow(document.body);

  const resultado = {
    nombre: undefined,
    plataforma: undefined,
    paqueteId: undefined,
    urlTienda: undefined,
    iconoUrl: undefined,
    version: undefined,
    modeloMonetizacion: undefined,
    precio: undefined,
    currency: undefined,
    descargasTotales: undefined,
    usuariosActivosMes: undefined,
    calificacionPromedio: undefined,
    totalResenas: undefined,
    ingresoMensualEstimado: undefined,
    monedaIngreso: undefined,
    estado: undefined,
    fechaLanzamiento: undefined,
    origen: 'extension',
    metricasDetalladas: undefined,
  };

  /**
   * Normaliza espacios de una cadena visible.
   */
  const limpiarTexto = (raw, maxLen = 240) => {
    if (!raw || typeof raw !== 'string') return '';
    return raw.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
  };

  /**
   * Compara dos versiones numéricas tipo semver (`4.3.0.0` > `4.2.2.0`) y devuelve la mayor.
   */
  const elegirVersionMasAlta = (candidatas) => {
    const validas = Array.from(
      new Set(
        (candidatas || [])
          .map((v) => String(v || '').trim())
          .filter((v) => /^\d+\.\d+(?:\.\d+){1,2}$/.test(v))
      )
    );
    if (validas.length === 0) return undefined;

    validas.sort((a, b) => {
      const pa = a.split('.').map(Number);
      const pb = b.split('.').map(Number);
      const len = Math.max(pa.length, pb.length);
      for (let i = 0; i < len; i++) {
        const na = pa[i] || 0;
        const nb = pb[i] || 0;
        if (na !== nb) return nb - na;
      }
      return 0;
    });
    return validas[0];
  };

  /**
   * Convierte cadenas numéricas abreviadas o formateadas (ej. "1,250", "12.5K", "1M+") a entero.
   */
  const parsearNumeroAbreviado = (raw) => {
    if (!raw || typeof raw !== 'string') return undefined;
    const limpio = raw.replace(/\u00A0/g, ' ').replace(/\+/g, '').trim().toUpperCase();
    const match = limpio.match(/^([0-9]+(?:[.,][0-9]+)?)\s*([KMB])?$/);
    if (!match) {
      const soloDigitos = limpio.replace(/[^\d]/g, '');
      const n = Number(soloDigitos);
      return Number.isFinite(n) && soloDigitos.length > 0 ? n : undefined;
    }

    let numStr = match[1];
    const sufijo = match[2];

    if (sufijo) {
      numStr = numStr.replace(',', '.');
      const base = parseFloat(numStr);
      if (!Number.isFinite(base)) return undefined;
      const factor = sufijo === 'B' ? 1e9 : sufijo === 'M' ? 1e6 : 1e3;
      return Math.round(base * factor);
    }

    const normalizado = numStr.replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    const val = parseFloat(normalizado);
    return Number.isFinite(val) ? Math.round(val) : undefined;
  };

  /**
   * Convierte un valor decimal con posibles unidades (%, min, hours, ★, moneda) a número flotante.
   */
  const parsearDecimalConUnidad = (raw) => {
    if (!raw || typeof raw !== 'string') return undefined;
    const limpio = raw.replace(/\u00A0/g, ' ').trim();
    const match = limpio.match(
      /^(?:[$€£]\s*|USD\s*|ARS\s*)?([0-9]+(?:[.,][0-9]+)?)\s*(?:%|min|hours?|horas?|d[ií]as?|★|\*|USD|ARS)?$/i
    );
    if (!match) return undefined;
    const val = parseFloat(match[1].replace(',', '.'));
    return Number.isFinite(val) ? Math.round(val * 100) / 100 : undefined;
  };

  /**
   * Divide texto en tokens limpios separando por saltos de línea y tabulaciones de tabla.
   */
  const obtenerTokens = (texto = textoPagina) =>
    texto
      .split(/[\r\n\t]+/)
      .map((l) => l.replace(/\u00A0/g, ' ').trim())
      .filter(Boolean);

  /**
   * Busca un valor numérico cercano a una etiqueta de tarjeta KPI en el texto visible,
   * ignorando encabezados de tabla con `(30 days)` / `(30 días)` o líneas temporales.
   */
  const buscarMetricaPorEtiqueta = (etiquetas, permitirDecimal = false) => {
    const lineas = obtenerTokens(textoPagina);

    const esLineaIgnorable = (linea) =>
      /^(?:últimos?\s+\d+\s+d[ií]as|en\s+los\s+últimos\s+\d+\s+d[ií]as|last\s+\d+\s+days|ver tendencia|see trend|view trend|ver gráfico|view chart|recibir|receive|opt-in|todo el tiempo|lifetime|total)$/i.test(
        linea
      );

    const patronValorKpi =
      /^(?:[$€£]\s*|USD\s*|ARS\s*)?(\d[\d.,]*(?:\s*[KMBkmb])?)\s*(?:[+★*%]+|min|hours?|horas?|USD|ARS)?$/i;

    for (let i = 0; i < lineas.length; i++) {
      const lower = lineas[i].toLowerCase();
      if (/\(30\s*(?:d[ií]as|days)\)/i.test(lower)) continue;

      const coincide = etiquetas.some(
        (et) => lower === et || lower.startsWith(`${et} (`) || lower.startsWith(`${et}:`)
      );
      if (!coincide) continue;

      for (let offset = 1; offset <= 5 && i + offset < lineas.length; offset++) {
        const candidato = lineas[i + offset];
        if (esLineaIgnorable(candidato)) continue;
        if (/^no se encontraron|no data available$/i.test(candidato)) return undefined;

        const matchKpi = candidato.match(patronValorKpi);
        if (!matchKpi) {
          if (permitirDecimal) {
            const dec = parsearDecimalConUnidad(candidato);
            if (dec !== undefined) return dec;
          }
          continue;
        }

        if (permitirDecimal) {
          const dec = parsearDecimalConUnidad(candidato);
          if (dec !== undefined) return dec;
        } else {
          const valor = parsearNumeroAbreviado(matchKpi[1]);
          if (valor !== undefined) return valor;
        }
      }
    }
    return undefined;
  };

  /**
   * Extrae todas las tablas HTML, Fluent UI (.ms-DetailsList) y grillas ARIA visibles.
   */
  const extraerTablasVisibles = () => {
    const scope = rootEl || document.body;
    const candidatos = querySelectorAllDeep(
      'table, [role="grid"], [role="table"], .ms-DetailsList',
      scope
    );
    const tablas = [];
    const vistos = new Set();
    let headersPendientes = [];

    for (const tablaEl of candidatos) {
      if (vistos.has(tablaEl)) continue;
      vistos.add(tablaEl);

      const thDirectos = Array.from(
        tablaEl.querySelectorAll('thead th, [role="columnheader"], .ms-DetailsHeader-cell')
      )
        .map((c) => limpiarTexto(c.textContent || '', 60))
        .filter(Boolean);

      const filasRaw = Array.from(
        tablaEl.querySelectorAll('tbody tr, tr, [role="row"], .ms-DetailsRow')
      );

      let headers = thDirectos.length > 0 ? thDirectos : [];
      const rows = [];

      for (const rowEl of filasRaw) {
        const ths = Array.from(rowEl.querySelectorAll('th, [role="columnheader"]'));
        if (ths.length > 0) {
          if (headers.length === 0) {
            headers = ths.map((c) => limpiarTexto(c.textContent || '', 60)).filter(Boolean);
          }
          continue;
        }

        const celdas = Array.from(
          rowEl.querySelectorAll('td, [role="gridcell"], [role="cell"], .ms-DetailsRow-cell')
        );
        if (celdas.length === 0) continue;

        const valores = celdas.map((c) => limpiarTexto(c.textContent || '', 120));
        if (valores.every((v) => !v)) continue;

        const hUsar = headers.length > 0 ? headers : headersPendientes;
        if (hUsar.length > 0) {
          const obj = {};
          valores.forEach((val, idx) => {
            const key = hUsar[idx] || `col_${idx + 1}`;
            obj[key] = val;
          });
          rows.push(obj);
        } else {
          rows.push(valores);
        }
      }

      if (rows.length === 0 && headers.length > 0) {
        headersPendientes = headers;
        continue;
      }

      const headersFinal = headers.length > 0 ? headers : headersPendientes;
      headersPendientes = [];

      if (rows.length > 0) {
        tablas.push({
          headers: headersFinal.slice(0, 12),
          rows: rows.slice(0, 60),
        });
      }
    }

    return tablas;
  };

  /**
   * Extrae los datos de la tabla inferior `Summary`/`Resumen` (que Partner Center renderiza
   * por columnas CSS paralelas: columna Name, columna Type, columna Included, columna Acquisitions...).
   * Al leer los enlaces `<a>` individualmente evita que `innerText` pegue "71" + "265" en "712651010".
   */
  const extraerFilaResumenPorId = (paqueteIdBuscado) => {
    if (!paqueteIdBuscado) return null;
    const idUpper = paqueteIdBuscado.toUpperCase();
    const resumenPorId = {};

    // 1. Buscar enlaces/botones de "add-ons" / "complementos" (Fluent <Link> sin href se renderiza como <button>)
    const todosInteractivos = querySelectorAllDeep('a, button, [role="link"]', document).filter(
      (el) => !el.querySelector('a, button, [role="link"]')
    );
    const addOnIndices = [];
    for (let idx = 0; idx < todosInteractivos.length; idx++) {
      const t = limpiarTexto(todosInteractivos[idx].textContent || '', 40);
      if (/^\d+\s*(?:add-ons?|complementos?)$/i.test(t)) {
        addOnIndices.push(idx);
      }
    }

    if (addOnIndices.length > 0) {
      const primerAddOn = todosInteractivos[addOnIndices[0]];
      const nFilas = addOnIndices.length;

      // Subir hasta el contenedor común que contiene los N enlaces add-ons y al menos N Store IDs distintos
      let tablaRoot = primerAddOn.parentElement;
      for (let lvl = 0; lvl < 12 && tablaRoot; lvl++) {
        const txt = tablaRoot.textContent || '';
        const idsContenidos = Array.from(new Set(txt.toUpperCase().match(/\b9[A-Z0-9]{11}\b/g) || []));
        if (idsContenidos.length >= nFilas) {
          const interactivosEnRoot = querySelectorAllDeep('a, button, [role="link"]', tablaRoot);
          const cntAddOnsEnRoot = interactivosEnRoot.filter((a) =>
            /^\d+\s*(?:add-ons?|complementos?)$/i.test(limpiarTexto(a.textContent || '', 40))
          ).length;
          if (cntAddOnsEnRoot >= nFilas) {
            break;
          }
        }
        tablaRoot = tablaRoot.parentElement;
      }

      // Recolectar los nodos de IDs en orden visual (Y ascendente) dentro de la tabla
      const idNodos = [];
      const vistosIds = new Set();
      const posiblesIdEls = querySelectorAllDeep('span, div, a, button, p, td', tablaRoot || document);
      for (const el of posiblesIdEls) {
        if (el.children.length > 2) continue;
        const txt = (el.textContent || '').trim().toUpperCase();
        const idsEnEl = Array.from(new Set(txt.match(/\b9[A-Z0-9]{11}\b/g) || []));
        if (idsEnEl.length === 1 && !vistosIds.has(idsEnEl[0])) {
          vistosIds.add(idsEnEl[0]);
          idNodos.push({ id: idsEnEl[0], top: el.getBoundingClientRect().top, el });
        }
      }
      idNodos.sort((a, b) => a.top - b.top);

      // Inmediatamente después del último add-on vienen los N enlaces/botones de Acquisitions (Lifetime)
      const ultimoAddOnIdx = addOnIndices[addOnIndices.length - 1];
      const acqLinks = [];
      for (let k = ultimoAddOnIdx + 1; k < Math.min(todosInteractivos.length, ultimoAddOnIdx + 1 + nFilas); k++) {
        const lk = todosInteractivos[k];
        const raw = limpiarTexto(lk.textContent || '', 30);
        const val = parsearNumeroAbreviado(raw);
        if (val !== undefined) {
          acqLinks.push({ val, top: lk.getBoundingClientRect().top });
        }
      }

      idNodos.forEach((item, rowIdx) => {
        let elegido = acqLinks[rowIdx]?.val;
        if (acqLinks.length === nFilas && item.top > 0) {
          let mejor = acqLinks[0];
          let minDiff = Math.abs(acqLinks[0].top - item.top);
          for (const candidate of acqLinks) {
            const diff = Math.abs(candidate.top - item.top);
            if (diff < minDiff) {
              minDiff = diff;
              mejor = candidate;
            }
          }
          if (minDiff < 45) {
            elegido = mejor.val;
          }
        }
        if (elegido !== undefined) {
          resumenPorId[item.id] = { adquisicionesDuracion: elegido };
        }
      });

      if (resumenPorId[idUpper]) {
        return { ...resumenPorId[idUpper], resumenPorId };
      }
    }

    // 2. Método universal por nodos de Texto puros (Node.TEXT_NODE + Shadow DOM):
    // separa cada número ("71", "265") aunque el DOM no tenga espacios ni `<a>`
    const textosPuros = [];
    const caminarTextos = (raiz) => {
      if (!raiz) return;
      for (const hijo of raiz.childNodes || []) {
        if (hijo.nodeType === 3) {
          const val = (hijo.nodeValue || '').replace(/\u00A0/g, ' ').trim();
          if (val) textosPuros.push({ txt: val, el: hijo.parentElement });
        } else if (hijo.nodeType === 1) {
          const tag = hijo.tagName;
          if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'NOSCRIPT') continue;
          if (hijo.shadowRoot) caminarTextos(hijo.shadowRoot);
          caminarTextos(hijo);
        }
      }
    };
    caminarTextos(document.body);

    const mapaUltimoId = new Map();
    const indicesAddOnTxt = [];
    for (let i = 0; i < textosPuros.length; i++) {
      const tk = textosPuros[i].txt;
      const mId = tk.toUpperCase().match(/\b(9[A-Z0-9]{11})\b/);
      if (mId && textosPuros[i].el) {
        const rect = textosPuros[i].el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          mapaUltimoId.set(mId[1], { id: mId[1], top: rect.top, idx: i });
        }
      }
      if (/^(?:\d+\s*)?(?:add-ons?|complementos?)$/i.test(tk)) {
        indicesAddOnTxt.push(i);
      }
    }

    let debugResumen = {
      addOnsDetectados: indicesAddOnTxt.length,
      idsDetectados: Array.from(mapaUltimoId.keys()),
      valoresPostAddOn: [],
    };

    if (indicesAddOnTxt.length > 0) {
      const idxUltimoAddOn = indicesAddOnTxt[indicesAddOnTxt.length - 1];
      const nFilas = indicesAddOnTxt.length;
      const idsAntesDeAddOn = Array.from(mapaUltimoId.values())
        .filter((x) => x.idx < idxUltimoAddOn)
        .sort((a, b) => a.idx - b.idx)
        .slice(-nFilas);
      idsAntesDeAddOn.sort((a, b) => a.top - b.top);

      const numsPostAddOn = [];
      for (let k = idxUltimoAddOn + 1; k < textosPuros.length && numsPostAddOn.length < nFilas; k++) {
        const valStr = textosPuros[k].txt;
        if (/^\d[\d.,]*$/.test(valStr)) {
          const n = parsearNumeroAbreviado(valStr);
          if (n !== undefined) {
            numsPostAddOn.push({
              val: n,
              top: textosPuros[k].el ? textosPuros[k].el.getBoundingClientRect().top : 0,
            });
          }
        }
      }
      debugResumen.valoresPostAddOn = numsPostAddOn.map((x) => x.val);

      idsAntesDeAddOn.forEach((item, rowIdx) => {
        const elegido = numsPostAddOn[rowIdx]?.val;
        if (elegido !== undefined) {
          resumenPorId[item.id] = { adquisicionesDuracion: elegido };
        }
      });
    }

    if (resumenPorId[idUpper]) {
      return { ...resumenPorId[idUpper], resumenPorId, debugResumen };
    }
    if (Object.keys(resumenPorId).length > 0) {
      return { resumenPorId, debugResumen };
    }
    return { debugResumen };
  };

  const getMeta = (prop) => {
    const el =
      document.querySelector(`meta[property="${prop}"]`) ||
      document.querySelector(`meta[name="${prop}"]`);
    return el ? el.getAttribute('content') || undefined : undefined;
  };

  // =========================================================================
  // 1. GOOGLE PLAY CONSOLE
  // =========================================================================
  if (host === 'play.google.com' && urlActual.includes('/console')) {
    resultado.plataforma = 'google_play';
    resultado.estado = 'publicada';

    const storeLink = document.querySelector('a[href*="play.google.com/store/apps/details"]');
    if (storeLink) {
      resultado.urlTienda = storeLink.getAttribute('href') || undefined;
    }

    const pkgMatch = textoCompleto.match(/\b([a-z][a-z0-9_]*(?:\.[a-z0-9_]+){1,5})\b/);
    if (pkgMatch && !pkgMatch[1].startsWith('play.google')) {
      resultado.paqueteId = pkgMatch[1];
    }

    const h1 = document.querySelector('h1, [role="heading"][aria-level="1"]');
    if (h1 && h1.textContent) {
      resultado.nombre = limpiarTexto(h1.textContent, 160);
    } else if (document.title) {
      resultado.nombre = limpiarTexto(document.title.split(' - Google Play')[0], 160);
    }

    resultado.descargasTotales = buscarMetricaPorEtiqueta([
      'descargas',
      'instalaciones',
      'adquisiciones',
      'user acquisitions',
      'total installs',
      'downloads',
    ]);
    resultado.usuariosActivosMes = buscarMetricaPorEtiqueta([
      'usuarios activos mensuales',
      'usuarios activos',
      'monthly active users',
      'active users',
      'mau',
    ]);
    resultado.ingresoMensualEstimado = buscarMetricaPorEtiqueta(
      ['ingresos totales', 'ingresos estimados', 'ingresos', 'revenue', 'gross revenue'],
      true
    );

    const ratingMatch = textoPagina.match(/(?:calificación|valoración|average rating|rating)[^\d]{0,30}([1-5][.,]\d)/i);
    if (ratingMatch) {
      resultado.calificacionPromedio = parseFloat(ratingMatch[1].replace(',', '.'));
    }
    resultado.totalResenas = buscarMetricaPorEtiqueta(['reseñas', 'valoraciones', 'ratings', 'reviews']);

    const versionesPlay = textoPagina.match(/\b\d+\.\d+(?:\.\d+){1,2}\b/g);
    resultado.version = elegirVersionMasAlta(versionesPlay);

    resultado.metricasDetalladas = {
      esquema: 'google_play',
      ultimaSincronizacion: new Date().toISOString(),
      seccionesCapturadas: ['overview'],
      google: {
        overview: {
          urlSeccion: urlActual,
          tituloSeccion: 'Google Play Console',
          descargas: resultado.descargasTotales,
          usuariosActivos: resultado.usuariosActivosMes,
          ingresosEstimados: resultado.ingresoMensualEstimado,
          calificacionPromedio: resultado.calificacionPromedio,
          totalResenas: resultado.totalResenas,
          tablas: extraerTablasVisibles().slice(0, 5),
        },
      },
    };

    return resultado;
  }

  // =========================================================================
  // 2. GOOGLE PLAY STORE (ficha pública en navegador)
  // =========================================================================
  if (host === 'play.google.com' && urlActual.includes('/store/apps/details')) {
    resultado.plataforma = 'google_play';
    resultado.urlTienda = urlActual;
    resultado.estado = 'publicada';

    try {
      const u = new URL(urlActual);
      resultado.paqueteId = u.searchParams.get('id') || undefined;
    } catch {}

    const ldScript = document.querySelector('script[type="application/ld+json"]');
    if (ldScript && ldScript.textContent) {
      try {
        const ld = JSON.parse(ldScript.textContent);
        if (ld.name) resultado.nombre = String(ld.name).trim();
        if (ld.image) resultado.iconoUrl = String(ld.image).trim();
        if (ld.aggregateRating) {
          const r = parseFloat(ld.aggregateRating.ratingValue);
          if (Number.isFinite(r)) resultado.calificacionPromedio = Math.round(r * 10) / 10;
          const c = parseInt(ld.aggregateRating.ratingCount, 10);
          if (Number.isFinite(c)) resultado.totalResenas = c;
        }
        if (Array.isArray(ld.offers) && ld.offers[0]) {
          const p = parseFloat(ld.offers[0].price);
          resultado.precio = Number.isFinite(p) ? p : 0;
          resultado.modeloMonetizacion = resultado.precio > 0 ? 'pago' : 'gratis';
          if (ld.offers[0].priceCurrency === 'ARS' || ld.offers[0].priceCurrency === 'USD') {
            resultado.currency = ld.offers[0].priceCurrency;
          }
        }
      } catch {}
    }

    if (!resultado.nombre) {
      const ogTitle = getMeta('og:title');
      if (ogTitle) {
        resultado.nombre = ogTitle.replace(/\s*-\s*Apps (?:en|on) Google Play/i, '').trim();
      }
    }
    if (!resultado.iconoUrl) {
      resultado.iconoUrl = getMeta('og:image');
    }

    const dlBadge = textoPagina.match(/(\d[\d.,\s]*[KMBkmb]?\+?)\s*(?:\r?\n|\s)*(?:Descargas|Downloads)/i);
    if (dlBadge) {
      resultado.descargasTotales = parsearNumeroAbreviado(dlBadge[1]);
    }

    return resultado;
  }

  // =========================================================================
  // 3. MICROSOFT PARTNER CENTER — Enfoque directo en SUMMARY (ES / EN)
  // =========================================================================
  const esSubframePartnerAnalytics =
    window.self !== window.top &&
    (/app version|distribuci[oó]n por versi[oó]n|acquisitions\s*\(lifetime\)|adquisiciones\s*\(duraci[oó]n\)|mad\s*\((?:opt-in|recibir|receive)\)/i.test(
      textoCompleto
    ) ||
      /\b9[A-Z0-9]{11}\b/i.test(textoCompleto));

  if (host.includes('partner.microsoft.com') || esSubframePartnerAnalytics) {
    resultado.plataforma = 'microsoft_store';
    resultado.estado = 'publicada';

    try {
      const u = new URL(urlActual);
      const pid = u.searchParams.get('productId');
      if (pid && /^9[A-Z0-9]{11}$/i.test(pid)) {
        resultado.paqueteId = pid.toUpperCase();
        resultado.urlTienda = `https://apps.microsoft.com/detail/${resultado.paqueteId}`;
      }
    } catch {}

    if (!resultado.paqueteId) {
      const idMatch = urlActual.match(/\b(9[A-Z0-9]{11})\b/i) || textoPagina.match(/\b(9[A-Z0-9]{11})\b/i);
      if (idMatch) {
        resultado.paqueteId = idMatch[1].toUpperCase();
        resultado.urlTienda = `https://apps.microsoft.com/detail/${resultado.paqueteId}`;
      }
    }

    // Extraer nombre desde el combobox superior de la app
    const selectorsNombre = [
      'input[role="combobox"]',
      'button[role="combobox"]',
      '[role="combobox"] span',
      '[role="combobox"]',
      '.ms-ComboBox-Input',
      '.ms-Dropdown-title',
      'button[aria-haspopup="listbox"]',
      '[aria-haspopup="listbox"]',
      '[class*="ComboBox" i]',
      '[class*="Dropdown" i]',
    ];
    for (const sel of selectorsNombre) {
      const els = querySelectorAllDeep(sel, document);
      for (const el of els) {
        const cand = [
          el.value,
          el.getAttribute?.('placeholder'),
          el.getAttribute?.('title'),
          el.textContent,
          el.getAttribute?.('aria-label'),
        ];
        for (const rawVal of cand) {
          const val = limpiarTexto(rawVal || '', 160);
          if (
            val &&
            val.length >= 2 &&
            !/escriba para buscar|seleccionar|select|search|versión|version|días|days|último mes|last month|todos los errores|all errors|dispositivos|devices|mostrar todos|show all|ver:|metrica|métrica|descargar|download|compartir|share/i.test(
              val
            )
          ) {
            resultado.nombre = val;
            break;
          }
        }
        if (resultado.nombre) break;
      }
      if (resultado.nombre) break;
    }

    const mad = buscarMetricaPorEtiqueta([
      'mad (recibir)',
      'mad (opt-in)',
      'mad (receive)',
      'mad',
      'monthly active devices',
    ]);
    const sesiones = buscarMetricaPorEtiqueta([
      'sesiones (recibir)',
      'sessions (opt-in)',
      'sessions (receive)',
      'sesiones',
      'sessions',
    ]);
    const duracionMediaMin = buscarMetricaPorEtiqueta(
      ['duración media de la interacción', 'average engagement duration', 'average engagement'],
      true
    );
    const tasaBloqueosPct = buscarMetricaPorEtiqueta(
      ['tasa de bloqueos (recibir)', 'crash rate (opt-in)', 'crash rate (receive)', 'tasa de bloqueos', 'crash rate'],
      true
    );
    const tasaBloqueoPct = buscarMetricaPorEtiqueta(
      ['tasa de bloqueo (recibir)', 'hang rate (opt-in)', 'hang rate (receive)', 'tasa de bloqueo', 'hang rate'],
      true
    );
    const puntuacion = buscarMetricaPorEtiqueta(
      ['puntuación de clasificación', 'rating score', 'average rating', 'rating'],
      true
    );
    const valoraciones = buscarMetricaPorEtiqueta(['valoraciones totales', 'total ratings', 'total reviews']);

    const tablas = extraerTablasVisibles();
    let distribucionVersiones = [];
    const versionesEncontradas = [];

    for (const t of tablas) {
      const headsJoin = t.headers.join('|').toLowerCase();
      if (headsJoin.includes('versión') || headsJoin.includes('version')) {
        distribucionVersiones = t.rows.slice(0, 20);
        for (const row of t.rows) {
          const vals = Array.isArray(row) ? row : Object.values(row);
          if (typeof vals[0] === 'string' && /^\d+\.\d+(?:\.\d+){1,2}$/.test(vals[0].trim())) {
            versionesEncontradas.push(vals[0].trim());
          }
        }
      }
    }

    // Fallback de tabla de versiones sobre texto visible completo (ES/EN, incluyendo fuera de <main>)
    const tokensGlobalesTxt = obtenerTokens(textoCompleto);
    const idxDist = tokensGlobalesTxt.findIndex((l) =>
      /distribuci[oó]n por versi[oó]n|app version distribution|app version/i.test(l)
    );
    if (idxDist !== -1) {
      const filasTextoVer = [];
      for (let i = idxDist + 1; i < Math.min(tokensGlobalesTxt.length, idxDist + 80); i++) {
        if (/^(?:resumen|summary)$/i.test(tokensGlobalesTxt[i])) break;
        if (/^\d+\.\d+(?:\.\d+){1,2}$/.test(tokensGlobalesTxt[i])) {
          const ver = tokensGlobalesTxt[i];
          versionesEncontradas.push(ver);
          filasTextoVer.push({
            Versión: ver,
            MAD: tokensGlobalesTxt[i + 1] || '-',
            'Duración Media': tokensGlobalesTxt[i + 2] || '-',
            'Crash Rate': tokensGlobalesTxt[i + 3] || '-',
            'Hang Rate': tokensGlobalesTxt[i + 4] || '-',
          });
        }
      }
      if (distribucionVersiones.length === 0 && filasTextoVer.length > 0) {
        distribucionVersiones = filasTextoVer;
      }
    }

    // También recolectar cualquier otra versión en celdas DOM o tokens sueltos y elegir LA MÁS ALTA
    const verCells = querySelectorAllDeep(
      'table tbody td, td, [role="gridcell"], [role="cell"], .ms-DetailsRow-cell, span, div',
      document
    );
    for (const cell of verCells) {
      if (cell.children.length > 0) continue;
      const txt = (cell.textContent || '').trim();
      if (/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(txt)) {
        versionesEncontradas.push(txt);
      }
    }
    for (const tk of tokensGlobalesTxt) {
      if (/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(tk)) {
        versionesEncontradas.push(tk);
      }
    }
    resultado.version = elegirVersionMasAlta(versionesEncontradas);

    // Extraer Nombre completo y Adquisiciones (Duración / Lifetime) directo de la fila de la tabla Summary/Resumen
    const filaResumen = extraerFilaResumenPorId(resultado.paqueteId);
    let adquisicionesDuracion = filaResumen?.adquisicionesDuracion;
    if (filaResumen?.resumenPorId) {
      resultado._resumenPorId = filaResumen.resumenPorId;
    }
    if (filaResumen?.debugResumen) {
      resultado._debugResumen = filaResumen.debugResumen;
    }
    if (filaResumen?.nombre && (!resultado.nombre || filaResumen.nombre.length > resultado.nombre.length)) {
      resultado.nombre = filaResumen.nombre;
    }

    // Método 3 (inmune a estructura DOM): buscar bloques de texto con Store ID + add-ons/complementos (empezando desde la última aparición de la tabla)
    if (adquisicionesDuracion === undefined && resultado.paqueteId) {
      const idxShowAll = tokensGlobalesTxt.findIndex((tk) =>
        /show all products|mostrar todos los productos|acquisitions\s*\(lifetime\)|adquisiciones\s*\(duraci[oó]n\)/i.test(
          tk
        )
      );
      const startTok = idxShowAll !== -1 ? idxShowAll : 0;
      for (let i = startTok; i < tokensGlobalesTxt.length; i++) {
        if (!tokensGlobalesTxt[i].toUpperCase().includes(resultado.paqueteId)) continue;
        let vioAddOns = false;
        for (let j = i + 1; j < Math.min(tokensGlobalesTxt.length, i + 12); j++) {
          const tk = tokensGlobalesTxt[j];
          if (/add-ons?|complementos?/i.test(tk)) {
            vioAddOns = true;
            continue;
          }
          if (vioAddOns && /^\d[\d.,]*$/.test(tk)) {
            const n = parsearNumeroAbreviado(tk);
            if (n !== undefined) {
              adquisicionesDuracion = n;
              break;
            }
          }
        }
        if (adquisicionesDuracion !== undefined) break;
      }
    }

    resultado.usuariosActivosMes = mad;
    resultado.calificacionPromedio = puntuacion;
    resultado.totalResenas = valoraciones;
    if (adquisicionesDuracion !== undefined) {
      resultado.descargasTotales = adquisicionesDuracion;
    }

    resultado.metricasDetalladas = {
      esquema: 'microsoft_store',
      ultimaSincronizacion: new Date().toISOString(),
      seccionesCapturadas: ['summary'],
      microsoft: {
        summary: {
          mad,
          sesiones,
          duracionMediaMin,
          tasaBloqueosPct,
          tasaBloqueoPct,
          puntuacionClasificacion: puntuacion,
          valoracionesTotales: valoraciones,
          adquisicionesDuracion,
          distribucionVersiones,
        },
      },
    };
    resultado._frameHost = host;
    resultado._frameLen = textoCompleto.length;

    return resultado;
  }

  // =========================================================================
  // 4. MICROSOFT STORE (ficha pública en navegador)
  // =========================================================================
  if (host === 'apps.microsoft.com' || host === 'www.microsoft.com') {
    resultado.plataforma = 'microsoft_store';
    resultado.urlTienda = urlActual;
    resultado.estado = 'publicada';

    const idMatch = urlActual.match(/\b(9[A-Z0-9]{11})\b/i);
    if (idMatch) {
      resultado.paqueteId = idMatch[1].toUpperCase();
    }

    const ogTitle = getMeta('og:title') || document.title;
    if (ogTitle) {
      let limpio = ogTitle;
      for (const marker of [
        ' | Microsoft Store',
        ' - Microsoft Store',
        ' - Free download',
        ': Free download',
        ' - Descarga',
        ': descarga',
      ]) {
        const idx = limpio.toLowerCase().indexOf(marker.toLowerCase());
        if (idx !== -1) {
          limpio = limpio.slice(0, idx);
        }
      }
      resultado.nombre = limpio.trim().slice(0, 160);
    }
    resultado.iconoUrl = getMeta('og:image');

    const htmlRaw = document.documentElement ? document.documentElement.innerHTML : '';
    const rMatch = htmlRaw.match(/"averageRating"\s*:\s*([0-9.]+)/);
    if (rMatch) resultado.calificacionPromedio = Math.round(parseFloat(rMatch[1]) * 10) / 10;

    const cMatch = htmlRaw.match(/"ratingCount"\s*:\s*(\d+)/);
    if (cMatch) resultado.totalResenas = parseInt(cMatch[1], 10);

    const dMatch = htmlRaw.match(/"releaseDateUtc"\s*:\s*"(\d{4}-\d{2}-\d{2})/);
    if (dMatch) resultado.fechaLanzamiento = dMatch[1];

    const pMatch = htmlRaw.match(/"price"\s*:\s*([0-9.]+)/);
    if (pMatch) {
      resultado.precio = parseFloat(pMatch[1]);
      resultado.modeloMonetizacion = resultado.precio > 0 ? 'pago' : 'gratis';
    }

    return resultado;
  }

  // =========================================================================
  // 5. Fallback genérico (solo frame principal)
  // =========================================================================
  if (window.self !== window.top) {
    return null;
  }
  resultado.plataforma = 'web_app';
  resultado.urlTienda = urlActual;
  resultado.nombre = getMeta('og:title') || document.title || undefined;
  resultado.iconoUrl = getMeta('og:image');
  return resultado;
})();
