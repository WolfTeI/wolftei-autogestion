import { Component, inject, NgZone, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  AppsStoresService,
  AppStoreItem,
  PlataformaApp,
  ModeloMonetizacion,
  EstadoApp,
  StoreMetadataPayload,
} from '../../../../service/apps-stores.service';
import {
  fusionarMetricasDetalladas,
  MetricasDetalladasApp,
} from '../../../../utils/store-metrics.sanitizer';

export interface RegistrarAppDialogData {
  app?: AppStoreItem;
  prefill?: StoreMetadataPayload;
  catalogoApps?: AppStoreItem[];
}

@Component({
  selector: 'app-registrar-app-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './registrar-app-dialog.component.html',
  styleUrl: './registrar-app-dialog.component.scss',
})
export class RegistrarAppDialogComponent implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private dialogRef = inject(MatDialogRef<RegistrarAppDialogComponent>);
  private appsStoresService = inject(AppsStoresService);
  private snackBar = inject(MatSnackBar);
  private ngZone = inject(NgZone);
  data = inject<RegistrarAppDialogData>(MAT_DIALOG_DATA, { optional: true });

  guardando = signal<boolean>(false);
  importandoLink = signal<boolean>(false);
  mostrarPegadoManual = signal<boolean>(false);
  metricasDetalladas = signal<MetricasDetalladasApp | undefined>(undefined);
  jsonManual = '';

  form!: FormGroup;
  esEdicion = false;
  private appDestinoId?: string;
  private unlistenExtension?: () => void;

  plataformas: { value: PlataformaApp; label: string; icon: string }[] = [
    { value: 'google_play', label: 'Google Play Store (Android)', icon: 'android' },
    { value: 'microsoft_store', label: 'Microsoft Store (Windows)', icon: 'laptop_windows' },
    { value: 'web_app', label: 'Web App / SaaS PWA', icon: 'language' },
    { value: 'otra', label: 'Otra Tienda / Repositorio', icon: 'apps' },
  ];

  modelosMonetizacion: { value: ModeloMonetizacion; label: string }[] = [
    { value: 'gratis', label: 'Gratuita (Open / Lead magnet)' },
    { value: 'freemium', label: 'Freemium (Base gratis + upgrades)' },
    { value: 'pago', label: 'Pago Único (Compra de licencia)' },
    { value: 'suscripcion', label: 'Suscripción Recurrente (SaaS / MRR)' },
    { value: 'anuncios', label: 'Publicidad (AdMob / Monetización in-app)' },
  ];

  estados: { value: EstadoApp; label: string }[] = [
    { value: 'publicada', label: 'Publicada / Activa' },
    { value: 'en_revision', label: 'En Revisión por la Tienda' },
    { value: 'borrador', label: 'En Preparación / Borrador' },
    { value: 'descontinuada', label: 'Descontinuada / Retirada' },
  ];

  ngOnInit(): void {
    const app = this.data?.app;
    this.esEdicion = !!app?.id;
    this.appDestinoId = app?.id;
    this.metricasDetalladas.set(app?.metricasDetalladas);

    this.form = this.fb.group({
      nombre: [app?.nombre || '', [Validators.required, Validators.maxLength(160)]],
      plataforma: [app?.plataforma || 'google_play', [Validators.required]],
      paqueteId: [app?.paqueteId || '', [Validators.maxLength(120)]],
      urlTienda: [app?.urlTienda || ''],
      iconoUrl: [app?.iconoUrl || ''],
      version: [app?.version || '1.0.0', [Validators.required]],
      modeloMonetizacion: [app?.modeloMonetizacion || 'gratis', [Validators.required]],
      precio: [app?.precio ?? 0, [Validators.min(0)]],
      currency: [app?.currency || 'USD', [Validators.required]],
      descargasTotales: [app?.descargasTotales ?? 0, [Validators.min(0)]],
      usuariosActivosMes: [app?.usuariosActivosMes ?? 0, [Validators.min(0)]],
      calificacionPromedio: [app?.calificacionPromedio ?? 5.0, [Validators.min(0), Validators.max(5)]],
      totalResenas: [app?.totalResenas ?? 0, [Validators.min(0)]],
      ingresoMensualEstimado: [app?.ingresoMensualEstimado ?? 0, [Validators.min(0)]],
      monedaIngreso: [app?.monedaIngreso || 'USD', [Validators.required]],
      estado: [app?.estado || 'publicada', [Validators.required]],
      fechaLanzamiento: [app?.fechaLanzamiento || new Date().toISOString().slice(0, 10)],
      notasEstrategicas: [app?.notasEstrategicas || ''],
    });

    if (this.data?.prefill) {
      this.aplicarMetadatos(this.data.prefill, 'Datos recibidos desde la extensión de Chrome.');
    }

    this.inicializarPuenteExtension();
  }

  ngOnDestroy(): void {
    this.unlistenExtension?.();
  }

  private async inicializarPuenteExtension(): Promise<void> {
    if (!this.esEdicion && !this.data?.prefill) {
      const pendiente = await this.appsStoresService.consumeLastExtensionPayload();
      if (pendiente) {
        this.aplicarMetadatos(pendiente, 'Se cargaron los últimos datos enviados desde Chrome.');
      }
    }

    this.unlistenExtension = await this.appsStoresService.listenExtensionPayload((payload) => {
      this.ngZone.run(() => {
        this.aplicarMetadatos(payload, '¡Datos actualizados en vivo desde la extensión de Chrome!');
      });
    });
  }

  /**
   * Consulta la ficha pública de la tienda en Rust (Play Store / Microsoft Store) al pegar la URL.
   */
  async importarDesdeLink(): Promise<void> {
    const url = (this.form.get('urlTienda')?.value || '').trim();
    if (!url) {
      this.snackBar.open('Pegá primero la URL de Google Play o Microsoft Store.', 'Cerrar', {
        duration: 3000,
      });
      return;
    }

    this.importandoLink.set(true);
    try {
      const meta = await this.appsStoresService.fetchStoreMetadata(url);
      this.aplicarMetadatos(
        meta,
        'Datos públicos importados. Completá MAU/MRR manualmente o con la extensión de Chrome.'
      );
    } catch (err: any) {
      this.snackBar.open(err?.message || 'No se pudo importar desde el link.', 'Cerrar', {
        duration: 5000,
      });
    } finally {
      this.importandoLink.set(false);
    }
  }

  /**
   * Lee del portapapeles el JSON copiado desde la extensión de Chrome o abre el cuadro manual.
   */
  async pegarDesdeExtension(): Promise<void> {
    try {
      const texto = await navigator.clipboard.readText();
      if (texto && texto.trim().startsWith('{')) {
        const meta = this.appsStoresService.parseExtensionJson(texto);
        this.aplicarMetadatos(meta, 'Métricas importadas desde el portapapeles de la extensión.');
        this.mostrarPegadoManual.set(false);
        return;
      }
    } catch {
      // Si el entorno bloquea lectura automática del portapapeles, mostramos el cuadro manual
    }
    this.mostrarPegadoManual.update((v) => !v);
  }

  aplicarJsonManual(): void {
    try {
      const meta = this.appsStoresService.parseExtensionJson(this.jsonManual);
      this.aplicarMetadatos(meta, 'Datos de la extensión aplicados correctamente.');
      this.jsonManual = '';
      this.mostrarPegadoManual.set(false);
    } catch (err: any) {
      this.snackBar.open(err?.message || 'El texto no es un JSON válido de la extensión.', 'Cerrar', {
        duration: 4000,
      });
    }
  }

  /**
   * Fusiona los metadatos obtenidos (link o extensión) sobre el formulario sin pisar
   * valores ya cargados. Si detecta que el ID ya existe en catálogo, cambia automáticamente a edición.
   */
  private aplicarMetadatos(meta: StoreMetadataPayload, mensajeOk: string): void {
    // Si estamos en modo creación pero el payload coincide con una app existente, promovemos a edición
    let mensajeFinal = mensajeOk;
    if (!this.appDestinoId && this.data?.catalogoApps?.length) {
      const existente = this.appsStoresService.buscarAppExistente(this.data.catalogoApps, meta);
      if (existente?.id) {
        this.esEdicion = true;
        this.appDestinoId = existente.id;
        this.metricasDetalladas.set(
          fusionarMetricasDetalladas(existente.metricasDetalladas, this.metricasDetalladas())
        );
        this.form.patchValue({
          nombre: existente.nombre,
          plataforma: existente.plataforma,
          paqueteId: existente.paqueteId || '',
          urlTienda: existente.urlTienda || '',
          iconoUrl: existente.iconoUrl || '',
          version: existente.version || '1.0.0',
          modeloMonetizacion: existente.modeloMonetizacion,
          precio: existente.precio,
          currency: existente.currency,
          descargasTotales: existente.descargasTotales,
          usuariosActivosMes: existente.usuariosActivosMes,
          calificacionPromedio: existente.calificacionPromedio,
          totalResenas: existente.totalResenas,
          ingresoMensualEstimado: existente.ingresoMensualEstimado,
          monedaIngreso: existente.monedaIngreso,
          estado: existente.estado,
          fechaLanzamiento: existente.fechaLanzamiento || '',
          notasEstrategicas: existente.notasEstrategicas || '',
        });
        mensajeFinal = `App existente detectada (${existente.nombre}): se actualizará sin duplicar.`;
      }
    }

    const patch: Record<string, any> = {};

    const asignarSiDefinido = (campo: string, valor: unknown, soloSiMayorCero = false) => {
      if (valor === undefined || valor === null || valor === '') return;
      if (soloSiMayorCero && typeof valor === 'number' && valor === 0) {
        const actual = Number(this.form.get(campo)?.value) || 0;
        if (actual > 0) return;
      }
      patch[campo] = valor;
    };

    asignarSiDefinido('nombre', meta.nombre);
    asignarSiDefinido('plataforma', meta.plataforma);
    asignarSiDefinido('paqueteId', meta.paqueteId);
    asignarSiDefinido('urlTienda', meta.urlTienda);
    asignarSiDefinido('iconoUrl', meta.iconoUrl);
    asignarSiDefinido('version', meta.version);
    asignarSiDefinido('modeloMonetizacion', meta.modeloMonetizacion);
    asignarSiDefinido('precio', meta.precio);
    asignarSiDefinido('currency', meta.currency);
    asignarSiDefinido('descargasTotales', meta.descargasTotales, true);
    asignarSiDefinido('usuariosActivosMes', meta.usuariosActivosMes, true);
    asignarSiDefinido('calificacionPromedio', meta.calificacionPromedio);
    asignarSiDefinido('totalResenas', meta.totalResenas, true);
    asignarSiDefinido('ingresoMensualEstimado', meta.ingresoMensualEstimado, true);
    asignarSiDefinido('monedaIngreso', meta.monedaIngreso);
    asignarSiDefinido('estado', meta.estado);
    asignarSiDefinido('fechaLanzamiento', meta.fechaLanzamiento);

    let actualizoDetalladas = false;
    if (meta.metricasDetalladas) {
      const fusionadas = fusionarMetricasDetalladas(
        this.metricasDetalladas(),
        meta.metricasDetalladas
      );
      if (fusionadas) {
        this.metricasDetalladas.set(fusionadas);
        actualizoDetalladas = true;
      }
    }

    if (Object.keys(patch).length > 0 || actualizoDetalladas) {
      if (Object.keys(patch).length > 0) {
        this.form.patchValue(patch);
        this.form.updateValueAndValidity();
      }
      if (this.form.invalid) {
        this.form.markAllAsTouched();
      }
      this.snackBar.open(`✅ ${mensajeFinal}`, 'Cerrar', { duration: 4000 });
    } else {
      this.snackBar.open('No se detectaron nuevos datos para completar.', 'Cerrar', {
        duration: 3000,
      });
    }
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    const formVal = this.form.value;

    // Evitar duplicados si el usuario tipeó/importó un paqueteId ya existente en el catálogo
    let idActualizar = this.appDestinoId;
    let detalle = this.metricasDetalladas();
    if (!idActualizar && this.data?.catalogoApps?.length) {
      const coincidente = this.appsStoresService.buscarAppExistente(this.data.catalogoApps, formVal);
      if (coincidente?.id) {
        idActualizar = coincidente.id;
        detalle = fusionarMetricasDetalladas(coincidente.metricasDetalladas, detalle);
      }
    }

    const appData = {
      ...formVal,
      precio: Number(formVal.precio) || 0,
      descargasTotales: Number(formVal.descargasTotales) || 0,
      usuariosActivosMes: Number(formVal.usuariosActivosMes) || 0,
      calificacionPromedio: Number(formVal.calificacionPromedio) || 0,
      totalResenas: Number(formVal.totalResenas) || 0,
      ingresoMensualEstimado: Number(formVal.ingresoMensualEstimado) || 0,
      ...(detalle ? { metricasDetalladas: detalle } : {}),
    };

    if (idActualizar) {
      this.appsStoresService.actualizarApp(idActualizar, appData).subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('📱 Métricas de la aplicación actualizadas con éxito.', 'Cerrar', {
            duration: 3000,
          });
          this.dialogRef.close(true);
        },
        error: (err) => {
          console.error(err);
          this.guardando.set(false);
          this.snackBar.open('Error al actualizar la aplicación.', 'Cerrar', { duration: 3500 });
        },
      });
    } else {
      this.appsStoresService.crearApp(appData).subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('🚀 Aplicación registrada en el catálogo oficial.', 'Cerrar', {
            duration: 3000,
          });
          this.dialogRef.close(true);
        },
        error: (err) => {
          console.error(err);
          this.guardando.set(false);
          this.snackBar.open('Error al registrar la aplicación.', 'Cerrar', { duration: 3500 });
        },
      });
    }
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }
}
