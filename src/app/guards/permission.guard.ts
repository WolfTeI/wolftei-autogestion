import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../service/auth.service';
import {
  AreaCodigo,
  DepartamentoCodigo,
  PermisoSistema,
} from '../core/rbac/organizacion.model';

/**
 * Guard de autorización granular por capacidades (`PermisoSistema`), alcance
 * transversal y jerarquía Departamento -> Área.
 * Ante acceso denegado redirige al workspace dedicado que le corresponde al usuario.
 */
export const permissionGuard: CanActivateFn = (route) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isLoggedIn()) {
    return router.createUrlTree(['/login']);
  }

  const rutaSegura = authService.rutaInicioUsuario();

  if (route.data?.['soloTransversal'] && !authService.esTransversal()) {
    return router.createUrlTree([rutaSegura]);
  }

  const deptoParam = route.paramMap.get('departamentoId') as DepartamentoCodigo | null;
  const areaParam = route.paramMap.get('areaId') as AreaCodigo | null;

  if (deptoParam && areaParam) {
    if (!authService.puedeVerArea(deptoParam, areaParam)) {
      return router.createUrlTree([rutaSegura]);
    }
  } else if (deptoParam) {
    if (!authService.puedeVerDepartamento(deptoParam)) {
      return router.createUrlTree([rutaSegura]);
    }
  }

  const requeridos = (route.data?.['permisos'] as readonly PermisoSistema[] | undefined) || [];
  if (requeridos.length === 0 || authService.tieneAlgunPermiso(requeridos)) {
    return true;
  }

  return router.createUrlTree([rutaSegura]);
};
