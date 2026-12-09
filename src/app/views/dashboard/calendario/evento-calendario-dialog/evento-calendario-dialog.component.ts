import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../../../service/auth.service';
import {
  CalendarioService,
  CategoriaEventoPropio,
  EventoPropioCalendario,
} from '../../../../service/calendario.service';
import {
  AmbitoEvento,
  CATEGORIAS_PERSONALES,
  CATEGORIAS_PROYECTO,
  formatearFechaLocal,
  resolverAmbitoEvento,
} from '../../../../core/agenda/agenda-modelo.util';

export interface ProyectoContextoAgenda {
  id: string;
  title: string;
  clientId?: string;
  clientName?: string;
}

export interface EventoCalendarioDialogData {
  fechaInicial?: string;
  evento?: EventoPropioCalendario;
  proyecto?: ProyectoContextoAgenda;
}

/**
 * Modal contextual para agendar o editar eventos:
 * - Dentro de un Proyecto -> crea citas/entregas asociadas al proyecto/cliente.
 * - Desde el Calendario -> crea eventos personales privados (con opción global solo para rol superior).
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
    MatCheckboxModule,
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
  authService = inject(AuthService);
  private snackBar = inject(MatSnackBar);
  data = inject<EventoCalendarioDialogData>(MAT_DIALOG_DATA, { optional: true });

  form!: FormGroup;
  esEdicion = false;
  esContextoProyecto = false;
  puedePublicarGlobal = false;
  guardando = signal<boolean>(false);

  categorias: ReadonlyArray<{ value: CategoriaEventoPropio; label: string; icon: string }> =
    CATEGORIAS_PERSONALES;

  ngOnInit(): void {
    const ev = this.data?.evento;
    this.esEdicion = !!ev?.id;

    const ambitoInicial: AmbitoEvento = this.data?.proyecto
      ? 'proyecto'
      : ev
        ? resolverAmbitoEvento(ev)
        : 'personal';

    this.esContextoProyecto = ambitoInicial === 'proyecto';
    this.puedePublicarGlobal =
      !this.esContextoProyecto && this.authService.tienePermiso('calendario:publicar_global');

    this.categorias = this.esContextoProyecto ? CATEGORIAS_PROYECTO : CATEGORIAS_PERSONALES;
    const categoriaDefault: CategoriaEventoPropio = this.esContextoProyecto
      ? 'cita_cliente'
      : 'reunion';

    this.form = this.fb.group({
      titulo: [ev?.titulo || '', [Validators.required, Validators.maxLength(120)]],
      fecha: [
        ev?.fecha || this.data?.fechaInicial || formatearFechaLocal(new Date()),
        [Validators.required],
      ],
      hora: [ev?.hora || ''],
      categoria: [ev?.categoria || categoriaDefault, [Validators.required]],
      descripcion: [ev?.descripcion || '', [Validators.maxLength(400)]],
      esGlobal: [ambitoInicial === 'global'],
    });
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    const val = this.form.value;

    const ambitoFinal: AmbitoEvento = this.esContextoProyecto
      ? 'proyecto'
      : val.esGlobal && this.puedePublicarGlobal
        ? 'global'
        : 'personal';

    const payload: Partial<EventoPropioCalendario> = {
      titulo: val.titulo,
      fecha: val.fecha,
      hora: val.hora,
      categoria: val.categoria,
      descripcion: val.descripcion,
      ambito: ambitoFinal,
      bloqueaAgenda: val.categoria === 'bloqueo_ocupado',
      origenContexto: this.esContextoProyecto ? 'detalle_proyecto' : 'calendario_usuario',
      ...(this.data?.proyecto
        ? {
            proyectoId: this.data.proyecto.id,
            proyectoTitulo: this.data.proyecto.title,
            clienteId: this.data.proyecto.clientId,
            clienteNombre: this.data.proyecto.clientName,
          }
        : {}),
    };

    if (this.esEdicion && this.data?.evento?.id) {
      this.calendarioService.actualizarEvento(this.data.evento.id, payload).subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('📅 Agenda actualizada.', '', { duration: 3000 });
          this.dialogRef.close(true);
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('Ocurrió un error al actualizar el evento.', 'Cerrar', {
            duration: 3500,
          });
        },
      });
    } else {
      this.calendarioService.crearEvento(payload as Omit<EventoPropioCalendario, 'id'>).subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('📅 Evento agendado correctamente.', '', { duration: 3000 });
          this.dialogRef.close(true);
        },
        error: () => {
          this.guardando.set(false);
          this.snackBar.open('Ocurrió un error al guardar el evento.', 'Cerrar', {
            duration: 3500,
          });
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
