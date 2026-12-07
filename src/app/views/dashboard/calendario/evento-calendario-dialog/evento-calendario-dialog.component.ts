import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  CalendarioService,
  CategoriaEventoPropio,
  EventoPropioCalendario,
} from '../../../../service/calendario.service';

export interface EventoCalendarioDialogData {
  fechaInicial?: string;
  evento?: EventoPropioCalendario;
}

/**
 * Modal compacto para agendar o editar eventos, reuniones, recordatorios o feriados
 * adicionales dentro de la agenda cerrada de WolfTeI.
 */
@Component({
  selector: 'app-evento-calendario-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './evento-calendario-dialog.component.html',
  styleUrl: './evento-calendario-dialog.component.scss',
})
export class EventoCalendarioDialogComponent implements OnInit {
  private fb = inject(FormBuilder);
  private dialogRef = inject(MatDialogRef<EventoCalendarioDialogComponent>);
  private calendarioService = inject(CalendarioService);
  private snackBar = inject(MatSnackBar);
  data = inject<EventoCalendarioDialogData>(MAT_DIALOG_DATA, { optional: true });

  form!: FormGroup;
  esEdicion = false;
  guardando = signal<boolean>(false);

  categorias: { value: CategoriaEventoPropio; label: string; icon: string }[] = [
    { value: 'reunion', label: 'Reunión / Call', icon: 'groups' },
    { value: 'recordatorio', label: 'Recordatorio / Vencimiento', icon: 'alarm' },
    { value: 'festividad', label: 'Festividad / Fecha Comercial', icon: 'celebration' },
    { value: 'puente_extra', label: 'Feriado / Día No Laborable', icon: 'event_busy' },
  ];

  ngOnInit(): void {
    const ev = this.data?.evento;
    this.esEdicion = !!ev?.id;

    this.form = this.fb.group({
      titulo: [ev?.titulo || '', [Validators.required, Validators.maxLength(120)]],
      fecha: [
        ev?.fecha || this.data?.fechaInicial || new Date().toISOString().slice(0, 10),
        [Validators.required],
      ],
      hora: [ev?.hora || ''],
      categoria: [ev?.categoria || 'reunion', [Validators.required]],
      descripcion: [ev?.descripcion || '', [Validators.maxLength(400)]],
    });
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    const val = this.form.value;

    if (this.esEdicion && this.data?.evento?.id) {
      this.calendarioService.actualizarEvento(this.data.evento.id, val).subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('📅 Evento actualizado en la agenda WolfTeI.', '', { duration: 3000 });
          this.dialogRef.close(true);
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('Ocurrió un error al actualizar el evento.', 'Cerrar', { duration: 3500 });
        },
      });
    } else {
      this.calendarioService.crearEvento(val).subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('📅 Evento agendado en el calendario.', '', { duration: 3000 });
          this.dialogRef.close(true);
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('Ocurrió un error al guardar el evento.', 'Cerrar', { duration: 3500 });
        },
      });
    }
  }

  eliminar(): void {
    const id = this.data?.evento?.id;
    if (!id) return;
    if (!window.confirm(`¿Eliminar el evento "${this.data?.evento?.titulo}"?`)) return;

    this.guardando.set(true);
    this.calendarioService.eliminarEvento(id).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open('Evento eliminado.', '', { duration: 2500 });
        this.dialogRef.close(true);
      },
      error: () => {
        this.guardando.set(false);
        this.snackBar.open('No se pudo eliminar el evento.', 'Cerrar', { duration: 3500 });
      },
    });
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }
}
