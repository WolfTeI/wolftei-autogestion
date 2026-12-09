import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { normalizarUsuarioSistema } from '../rbac/politica-acceso.util';
import {
  construirItemsAgenda,
  EventoPropioCalendario,
  filtrarItemsAgendaPorTab,
  formatearFechaLocal,
  normalizarFechaISO,
  resolverAmbitoEvento,
  usuarioPuedeVerEvento,
} from './agenda-modelo.util';

describe('Motor Unificado de Agenda, Privacidad y Proyectos', () => {
  const director = normalizarUsuarioSistema({
    uid: 'uid_dir',
    username: 'director',
    role: 'director',
  });
  const empleado1 = normalizarUsuarioSistema({
    uid: 'uid_emp1',
    username: 'emp_uno',
    role: 'empleado',
    departamentoId: 'DES',
    areaId: 'DES_DEV',
  });
  const empleado2 = normalizarUsuarioSistema({
    uid: 'uid_emp2',
    username: 'emp_dos',
    role: 'empleado',
    departamentoId: 'DES',
    areaId: 'DES_DEV',
  });
  const inactivo = normalizarUsuarioSistema({
    uid: 'uid_emp1',
    username: 'emp_uno',
    role: 'empleado',
    activo: false,
  });

  const eventoPersonalEmp1: EventoPropioCalendario = {
    id: 'e_priv_1',
    titulo: 'Turno médico / Ocupado',
    fecha: '2026-12-15',
    categoria: 'bloqueo_ocupado',
    ambito: 'personal',
    creadoPorUid: 'uid_emp1',
    creadoPorNombre: 'emp_uno',
  };

  const eventoProyecto: EventoPropioCalendario = {
    id: 'e_proy_1',
    titulo: 'Call seguimiento con cliente',
    fecha: '2026-12-16',
    hora: '10:30',
    categoria: 'cita_cliente',
    ambito: 'proyecto',
    proyectoId: 'proj_1',
    proyectoTitulo: 'API Calipso',
    clienteNombre: 'Lucacen',
    creadoPorUid: 'uid_dir',
  };

  const eventoGlobal: EventoPropioCalendario = {
    id: 'e_glob_1',
    titulo: 'Reunión general de cierre de año',
    fecha: '2026-12-20',
    categoria: 'reunion',
    ambito: 'global',
    creadoPorUid: 'uid_dir',
  };

  const eventoLegacySinUid: EventoPropioCalendario = {
    id: 'e_leg_1',
    titulo: 'Recordatorio anterior a roles',
    fecha: '2026-12-21',
    categoria: 'recordatorio',
  };

  it('garantiza privacidad estricta en eventos personales (ni otro empleado ni director los ven)', () => {
    assert.equal(usuarioPuedeVerEvento(eventoPersonalEmp1, empleado1), true);
    assert.equal(usuarioPuedeVerEvento(eventoPersonalEmp1, empleado2), false);
    assert.equal(usuarioPuedeVerEvento(eventoPersonalEmp1, director), false);
    assert.equal(usuarioPuedeVerEvento(eventoPersonalEmp1, inactivo), false);
  });

  it('permite ver eventos globales y de proyecto a operadores activos autorizados', () => {
    assert.equal(usuarioPuedeVerEvento(eventoGlobal, empleado1), true);
    assert.equal(usuarioPuedeVerEvento(eventoGlobal, empleado2), true);
    assert.equal(usuarioPuedeVerEvento(eventoGlobal, inactivo), false);

    assert.equal(usuarioPuedeVerEvento(eventoProyecto, empleado1), true);
    assert.equal(usuarioPuedeVerEvento(eventoProyecto, director), true);
  });

  it('restringe registros legacy sin UID a dirección/admin y resuelve ámbito seguro', () => {
    assert.equal(resolverAmbitoEvento(eventoLegacySinUid), 'personal');
    assert.equal(resolverAmbitoEvento({ proyectoId: 'p1', titulo: 'x', fecha: '2026-12-10', categoria: 'reunion' }), 'proyecto');
    assert.equal(usuarioPuedeVerEvento(eventoLegacySinUid, empleado1), false);
    assert.equal(usuarioPuedeVerEvento(eventoLegacySinUid, director), true);
  });

  it('construye lista unificada ordenada combinando hitos base de proyectos y eventos visibles', () => {
    const referencia = new Date(2026, 11, 10); // 2026-12-10
    const itemsEmp1 = construirItemsAgenda({
      proyectos: [
        {
          id: 'p_activo',
          title: 'Sistema Web',
          status: 'en_progreso',
          clientName: 'Cliente SA',
          fechaDemo: '2026-12-18',
          fechaEntrega: '2026-12-28',
        },
        {
          id: 'p_archivado',
          title: 'Viejo',
          status: 'archivado',
          fechaEntrega: '2026-12-12',
        },
      ],
      eventos: [eventoGlobal, eventoPersonalEmp1, eventoProyecto, eventoLegacySinUid],
      usuario: empleado1,
      referenciaHoy: referencia,
    });

    // Emp1 ve: personal suyo (15/12), cita proyecto (16/12), demo proyecto activo (18/12), global (20/12), entrega activo (28/12)
    // NO ve ni el proyecto archivado ni el legacy sin UID
    assert.equal(itemsEmp1.length, 5);
    assert.deepEqual(
      itemsEmp1.map((i) => i.fecha),
      ['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-20', '2026-12-28']
    );

    assert.equal(filtrarItemsAgendaPorTab(itemsEmp1, 'personal').length, 1);
    assert.equal(filtrarItemsAgendaPorTab(itemsEmp1, 'proyecto').length, 3);
    assert.equal(filtrarItemsAgendaPorTab(itemsEmp1, 'global').length, 1);
  });

  it('formatea y normaliza fechas locales sin desfasaje UTC', () => {
    assert.equal(formatearFechaLocal(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(normalizarFechaISO('2026-12-08T14:00:00Z'), '2026-12-08');
    assert.equal(normalizarFechaISO('invalido'), null);
  });
});
