import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { AuthService } from './auth.service';
import {
  AreaCatalogo,
  AreaCodigo,
  CATALOGO_AREAS,
  CATALOGO_DEPARTAMENTOS,
  DepartamentoCatalogo,
  DepartamentoCodigo,
} from '../core/rbac/organizacion.model';
import {
  DepartamentoTemaConfig,
  inferirContextoDeRuta,
  obtenerTemaDepartamento,
  TEMAS_DEPARTAMENTO,
} from '../core/theme/departamento-theme.model';

/**
 * Servicio global de Identidad Visual por Departamento y Área.
 * Aplica dinámicamente variables CSS y clases en `<body>` según la jerarquía
 * organizacional del usuario o el departamento que esté explorando la Dirección.
 */
@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private router = inject(Router);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  private departamentoRuta = signal<DepartamentoCodigo | null>(null);
  private areaRuta = signal<AreaCodigo | null>(null);

  /** Departamento efectivo en foco: un no-transversal siempre permanece en su propio departamento. */
  public readonly departamentoActivo = computed<DepartamentoCodigo>(() => {
    const user = this.authService.currentUser();
    if (user && !this.authService.esTransversal() && user.departamentoId) {
      return user.departamentoId;
    }
    return this.departamentoRuta() ?? 'DIR';
  });

  /** Área efectiva en foco (prioriza URL si el usuario tiene permiso; caso contrario su área asignada). */
  public readonly areaActiva = computed<AreaCodigo | null>(() => {
    const user = this.authService.currentUser();
    if (user && user.role === 'empleado' && user.areaId) {
      return user.areaId;
    }
    return this.areaRuta();
  });

  /** Configuración visual completa del departamento activo. */
  public readonly temaActivo = computed<DepartamentoTemaConfig>(() =>
    obtenerTemaDepartamento(this.departamentoActivo())
  );

  /** Catálogo del departamento actualmente visible. */
  public readonly infoDepartamento = computed<DepartamentoCatalogo | undefined>(() =>
    CATALOGO_DEPARTAMENTOS.find((d) => d.id === this.departamentoActivo())
  );

  /** Catálogo del área actualmente visible (si aplica). */
  public readonly infoArea = computed<AreaCatalogo | undefined>(() => {
    const areaId = this.areaActiva();
    return areaId ? CATALOGO_AREAS.find((a) => a.id === areaId) : undefined;
  });

  public readonly esCyberpunk = computed<boolean>(() => !!this.temaActivo().esCyberpunk);

  constructor() {
    this.sincronizarDesdeUrl(this.router.url);

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((ev) => this.sincronizarDesdeUrl(ev.urlAfterRedirects));

    effect(() => {
      this.aplicarTemaEnDom(this.temaActivo());
    });
  }

  private sincronizarDesdeUrl(url: string): void {
    const ctx = inferirContextoDeRuta(url);
    this.departamentoRuta.set(ctx.departamentoId);
    this.areaRuta.set(ctx.areaId);
  }

  private aplicarTemaEnDom(tema: DepartamentoTemaConfig): void {
    if (typeof document === 'undefined') return;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--dept-accent', tema.accent);
    rootStyle.setProperty('--dept-secondary', tema.secondary);
    rootStyle.setProperty('--dept-danger', tema.dangerAccent);
    rootStyle.setProperty('--dept-glow', tema.glow);
    rootStyle.setProperty('--dept-bg', tema.bgCanvas);
    rootStyle.setProperty('--dept-sidebar', tema.surfaceSidebar);
    rootStyle.setProperty('--dept-toolbar', tema.surfaceToolbar);
    rootStyle.setProperty('--dept-border', tema.borderAccent);
    rootStyle.setProperty('--dept-text-accent', tema.textAccent);
    rootStyle.setProperty('--color-primary', tema.accent);
    rootStyle.setProperty('--color-secondary', tema.secondary);
    rootStyle.setProperty('--glow-color', tema.glow);

    const todasClases = Object.values(TEMAS_DEPARTAMENTO).map((t) => t.claseCss);
    document.body.classList.remove(...todasClases);
    document.body.classList.add(tema.claseCss);
  }
}
