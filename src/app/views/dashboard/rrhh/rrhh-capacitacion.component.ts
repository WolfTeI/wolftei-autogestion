import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { DepartamentoCodigo } from '../../../core/rbac/organizacion.model';

interface RutaCapacitacion {
  readonly id: string;
  readonly departamentoId: DepartamentoCodigo;
  readonly departamentoNombre: string;
  readonly titulo: string;
  readonly resumen: string;
  readonly modulos: readonly string[];
}

const PLANES_ONBOARDING: readonly RutaCapacitacion[] = [
  {
    id: 'cap-des',
    departamentoId: 'DES',
    departamentoNombre: 'Desarrollo y Soporte',
    titulo: 'Arquitectura Rust/Tauri, Angular v22 & Tableros Agile',
    resumen: 'Estándares SOLID/DRY, flujo de Sprints por área, pruebas unitarias y seguridad OWASP.',
    modulos: [
      'Reglas de arquitectura Backend Rust (<300 líneas por archivo, CSPRNG, Firestore REST)',
      'Flujo Jira interno: Backlog -> Sprint Activo -> QA -> Implementación/Soporte',
      'Criterios de Aduana de Soporte vs Cambio de Alcance cotizable',
    ],
  },
  {
    id: 'cap-com',
    departamentoId: 'COM',
    departamentoNombre: 'Comercial (Marketing & Ventas)',
    titulo: 'Pipeline de Presupuestos, Diagnósticos y Cierre B2B',
    resumen: 'Manejo de mensajes entrantes, confección de propuestas PDF y pase a Producción.',
    modulos: [
      'Calificación de leads web y métricas de Apps & Tiendas (Play Store / MS Store)',
      'Emisión de presupuestos wlf-* con alcance cerrado y formas de pago',
      'Traspaso limpio de propuesta aceptada hacia Análisis y Arquitectura',
    ],
  },
  {
    id: 'cap-adm',
    departamentoId: 'ADM',
    departamentoNombre: 'Administración y Finanzas',
    titulo: 'Conciliación de Cobranzas, Egresos y Régimen Fiscal ARCA',
    resumen: 'Control de recibos oficiales REC-*, seguimiento de saldos e impuestos.',
    modulos: [
      'Acreditación de anticipos y liberación automática de proyectos retenidos',
      'Registro categorizado de gastos OPEX/CAPEX y balance multimoneda (ARS/USD)',
      'Resguardo fiscal y exportaciones contables auditables',
    ],
  },
  {
    id: 'cap-leg',
    departamentoId: 'LEG',
    departamentoNombre: 'Legales y Compliance',
    titulo: 'Contratos, Actas de Entrega y Garantías WolfTeI',
    resumen: 'Documentación legal, confidencialidad (NDA), vencimientos de garantía y trazabilidad.',
    modulos: [
      'Generación y archivo de contratos y actas de entrega cerradas',
      'Auditoría de cumplimiento ISO 27001 / 27002 y resguardo de expedientes',
    ],
  },
];

const TOTAL_MODULOS_ONBOARDING = PLANES_ONBOARDING.reduce((acc, p) => acc + p.modulos.length, 0);

/**
 * Estación operativa de RRHH -> Capacitación (`RH_CAP`).
 * Centraliza planes de onboarding, guías por departamento y progreso de inducción por rol.
 */
@Component({
  selector: 'app-rrhh-capacitacion',
  standalone: true,
  imports: [CommonModule, MatCardModule, MatIconModule, MatChipsModule, MatCheckboxModule],
  templateUrl: './rrhh-capacitacion.component.html',
  styleUrl: './rrhh-capacitacion.component.scss',
})
export class RrhhCapacitacionComponent {
  filtroDepto = signal<DepartamentoCodigo | 'TODOS'>('TODOS');
  completados = signal<ReadonlySet<string>>(new Set<string>());

  readonly filtros: ReadonlyArray<{ id: DepartamentoCodigo | 'TODOS'; label: string }> = [
    { id: 'TODOS', label: 'Todos los departamentos' },
    { id: 'DES', label: 'Desarrollo' },
    { id: 'COM', label: 'Comercial' },
    { id: 'ADM', label: 'Finanzas' },
    { id: 'LEG', label: 'Legales' },
  ];

  readonly planesVisibles = computed(() => {
    const filtro = this.filtroDepto();
    return filtro === 'TODOS'
      ? PLANES_ONBOARDING
      : PLANES_ONBOARDING.filter((p) => p.departamentoId === filtro);
  });

  readonly totalModulos = signal(TOTAL_MODULOS_ONBOARDING).asReadonly();

  toggleModulo(clave: string): void {
    this.completados.update((prev) => {
      const next = new Set(prev);
      if (next.has(clave)) {
        next.delete(clave);
      } else {
        next.add(clave);
      }
      return next;
    });
  }

  estaCompletado(clave: string): boolean {
    return this.completados().has(clave);
  }
}
