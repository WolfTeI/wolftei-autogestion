import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import {
  CategoriaPlantillaLegal,
  DossierLegalClienteDto,
  EstadoLegalDocumento,
  EvidenciaFirmaCliente,
  LegalesService,
  PlantillaLegal,
} from '../../../service/legales.service';
import { formatearFechaLocal } from '../../../core/agenda/agenda-modelo.util';
import {
  buildActaGarantiaPdfDocument,
  generateActaGarantiaPDF,
} from '../../../utils/acta-garantia-pdf-generator';
import {
  buildContractPdfDocument,
  buildNdaPdfDocument,
  buildPlantillaGeneralPdfDocument,
} from '../../../utils/contract-pdf-generator';
import { interpolarVariablesLegales } from '../../../utils/plantillas-legales.util';
import { LegalPreviewDialogComponent } from './legal-preview-dialog.component';

export type TematicaLegal = 'TODAS' | 'comercial' | 'soporte' | 'laboral' | 'interno';

interface GrupoPlantillas {
  readonly id: Exclude<TematicaLegal, 'TODAS'>;
  readonly titulo: string;
  readonly icono: string;
  readonly items: PlantillaLegal[];
}

/**
 * Estación operativa del departamento de Legales (`LEG_COMP`).
 * Centraliza:
 * 1) Gestión/edición de contratos y documentación vigente de WolfTeI.
 * 2) Buscador probatorio de clientes (firmas web/presenciales, proyectos contratados y tiempos, sin cifras monetarias).
 */
@Component({
  selector: 'app-legales-workspace',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
    MatTabsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatSnackBarModule,
    MatTooltipModule,
    MatDialogModule,
  ],
  templateUrl: './legales-workspace.component.html',
  styleUrl: './legales-workspace.component.scss',
})
export class LegalesWorkspaceComponent implements OnInit {
  private legalesService = inject(LegalesService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);

  // ── Estado Buscador Probatorio por Cliente ──
  filtroCliente = signal<string>('');
  cargandoDossiers = signal<boolean>(true);
  dossiers = signal<DossierLegalClienteDto[]>([]);
  clienteSeleccionado = signal<DossierLegalClienteDto | null>(null);
  mostrarFormPresencial = signal<boolean>(false);
  guardandoFirma = signal<boolean>(false);

  // ── Estado Plantillas Vigentes ──
  plantillas = signal<PlantillaLegal[]>([]);
  plantillaActivaId = signal<string | null>(null);
  tematicaFiltro = signal<TematicaLegal>('TODAS');
  guardandoPlantilla = signal<boolean>(false);

  readonly filtrosTematicas: ReadonlyArray<{ id: TematicaLegal; label: string }> = [
    { id: 'TODAS', label: 'Todas' },
    { id: 'comercial', label: 'Ventas & Clientes' },
    { id: 'soporte', label: 'Entregas & Soporte' },
    { id: 'laboral', label: 'Laboral & RRHH' },
    { id: 'interno', label: 'Interno & Estatuto' },
  ];

  readonly gruposPlantillas = computed<readonly GrupoPlantillas[]>(() => {
    const filtro = this.tematicaFiltro();
    const lista = this.plantillas();
    const definicion: Array<{
      id: Exclude<TematicaLegal, 'TODAS'>;
      titulo: string;
      icono: string;
      cats: CategoriaPlantillaLegal[];
    }> = [
      { id: 'comercial', titulo: 'Ventas, Contratos y NDA (Comercial)', icono: 'handshake', cats: ['contrato', 'nda'] },
      { id: 'soporte', titulo: 'Entregas, Garantías y Soporte (Desarrollo)', icono: 'verified', cats: ['garantia', 'mantenimiento'] },
      { id: 'laboral', titulo: 'Contratos Laborales, Despidos y Capacitación (RRHH)', icono: 'badge', cats: ['empleado', 'desvinculacion', 'capacitacion'] },
      { id: 'interno', titulo: 'Estatuto Institucional y Políticas Internas', icono: 'account_balance', cats: ['estatuto', 'politica'] },
    ];

    return definicion
      .filter((d) => filtro === 'TODAS' || d.id === filtro)
      .map((d) => ({
        id: d.id,
        titulo: d.titulo,
        icono: d.icono,
        items: lista.filter((p) => d.cats.includes(p.categoria)),
      }))
      .filter((g) => g.items.length > 0);
  });

  readonly variablesPlantilla = [
    'CLIENTE_NOMBRE',
    'CLIENTE_CUIT',
    'PROYECTO_TITULO',
    'GARANTIA_DIAS',
    'COLABORADOR_NOMBRE',
    'DEPARTAMENTO_NOMBRE',
    'AREA_NOMBRE',
    'FECHA_ACTUAL',
  ] as const;

  readonly plantillaSeleccionada = computed<PlantillaLegal | null>(
    () => this.plantillas().find((p) => p.id === this.plantillaActivaId()) ?? null
  );

  readonly resumenEstados = computed(() => {
    const lista = this.dossiers();
    let web = 0;
    let presenciales = 0;
    let reclamos = 0;
    for (const c of lista) {
      web += c.totalWeb;
      presenciales += c.totalPresenciales;
      if (c.tieneReclamoAbierto) reclamos++;
    }
    return {
      clientes: lista.length,
      web,
      presenciales,
      reclamos,
    };
  });

  formPlantilla = this.fb.group({
    id: [''],
    codigo: ['', [Validators.required, Validators.maxLength(40)]],
    titulo: ['', [Validators.required, Validators.maxLength(160)]],
    categoria: ['contrato' as CategoriaPlantillaLegal, [Validators.required]],
    version: ['v1.0', [Validators.required, Validators.maxLength(20)]],
    vigente: [true],
    contenidoMarkdown: ['', [Validators.required]],
    notasInternas: ['', [Validators.maxLength(400)]],
  });

  formPresencial = this.fb.group({
    plantillaCodigo: ['CONTRATO_MARCO', [Validators.required]],
    tituloDocumento: ['', [Validators.required, Validators.maxLength(150)]],
    proyectoId: [''],
    fechaFirma: [formatearFechaLocal(new Date()), [Validators.required]],
    firmadoPorNombre: ['', [Validators.required, Validators.maxLength(120)]],
    firmadoPorCuitDni: ['', [Validators.maxLength(40)]],
    lugarFirma: ['Oficina WolfTeI / Presencial', [Validators.maxLength(120)]],
    estadoLegal: ['vigente' as EstadoLegalDocumento, [Validators.required]],
    observaciones: ['', [Validators.maxLength(400)]],
  });

  ngOnInit(): void {
    this.legalesService
      .listenPlantillas()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lista) => {
          this.plantillas.set(lista);
          if (lista.length > 0 && !this.plantillaActivaId()) {
            this.seleccionarPlantilla(lista[0]);
          }
        },
        error: () => this.plantillas.set([]),
      });

    this.buscarDossiers();
  }

  buscarDossiers(): void {
    this.cargandoDossiers.set(true);
    this.legalesService.buscarDossiers(this.filtroCliente()).subscribe({
      next: (res) => {
        this.dossiers.set(res);
        this.cargandoDossiers.set(false);
        const actual = this.clienteSeleccionado();
        if (actual) {
          const actualizado = res.find((d) => d.clientId === actual.clientId) ?? res[0] ?? null;
          this.clienteSeleccionado.set(actualizado);
        } else if (res.length > 0) {
          this.seleccionarCliente(res[0]);
        } else {
          this.clienteSeleccionado.set(null);
        }
      },
      error: () => {
        this.cargandoDossiers.set(false);
        this.snackBar.open('No se pudieron cargar los dossiers legales.', 'Cerrar', { duration: 3000 });
      },
    });
  }

  seleccionarCliente(cliente: DossierLegalClienteDto): void {
    this.clienteSeleccionado.set(cliente);
    this.mostrarFormPresencial.set(false);
    this.formPresencial.patchValue({
      firmadoPorNombre: cliente.nombre,
      firmadoPorCuitDni: cliente.cuitDni,
      proyectoId: cliente.proyectosContratados[0]?.proyectoId || '',
    });
  }

  registrarFirmaPresencial(): void {
    const cli = this.clienteSeleccionado();
    if (!cli || this.formPresencial.invalid) {
      this.formPresencial.markAllAsTouched();
      return;
    }

    const v = this.formPresencial.value;
    const proj = cli.proyectosContratados.find((p) => p.proyectoId === v.proyectoId);

    this.guardandoFirma.set(true);
    this.legalesService
      .registrarFirmaPresencial({
        clientId: cli.clientId,
        clientName: cli.nombre,
        proyectoId: proj?.proyectoId,
        proyectoTitulo: proj?.titulo,
        plantillaCodigo: v.plantillaCodigo || 'CONTRATO_MARCO',
        tituloDocumento: v.tituloDocumento || 'Documento Firmado Presencial',
        modalidadFirma: 'presencial',
        fechaFirma: v.fechaFirma || formatearFechaLocal(new Date()),
        firmadoPorNombre: v.firmadoPorNombre || cli.nombre,
        firmadoPorCuitDni: v.firmadoPorCuitDni || cli.cuitDni,
        emailFirmante: cli.email,
        domicilioLegal: cli.direccion,
        lugarFirma: v.lugarFirma || 'Presencial',
        estadoLegal: (v.estadoLegal || 'vigente') as EstadoLegalDocumento,
        observaciones: v.observaciones || undefined,
      })
      .subscribe({
        next: () => {
          this.guardandoFirma.set(false);
          this.mostrarFormPresencial.set(false);
          this.formPresencial.patchValue({ tituloDocumento: '', observaciones: '' });
          this.snackBar.open('Documento presencial archivado en dossier.', 'OK', { duration: 3000 });
          this.buscarDossiers();
        },
        error: () => {
          this.guardandoFirma.set(false);
          this.snackBar.open('Error al registrar el documento presencial.', 'Cerrar', { duration: 3000 });
        },
      });
  }

  marcarEstadoDocumento(doc: EvidenciaFirmaCliente, estado: EstadoLegalDocumento): void {
    if (doc.fuente !== 'registro_legal') {
      return;
    }
    this.legalesService.actualizarEstadoDocumento(doc.id, estado).subscribe({
      next: () => {
        this.snackBar.open(`Estado actualizado a ${estado.toUpperCase()}.`, 'OK', { duration: 2500 });
        this.buscarDossiers();
      },
      error: () => this.snackBar.open('No se pudo actualizar el estado legal.', 'Cerrar', { duration: 3000 }),
    });
  }

  descargarActaGarantia(cli: DossierLegalClienteDto, doc: EvidenciaFirmaCliente): void {
    generateActaGarantiaPDF({
      proyectoTitulo: doc.proyectoTitulo || doc.tituloDocumento,
      clienteNombre: cli.nombre,
      clienteCuit: cli.cuitDni || 'Sin informar',
      fechaEntrega: doc.fechaFirma || undefined,
      garantiaDias: doc.garantiaDias || 30,
    });
  }

  seleccionarPlantilla(tpl: PlantillaLegal): void {
    this.plantillaActivaId.set(tpl.id);
    this.formPlantilla.patchValue({
      id: tpl.id,
      codigo: tpl.codigo,
      titulo: tpl.titulo,
      categoria: tpl.categoria,
      version: tpl.version,
      vigente: tpl.vigente,
      contenidoMarkdown: tpl.contenidoMarkdown,
      notasInternas: tpl.notasInternas || '',
    });
  }

  nuevaPlantilla(): void {
    this.plantillaActivaId.set(null);
    this.formPlantilla.reset({
      id: '',
      codigo: 'ANEXO_LEGAL',
      titulo: '',
      categoria: 'contrato',
      version: 'v1.0',
      vigente: true,
      contenidoMarkdown: '',
      notasInternas: '',
    });
  }

  guardarPlantilla(): void {
    if (this.formPlantilla.invalid) {
      this.formPlantilla.markAllAsTouched();
      return;
    }

    const v = this.formPlantilla.value;
    this.guardandoPlantilla.set(true);
    this.legalesService
      .guardarPlantilla({
        id: v.id || undefined,
        codigo: v.codigo || 'DOC_LEGAL',
        titulo: v.titulo || 'Documento Legal',
        categoria: (v.categoria || 'contrato') as CategoriaPlantillaLegal,
        version: v.version || 'v1.0',
        vigente: v.vigente !== false,
        contenidoMarkdown: v.contenidoMarkdown || '',
        notasInternas: v.notasInternas || '',
      })
      .subscribe({
        next: (guardada) => {
          this.guardandoPlantilla.set(false);
          this.plantillaActivaId.set(guardada.id);
          this.snackBar.open('Plantilla vigente guardada y publicada para las áreas.', 'OK', { duration: 2800 });
        },
        error: () => {
          this.guardandoPlantilla.set(false);
          this.snackBar.open('Error al guardar la plantilla legal.', 'Cerrar', { duration: 3200 });
        },
      });
  }

  insertarVariable(variable: string): void {
    const actual = this.formPlantilla.value.contenidoMarkdown || '';
    const separador = actual.endsWith(' ') || actual.endsWith('\n') || !actual ? '' : ' ';
    this.formPlantilla.patchValue({
      contenidoMarkdown: `${actual}${separador}{{${variable}}}`,
    });
  }

  previsualizarPdfPlantilla(): void {
    const v = this.formPlantilla.value;
    if (!v.titulo || !v.contenidoMarkdown) {
      this.snackBar.open('Completá título y texto antes de generar la vista previa PDF.', 'Cerrar', {
        duration: 2800,
      });
      return;
    }

    const tplTemp: PlantillaLegal = {
      id: v.id || 'preview',
      codigo: (v.codigo || 'DOC_LEGAL').toUpperCase(),
      titulo: v.titulo,
      categoria: (v.categoria || 'contrato') as CategoriaPlantillaLegal,
      version: v.version || 'v1.0',
      vigente: v.vigente !== false,
      contenidoMarkdown: v.contenidoMarkdown,
    };

    const clienteDemo = {
      name: 'Cliente Demo S.R.L.',
      company: 'Cliente Demo',
      taxId: '30-00000000-0',
      email: 'cliente@ejemplo.com',
      phone: '',
      address: 'Domicilio Constituido',
    };

    const varsDemo: Record<string, string | number> = {
      CLIENTE_NOMBRE: clienteDemo.name,
      CLIENTE_CUIT: clienteDemo.taxId,
      PROYECTO_TITULO: 'Sistema Demo WolfTeI',
      GARANTIA_DIAS: 30,
      COLABORADOR_NOMBRE: 'Colaborador WolfTeI',
      COLABORADOR_DNI: '00.000.000',
      DEPARTAMENTO_NOMBRE: 'Desarrollo y Soporte',
      AREA_NOMBRE: 'Programación y Pruebas (QA)',
      PROVEEDOR_INFRA: 'Hostinger / Cloudflare',
      CUENTA_INFRA: 'Cuenta del cliente',
      DOMINIO: 'app.ejemplo.com.ar',
      FECHA_ENTREGA: new Date().toLocaleDateString('es-AR'),
      FECHA_ACTUAL: new Date().toLocaleDateString('es-AR'),
    };

    let generado: { doc: import('jspdf').default; filename: string };
    if (tplTemp.codigo === 'CONTRATO_MARCO') {
      generado = buildContractPdfDocument(clienteDemo, { title: 'Sistema Demo WolfTeI', warrantyDays: 30 } as any, tplTemp);
    } else if (tplTemp.codigo === 'NDA') {
      generado = buildNdaPdfDocument(clienteDemo, { title: 'Sistema Demo WolfTeI' } as any, tplTemp);
    } else if (tplTemp.codigo === 'ACTA_GARANTIA') {
      generado = buildActaGarantiaPdfDocument(
        { proyectoTitulo: 'Sistema Demo WolfTeI', clienteNombre: clienteDemo.name, clienteCuit: clienteDemo.taxId },
        tplTemp
      );
    } else {
      generado = buildPlantillaGeneralPdfDocument(tplTemp, varsDemo);
    }

    this.dialog.open(LegalPreviewDialogComponent, {
      width: '920px',
      maxWidth: '95vw',
      panelClass: 'custom-dark-dialog',
      data: {
        titulo: tplTemp.titulo,
        codigo: tplTemp.codigo,
        version: tplTemp.version,
        filename: generado.filename,
        doc: generado.doc,
        textoInterpolado: interpolarVariablesLegales(tplTemp.contenidoMarkdown, varsDemo),
      },
    });
  }

  etiquetaAreasConsumidoras(cat: CategoriaPlantillaLegal | string): string {
    switch (cat) {
      case 'contrato':
      case 'nda':
        return 'Usado en: Ventas, Clientes y Desarrollo';
      case 'garantia':
      case 'mantenimiento':
        return 'Usado en: Entregas, Soporte e Histórico';
      case 'empleado':
      case 'desvinculacion':
      case 'capacitacion':
        return 'Usado en: RRHH (Selección, Liquidación y Capacitación)';
      case 'estatuto':
      case 'politica':
        return 'Uso transversal: Dirección y Legales';
      default:
        return 'Uso transversal';
    }
  }
}
