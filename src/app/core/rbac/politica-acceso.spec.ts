import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  areaPerteneceADepartamento,
  obtenerAreasDeDepartamento,
  UsuarioSistema,
} from './organizacion.model';
import { construirMenuOrganizacional } from './navegacion-areas.model';
import {
  esRolTransversal,
  normalizarUsuarioSistema,
  obtenerPermisosEfectivos,
  puedeVerArea,
  puedeVerDepartamento,
  resolverRolEfectivo,
  resolverRutaInicioUsuario,
  tienePermiso,
} from './politica-acceso.util';

describe('RBAC y Jerarquía Organizacional WolfTeI', () => {
  it('aplica mínimo privilegio ante roles ausentes o inválidos salvo cuenta raíz wolftei', () => {
    assert.equal(resolverRolEfectivo(undefined, 'lucas'), 'empleado');
    assert.equal(resolverRolEfectivo('superdios', 'maria'), 'empleado');
    assert.equal(resolverRolEfectivo(null, 'wolftei'), 'admin');
    assert.equal(resolverRolEfectivo('director', 'jorge'), 'director');
  });

  it('normaliza coherencia entre departamento y área descartando áreas cruzadas', () => {
    const incoherente = normalizarUsuarioSistema({
      uid: 'u1',
      username: 'dev1',
      role: 'empleado',
      departamentoId: 'DES',
      areaId: 'COM_VTA', // Área de Comercial asignada erróneamente en Desarrollo
    });

    assert.equal(incoherente.departamentoId, 'DES');
    assert.equal(incoherente.areaId, null);

    const coherente = normalizarUsuarioSistema({
      uid: 'u2',
      username: 'dev2',
      role: 'empleado',
      departamentoId: 'DES',
      areaId: 'DES_DEV',
    });
    assert.equal(coherente.areaId, 'DES_DEV');
  });

  it('separa privilegios técnicos de admin respecto del director y respeta overrides', () => {
    const admin = normalizarUsuarioSistema({ uid: 'a1', username: 'wolftei', role: 'admin' });
    const director = normalizarUsuarioSistema({ uid: 'd1', username: 'dueno', role: 'director' });

    assert.equal(esRolTransversal(admin), true);
    assert.equal(esRolTransversal(director), true);
    assert.equal(tienePermiso(admin, 'sistema:configurar'), true);
    assert.equal(tienePermiso(director, 'sistema:configurar'), false);
    assert.equal(tienePermiso(director, 'calendario:publicar_global'), true);
    assert.equal(tienePermiso(director, 'finanzas:ver_global'), true);

    const directorConOverride: UsuarioSistema = {
      ...director,
      permisosExtra: ['sistema:configurar'],
      permisosRestringidos: ['usuarios:gestionar'],
    };
    assert.equal(tienePermiso(directorConOverride, 'sistema:configurar'), true);
    assert.equal(tienePermiso(directorConOverride, 'usuarios:gestionar'), false);
  });

  it('el ejecutivo comercial ve Marketing y Ventas, pero no ve Desarrollo ni Finanzas', () => {
    const ejecutivoComercial = normalizarUsuarioSistema({
      uid: 'e1',
      username: 'lider_com',
      role: 'ejecutivo',
      departamentoId: 'COM',
      areaId: null,
    });

    assert.equal(puedeVerDepartamento(ejecutivoComercial, 'COM'), true);
    assert.equal(puedeVerDepartamento(ejecutivoComercial, 'DES'), false);

    assert.equal(puedeVerArea(ejecutivoComercial, 'COM', 'COM_MKT'), true);
    assert.equal(puedeVerArea(ejecutivoComercial, 'COM', 'COM_VTA'), true);
    assert.equal(puedeVerArea(ejecutivoComercial, 'DES', 'DES_DEV'), false);

    assert.equal(tienePermiso(ejecutivoComercial, 'calendario:publicar_area'), true);
    assert.equal(tienePermiso(ejecutivoComercial, 'calendario:publicar_global'), false);
    assert.equal(tienePermiso(ejecutivoComercial, 'finanzas:ver_global'), false);
    assert.equal(resolverRutaInicioUsuario(ejecutivoComercial), '/dashboard/area/COM/COM_MKT');
  });

  it('el empleado solo ve su área asignada dentro de su departamento', () => {
    const devProgramacion = normalizarUsuarioSistema({
      uid: 'p1',
      username: 'dev_qa',
      role: 'empleado',
      departamentoId: 'DES',
      areaId: 'DES_DEV',
    });

    assert.equal(puedeVerArea(devProgramacion, 'DES', 'DES_DEV'), true);
    assert.equal(puedeVerArea(devProgramacion, 'DES', 'DES_IMP'), false);
    assert.equal(puedeVerArea(devProgramacion, 'COM', 'COM_VTA'), false);
    assert.equal(tienePermiso(devProgramacion, 'proyectos:gestionar'), true);
    assert.equal(tienePermiso(devProgramacion, 'propuestas:gestionar'), false);
    assert.equal(tienePermiso(devProgramacion, 'calendario:ver'), true);
    assert.equal(tienePermiso(devProgramacion, 'calendario:publicar_area'), false);
    assert.equal(tienePermiso(devProgramacion, 'calendario:publicar_global'), false);
    assert.equal(resolverRutaInicioUsuario(devProgramacion), '/dashboard/area/DES/DES_DEV');

    const vendedor = normalizarUsuarioSistema({
      uid: 'v1',
      username: 'vendedor_com',
      role: 'empleado',
      departamentoId: 'COM',
      areaId: 'COM_VTA',
    });

    assert.equal(puedeVerArea(vendedor, 'COM', 'COM_VTA'), true);
    assert.equal(puedeVerArea(vendedor, 'COM', 'COM_MKT'), false);
    assert.equal(tienePermiso(vendedor, 'propuestas:gestionar'), true);
    assert.equal(tienePermiso(vendedor, 'clientes:gestionar'), true);
    assert.equal(tienePermiso(vendedor, 'mensajes:ver'), false);
    assert.equal(tienePermiso(vendedor, 'finanzas:ver_area'), false);
    assert.equal(resolverRutaInicioUsuario(vendedor), '/dashboard/area/COM/COM_VTA');

    const rrhhLiq = normalizarUsuarioSistema({
      uid: 'r1',
      username: 'liq_rrhh',
      role: 'empleado',
      departamentoId: 'RRHH',
      areaId: 'RH_LIQ',
    });
    assert.equal(puedeVerArea(rrhhLiq, 'RRHH', 'RH_LIQ'), true);
    assert.equal(puedeVerArea(rrhhLiq, 'RRHH', 'RH_SEL'), false);
    assert.equal(tienePermiso(rrhhLiq, 'finanzas:ver_area'), true);
    assert.equal(tienePermiso(rrhhLiq, 'usuarios:gestionar'), false);
    assert.equal(resolverRutaInicioUsuario(rrhhLiq), '/dashboard/area/RRHH/RH_LIQ');

    const marketing = normalizarUsuarioSistema({
      uid: 'm1',
      username: 'mkt1',
      role: 'empleado',
      departamentoId: 'COM',
      areaId: 'COM_MKT',
    });
    assert.equal(tienePermiso(marketing, 'mensajes:ver'), true);
    assert.equal(tienePermiso(marketing, 'apps_stores:gestionar'), true);
    assert.equal(tienePermiso(marketing, 'clientes:gestionar'), true);
    assert.equal(tienePermiso(marketing, 'proyectos:ver'), true);
    assert.equal(tienePermiso(marketing, 'propuestas:gestionar'), false);
  });

  it('revoca absolutamente todos los accesos si el usuario está inactivo', () => {
    const inactivo = normalizarUsuarioSistema({
      uid: 'x1',
      username: 'ex_director',
      role: 'director',
      activo: false,
    });

    assert.equal(obtenerPermisosEfectivos(inactivo).size, 0);
    assert.equal(esRolTransversal(inactivo), false);
    assert.equal(puedeVerDepartamento(inactivo, 'COM'), false);
    assert.equal(puedeVerArea(inactivo, 'DES', 'DES_DEV'), false);
  });

  it('valida la integridad del catálogo de áreas por departamento', () => {
    const areasComercial = obtenerAreasDeDepartamento('COM');
    assert.equal(areasComercial.length, 2);
    assert.equal(areaPerteneceADepartamento('ADM_CON', 'ADM'), true);
    assert.equal(areaPerteneceADepartamento('ADM_CON', 'DES'), false);
  });

  it('construye menú jerárquico aislado según rol transversal, ejecutivo o empleado de área', () => {
    const director = normalizarUsuarioSistema({ uid: 'd1', username: 'dir', role: 'director' });
    const menuDir = construirMenuOrganizacional(director);
    assert.equal(menuDir.length, 6);

    const ejComercial = normalizarUsuarioSistema({
      uid: 'e1',
      username: 'lider_com',
      role: 'ejecutivo',
      departamentoId: 'COM',
    });
    const menuEj = construirMenuOrganizacional(ejComercial);
    assert.equal(menuEj.length, 1);
    assert.equal(menuEj[0].id, 'COM');
    assert.deepEqual(
      menuEj[0].areas.map((a) => a.id),
      ['COM_MKT', 'COM_VTA']
    );

    const vendedor = normalizarUsuarioSistema({
      uid: 'v1',
      username: 'vendedor1',
      role: 'empleado',
      departamentoId: 'COM',
      areaId: 'COM_VTA',
    });
    const menuVendedor = construirMenuOrganizacional(vendedor);
    assert.equal(menuVendedor.length, 1);
    assert.equal(menuVendedor[0].id, 'COM');
    assert.equal(menuVendedor[0].areas.length, 1);
    assert.equal(menuVendedor[0].areas[0].id, 'COM_VTA');
  });
});
