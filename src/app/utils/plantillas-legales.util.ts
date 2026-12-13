export interface PlantillaLegalResumida {
  id: string;
  codigo: string;
  titulo: string;
  categoria: string;
  version: string;
  vigente: boolean;
  contenidoMarkdown: string;
}

type ProveedorPlantillasFn = () => readonly PlantillaLegalResumida[];

let proveedorActivo: ProveedorPlantillasFn | null = null;

/** Registra el proveedor reactivo de plantillas vigentes administrado por `LegalesService`. */
export function registrarProveedorPlantillasLegales(fn: ProveedorPlantillasFn): void {
  proveedorActivo = fn;
}

/** Obtiene la plantilla vigente registrada por Legales según su código o ID. */
export function obtenerPlantillaLegalVigente(codigo: string): PlantillaLegalResumida | undefined {
  if (!proveedorActivo) return undefined;
  const norm = codigo.trim().toUpperCase();
  return proveedorActivo().find(
    (p) => p.vigente && p.codigo.trim().toUpperCase() === norm
  );
}

/** Reemplaza variables dinámicas (`{{CLAVE}}`) sobre el texto legal en una sola pasada. */
export function interpolarVariablesLegales(
  texto: string,
  variables: Record<string, string | number | undefined | null>
): string {
  return texto.replace(/\{\{([^{}]+)\}\}/g, (coincidencia, clave: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, clave)) return coincidencia;
    const valor = variables[clave];
    return valor !== undefined && valor !== null ? String(valor) : '';
  });
}

/** Parsea bloques separados por doble salto de línea en pares título + contenido de cláusula. */
export function parsearBloquesClausulas(
  contenido: string
): Array<{ titulo: string; cuerpo: string }> {
  const bloques = contenido
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return bloques.map((bloque, idx) => {
    const lineas = bloque.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lineas.length >= 2) {
      return { titulo: lineas[0], cuerpo: lineas.slice(1).join('\n') };
    }
    return { titulo: `CLÁUSULA ${idx + 1}`, cuerpo: lineas[0] || '' };
  });
}
