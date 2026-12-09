import { Component, inject, Input, OnChanges, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import { FlujoService, RegistroBitacoraProyecto } from '../../../service/flujo.service';

/**
 * Carpeta documental y bitácora de traspasos entre áreas almacenada dentro de cada Proyecto.
 * Permite registrar la Demo con el cliente, pases a Cobro Final y el Manual de Uso para Soporte.
 */
@Component({
  selector: 'app-bitacora-proyecto',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
  ],
  templateUrl: './bitacora-proyecto.component.html',
  styleUrl: './bitacora-proyecto.component.scss',
})
export class BitacoraProyectoComponent implements OnChanges {
  @Input({ required: true }) proyecto!: any;

  private flujoService = inject(FlujoService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);

  guardando = signal<boolean>(false);

  formHito = this.fb.group({
    areaOrigen: ['DES_DEV', [Validators.required]],
    areaDestino: ['ADM_FAC', [Validators.required]],
    tipoMovimiento: ['demo', [Validators.required]],
    titulo: ['', [Validators.required, Validators.maxLength(150)]],
    observaciones: ['', [Validators.required, Validators.maxLength(1200)]],
    linkDemo: [''],
    estadoProyectoResultante: [''],
    manualUso: [''],
  });

  get historial(): RegistroBitacoraProyecto[] {
    return Array.isArray(this.proyecto?.bitacoraDocumentos) ? this.proyecto.bitacoraDocumentos : [];
  }

  ngOnChanges(): void {
    if (this.proyecto?.manualUso && !this.formHito.value.manualUso) {
      this.formHito.patchValue({ manualUso: this.proyecto.manualUso });
    }
    if (this.proyecto?.demoUrl && !this.formHito.value.linkDemo) {
      this.formHito.patchValue({ linkDemo: this.proyecto.demoUrl });
    }
  }

  guardarRegistro(): void {
    if (!this.proyecto?.id || this.formHito.invalid) {
      this.formHito.markAllAsTouched();
      return;
    }

    const v = this.formHito.value;
    this.guardando.set(true);
    this.flujoService
      .registrarHitoBitacora(this.proyecto.id, {
        areaOrigen: v.areaOrigen || 'DES_DEV',
        areaDestino: v.areaDestino || 'PROYECTO',
        tipoMovimiento: v.tipoMovimiento || 'traspaso',
        titulo: v.titulo || 'Nota de Área',
        observaciones: v.observaciones || '',
        linkDemo: v.linkDemo || undefined,
        manualUso: v.manualUso || undefined,
        estadoProyectoResultante: v.estadoProyectoResultante || undefined,
      })
      .subscribe({
        next: (creado) => {
          this.guardando.set(false);
          if (!Array.isArray(this.proyecto.bitacoraDocumentos)) {
            this.proyecto.bitacoraDocumentos = [];
          }
          this.proyecto.bitacoraDocumentos.unshift(creado);
          if (v.manualUso) this.proyecto.manualUso = v.manualUso;
          if (v.linkDemo) this.proyecto.demoUrl = v.linkDemo;
          if (v.estadoProyectoResultante) this.proyecto.status = v.estadoProyectoResultante;

          this.formHito.patchValue({ titulo: '', observaciones: '', estadoProyectoResultante: '' });
          this.snackBar.open('Documentación y traspaso guardados en el proyecto.', 'OK', {
            duration: 3000,
          });
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('No se pudo guardar el registro documental.', 'Cerrar', {
            duration: 3200,
          });
        },
      });
  }
}
