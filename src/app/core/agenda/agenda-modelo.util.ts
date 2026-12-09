import { AreaCodigo, DepartamentoCodigo, UsuarioSistema } from '../rbac/organizacion.model';
import {
  esRolTransversal,
  puedeVerArea,
  puedeVerDepartamento,
} from '../rbac/politica-acceso.util';

export type AmbitoEvento = 'personal' | 'proyecto' | 'area' | 'global';

export type OrigenContextoEvento =
  | 'calendario_usuario'
  | 'detalle_proyecto'
  | 'hito_proyecto_base';

export type CategoriaEventoPropio =
  | 'bloqueo_ocupado'
  | 'reunion'
  | 'recordatorio'
  | 'cita_cliente'
  | 'entrega_proyecto'
  | 'revision_demo'
  | 'festividad'
  | 'puente_extra';

export type FiltroAgendaTab = 'todos' | 'proyecto' | 'personal' | 'global';

export interface EventoPropioCalendario {
  id?: string;
  titulo: string;
  fecha: string; // YYYY-MM-DD
  hora?: string;
  categoria: CategoriaEventoPropio;
  descripcion?: string;
  // ── Flags de autoría, ámbito y privacidad ──
  ambito?: AmbitoEvento;
  origenContexto?: OrigenContextoEvento;
  creadoPorUid?: string;
  creadoPorNombre?: string;
  bloqueaAgenda?: boolean;
  departamentoId?: DepartamentoCodigo | null;
  areaId?: AreaCodigo | null;
  // ── Vínculo automático cuando se agenda dentro de un Proyecto ──
  proyectoId?: string;
  proyectoTitulo?: string;
  clienteId?: string;
  clienteNombre?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProyectoAgendaFuente {
  id?: string;
  title: string;
  status: string;
  clientId?: string;
  clientName?: string;
  clientPhone?: string;
  fechaVistaPrevia?: string | null;
  fechaDemo?: string | null;
  fechaMvp?: string | null;
  fechaEntrega?: string | null;
  endDate?: string | null;
}

export interface ItemAgendaUnificado {
  id: string;
  proyectoId?: string;
  eventoPropio?: EventoPropioCalendario;
  tituloPrincipal: string;
  subtituloDetalle: string;
  clienteNombre: string;
  clienteTelefono?: string;
  fecha: string; // YYYY-MM-DD
  hora?: string;
  tipo: string;
  tipoEtiqueta: string;
  ambito: AmbitoEvento;
  ambitoEtiqueta: string;
  origenContexto: OrigenContextoEvento;
  color: string;
  icono: string;
  diasRestantes: number;
  esEventoPropio: boolean;
  bloqueaAgenda?: boolean;
  creadoPorNombre?: string;
}

export const META_CATEGORIAS_EVENTO: Record<
  CategoriaEventoPropio,
  { label: string; color: string; icono: string }
> = {
  bloqueo_ocupado: { label: 'Ocupado / Bloqueo', color: '#f97316', icono: 'do_not_disturb_on' },
  reunion: { label: 'Reunión / Trabajo', color: '#ec4899', icono: 'groups' },
  recordatorio: { label: 'Recordatorio', color: '#60a5fa', icono: 'alarm' },
  cita_cliente: { label: 'Cita con Cliente', color: '#38bdf8', icono: 'handshake' },
  entrega_proyecto: { label: 'Entrega de Proyecto', color: '#10b981', icono: 'task_alt' },
  revision_demo: { label: 'Demo / Revisión', color: '#8b5cf6', icono: 'live_tv' },
  festividad: { label: 'Festividad Propia', color: '#eab308', icono: 'celebration' },
  puente_extra: { label: 'Día No Laborable', color: '#f87171', icono: 'event_busy' },
};

export const CATEGORIAS_PERSONALES: ReadonlyArray<{
  value: CategoriaEventoPropio;
  label: string;
  icon: string;
}> = [
  { value: 'reunion', label: 'Reunión / Trabajo propio', icon: 'groups' },
  { value: 'bloqueo_ocupado', label: 'Ocupado / Bloqueo horario', icon: 'do_not_disturb_on' },
  { value: 'recordatorio', label: 'Recordatorio personal', icon: 'alarm' },
  { value: 'festividad', label: 'Fecha especial', icon: 'celebration' },
];

export const CATEGORIAS_PROYECTO: ReadonlyArray<{
  value: CategoriaEventoPropio;
  label: string;
  icon: string;
}> = [
  { value: 'cita_cliente', label: 'Cita / Reunión con cliente', icon: 'handshake' },
  { value: 'revision_demo', label: 'Demo / Revisión de avance', icon: 'live_tv' },
  { value: 'entrega_proyecto', label: 'Entrega / Hito del proyecto', icon: 'task_alt' },
  { value: 'recordatorio', label: 'Recordatorio del proyecto', icon: 'alarm' },
];

/** Formatea una fecha en horario local como `YYYY-MM-DD` sin desfasaje UTC. */
export function formatearFechaLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Normaliza strings ISO o fecha a `YYYY-MM-DD` válidos. */
export function normalizarFechaISO(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

/** Calcula la diferencia en días calendario entre `fStr` y una fecha de referencia. */
export function calcularDiasDesdeFecha(fStr: string, referencia: Date = new Date()): number {
  const base = new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  const d = new Date(fStr + 'T00:00:00');
  const diff = d.getTime() - base.getTime();
  return Number.isFinite(diff) ? Math.round(diff / (1000 * 60 * 60 * 24)) : 0;
}

/** Resuelve el ámbito efectivo de un evento manteniendo compatibilidad con datos heredados. */
export function resolverAmbitoEvento(evento: Partial<EventoPropioCalendario>): AmbitoEvento {
  if (
    evento.ambito === 'personal' ||
    evento.ambito === 'proyecto' ||
    evento.ambito === 'area' ||
    evento.ambito === 'global'
  ) {
    return evento.ambito;
  }
  if (evento.proyectoId) {
    return 'proyecto';
  }
  return 'personal';
}

/**
 * Regla de privacidad y visibilidad jerárquica sobre eventos de agenda:
 * - Inactivos / sin usuario: bloqueado.
 * - `global`: visible para todos los usuarios autenticados activos.
 * - `proyecto`: visible para roles transversales y operadores habilitados.
 * - `area`: visible según jerarquía de Departamento/Área del usuario.
 * - `personal`: estrictamente privado al UID creador (legacy sin UID solo visible a transversales).
 */
export function usuarioPuedeVerEvento(
  evento: EventoPropioCalendario,
  usuario: UsuarioSistema | null | undefined
): boolean {
  if (!usuario || !usuario.activo) return false;

  const ambito = resolverAmbitoEvento(evento);

  if (ambito === 'global') {
    return true;
  }

  if (ambito === 'proyecto') {
    if (!evento.departamentoId) return true;
    return puedeVerDepartamento(usuario, evento.departamentoId);
  }

  if (ambito === 'area') {
    if (esRolTransversal(usuario)) return true;
    if (!evento.departamentoId) return false;
    if (evento.areaId) {
      return puedeVerArea(usuario, evento.departamentoId, evento.areaId);
    }
    return puedeVerDepartamento(usuario, evento.departamentoId);
  }

  // Ámbito personal: aislamiento estricto por dueño (nunca visible a otros usuarios)
  if (evento.creadoPorUid) {
    return evento.creadoPorUid === usuario.uid;
  }

  // Registros heredados previos sin UID de autor quedan restringidos solo a dirección/admin
  return esRolTransversal(usuario);
}

/** Etiqueta corta de ámbito para pills y tarjetas. */
function obtenerEtiquetaAmbito(ambito: AmbitoEvento): string {
  switch (ambito) {
    case 'proyecto':
      return 'Proyecto / Cliente';
    case 'global':
      return 'Global WolfTeI';
    case 'area':
      return 'Área';
    default:
      return 'Personal';
  }
}

/**
 * Construye una lista unificada de hitos base de proyectos + eventos propios filtrados por visibilidad.
 * Reutilizada por `CalendarioComponent` y `AgendaNotificationsPanelComponent` (DRY).
 */
export function construirItemsAgenda(params: {
  proyectos: readonly ProyectoAgendaFuente[];
  eventos: readonly EventoPropioCalendario[];
  usuario: UsuarioSistema | null | undefined;
  referenciaHoy?: Date;
}): ItemAgendaUnificado[] {
  const hoy = params.referenciaHoy || new Date();
  const list: ItemAgendaUnificado[] = [];

  const proyectosActivos = params.proyectos.filter(
    (p) => p.status !== 'archivado' && p.status !== 'cancelado'
  );

  const hitosDefinicion: ReadonlyArray<{
    campo: keyof Pick<
      ProyectoAgendaFuente,
      'fechaVistaPrevia' | 'fechaDemo' | 'fechaMvp' | 'fechaEntrega'
    >;
    usarEndDate?: boolean;
    tipo: string;
    label: string;
    color: string;
    icono: string;
  }> = [
    { campo: 'fechaVistaPrevia', tipo: 'vista_previa', label: 'Vista Previa / Wireframe', color: '#f59e0b', icono: 'design_services' },
    { campo: 'fechaDemo', tipo: 'demo', label: 'Demo de Avance', color: '#8b5cf6', icono: 'live_tv' },
    { campo: 'fechaMvp', tipo: 'mvp', label: 'Entrega MVP', color: '#38bdf8', icono: 'rocket_launch' },
    { campo: 'fechaEntrega', usarEndDate: true, tipo: 'entrega', label: 'Puesta en Producción', color: '#10b981', icono: 'task_alt' },
  ];

  for (const p of proyectosActivos) {
    const pid = p.id || '';
    const cname = p.clientName || 'Cliente';
    for (const def of hitosDefinicion) {
      const fechaCruda = def.usarEndDate ? p.fechaEntrega || p.endDate : p[def.campo];
      const f = normalizarFechaISO(fechaCruda);
      if (!f) continue;

      list.push({
        id: `${pid}_${def.tipo}`,
        proyectoId: pid,
        tituloPrincipal: p.title,
        subtituloDetalle: cname,
        clienteNombre: cname,
        clienteTelefono: p.clientPhone,
        fecha: f,
        tipo: def.tipo,
        tipoEtiqueta: def.label,
        ambito: 'proyecto',
        ambitoEtiqueta: 'Hito de Proyecto',
        origenContexto: 'hito_proyecto_base',
        color: def.color,
        icono: def.icono,
        diasRestantes: calcularDiasDesdeFecha(f, hoy),
        esEventoPropio: false,
      });
    }
  }

  for (const ev of params.eventos) {
    if (!usuarioPuedeVerEvento(ev, params.usuario)) continue;
    const f = normalizarFechaISO(ev.fecha);
    if (!f) continue;

    const ambito = resolverAmbitoEvento(ev);
    const meta = META_CATEGORIAS_EVENTO[ev.categoria] || META_CATEGORIAS_EVENTO.reunion;
    const bloquea = ev.bloqueaAgenda ?? ev.categoria === 'bloqueo_ocupado';

    const color =
      ambito === 'global'
        ? '#06b6d4'
        : ambito === 'personal' && ev.categoria === 'bloqueo_ocupado'
          ? '#f97316'
          : meta.color;

    const subtitulo =
      ambito === 'proyecto'
        ? ev.clienteNombre || ev.proyectoTitulo || 'Proyecto vinculado'
        : ev.descripcion || meta.label;

    list.push({
      id: `ev_${ev.id || f + ev.titulo}`,
      proyectoId: ev.proyectoId,
      eventoPropio: ev,
      tituloPrincipal: ev.hora ? `${ev.hora} · ${ev.titulo}` : ev.titulo,
      subtituloDetalle: subtitulo,
      clienteNombre: ev.clienteNombre || ev.descripcion || meta.label,
      fecha: f,
      hora: ev.hora,
      tipo: ev.categoria,
      tipoEtiqueta: ambito === 'global' ? 'Global WolfTeI' : meta.label,
      ambito,
      ambitoEtiqueta: obtenerEtiquetaAmbito(ambito),
      origenContexto: ev.origenContexto || (ambito === 'proyecto' ? 'detalle_proyecto' : 'calendario_usuario'),
      color,
      icono: ambito === 'global' ? 'campaign' : meta.icono,
      diasRestantes: calcularDiasDesdeFecha(f, hoy),
      esEventoPropio: true,
      bloqueaAgenda: bloquea,
      creadoPorNombre: ev.creadoPorNombre,
    });
  }

  return list.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Filtra ítems unificados de agenda según la pestaña activa en el calendario. */
export function filtrarItemsAgendaPorTab(
  items: readonly ItemAgendaUnificado[],
  filtro: FiltroAgendaTab
): ItemAgendaUnificado[] {
  if (filtro === 'todos') return [...items];
  return items.filter((item) => item.ambito === filtro);
}
