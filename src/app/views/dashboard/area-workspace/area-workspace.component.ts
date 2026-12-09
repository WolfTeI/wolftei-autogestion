import { Component, computed, effect, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, Subscription } from 'rxjs';
import { MatTabsModule } from '@angular/material/tabs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatCardModule } from '@angular/material/card';

import { AuthService } from '../../../service/auth.service';
import { ThemeService } from '../../../service/theme.service';
import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { AreaCodigo, DepartamentoCodigo } from '../../../core/rbac/organizacion.model';
import { construirMenuOrganizacional, NodoAreaMenu } from '../../../core/rbac/navegacion-areas.model';
import { ClientesComponent } from '../clientes/clientes.component';
import { InformesComponent } from '../informes/informes.component';
import { ProyectosComponent } from '../proyectos/proyectos.component';
import { TableroDesarrolloComponent } from '../proyectos/tablero-desarrollo/tablero-desarrollo.component';
import { FinanzasComponent } from '../finanzas/finanzas.component';
import { OrganizacionComponent } from '../organizacion/organizacion.component';
import { DireccionWorkspaceComponent } from '../direccion/direccion-workspace.component';
import { RrhhLiquidacionComponent } from '../rrhh/rrhh-liquidacion.component';
import { RrhhCapacitacionComponent } from '../rrhh/rrhh-capacitacion.component';
import { LegalesWorkspaceComponent } from '../legales/legales-workspace.component';
import { MarketingWorkspaceComponent } from '../comercial/marketing-workspace.component';
import { VentasWorkspaceComponent } from '../comercial/ventas-workspace.component';
import { EstimacionesFlujoComponent } from '../flujo/estimaciones-flujo.component';
import { AduanaSoporteComponent } from '../flujo/aduana-soporte.component';
import { FlujoConfigComponent } from '../flujo/flujo-config.component';
import { AreaDesarrollo } from '../../../service/desarrollo.service';

/**
 * Workspace dedicado por Departamento y Área operativa.
 * Presenta las herramientas reales de cada puesto bajo el tema visual de su departamento.
 */
@Component({
  selector: 'app-area-workspace',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatTabsModule,
    MatIconModule,
    MatButtonModule,
    MatSelectModule,
    MatFormFieldModule,
    MatCardModule,
    ClientesComponent,
    InformesComponent,
    ProyectosComponent,
    TableroDesarrolloComponent,
    FinanzasComponent,
    OrganizacionComponent,
    DireccionWorkspaceComponent,
    RrhhLiquidacionComponent,
    RrhhCapacitacionComponent,
    LegalesWorkspaceComponent,
    MarketingWorkspaceComponent,
    VentasWorkspaceComponent,
    EstimacionesFlujoComponent,
    AduanaSoporteComponent,
    FlujoConfigComponent,
  ],
  templateUrl: './area-workspace.component.html',
  styleUrl: './area-workspace.component.scss',
})
export class AreaWorkspaceComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private proyectosService = inject(ProyectosService);
  public authService = inject(AuthService);
  public themeService = inject(ThemeService);

  private subProyectos?: Subscription;

  private readonly routeParams = toSignal(
    this.route.paramMap.pipe(
      map((pm) => ({
        departamentoId: (pm.get('departamentoId') || 'DIR') as DepartamentoCodigo,
        areaId: (pm.get('areaId') || 'DIR_GRAL') as AreaCodigo,
      }))
    ),
    { initialValue: { departamentoId: 'DIR' as DepartamentoCodigo, areaId: 'DIR_GRAL' as AreaCodigo } }
  );

  readonly departamentoId = computed(() => this.routeParams().departamentoId);
  readonly areaId = computed(() => this.routeParams().areaId);

  /** Áreas visibles dentro del departamento actual (oculto si el usuario solo tiene 1 área). */
  readonly areasHermanas = computed<readonly NodoAreaMenu[]>(() => {
    const depto = this.departamentoId();
    const nodos = construirMenuOrganizacional(this.authService.currentUser());
    return nodos.find((n) => n.id === depto)?.areas ?? [];
  });

  readonly areaActualInfo = computed<NodoAreaMenu | undefined>(() =>
    this.areasHermanas().find((a) => a.id === this.areaId())
  );

  readonly areaDesarrolloMapeada = computed<AreaDesarrollo | null>(() => {
    switch (this.areaId()) {
      case 'DES_ARQ':
        return 'analisis';
      case 'DES_DEV':
        return 'programacion_qa';
      case 'DES_IMP':
        return 'implementacion';
      default:
        return null;
    }
  });

  proyectos = signal<Proyecto[]>([]);
  proyectoSeleccionadoId = signal<string>('');
  readonly proyectoSeleccionado = computed(() =>
    this.proyectos().find((p) => p.id === this.proyectoSeleccionadoId()) ?? null
  );

  constructor() {
    effect(() => {
      const lista = this.proyectos();
      if (lista.length > 0 && !this.proyectoSeleccionadoId() && lista[0].id) {
        this.proyectoSeleccionadoId.set(lista[0].id);
      }
    });
  }

  ngOnInit(): void {
    if (this.authService.tieneAlgunPermiso(['proyectos:ver', 'proyectos:gestionar'])) {
      this.subProyectos = this.proyectosService.listenProyectos().subscribe({
        next: (lista) => this.proyectos.set(lista),
        error: () => this.proyectos.set([]),
      });
    }
  }

  ngOnDestroy(): void {
    this.subProyectos?.unsubscribe();
  }
}
