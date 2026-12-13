import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { FlujoService } from '../../../service/flujo.service';

/**
 * Aduana de Soporte Técnico (`DES_IMP`).
 * Consulta el manual operativo y garantía del proyecto del cliente para decidir entre:
 * 1) Resolver duda de uso con documentación,
 * 2) Derivar Bug cubierto a Programación, o
 * 3) Derivar requerimiento nuevo a Ventas.
 */
@Component({
  selector: 'app-aduana-soporte',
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
  templateUrl: './aduana-soporte.component.html',
  styleUrl: './aduana-soporte.component.scss',
})
export class AduanaSoporteComponent implements OnInit {
  private proyectosService = inject(ProyectosService);
  private flujoService = inject(FlujoService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  proyectos = signal<Proyecto[]>([]);
  proyectoIdSel = signal<string>('');
  enviando = signal<boolean>(false);

  readonly proyectoActivo = computed<any>(() =>
    this.proyectos().find((p) => p.id === this.proyectoIdSel()) ?? null
  );

  readonly estadoGarantia = computed(() => {
    const p = this.proyectoActivo();
    if (!p) return { vigente: false, detalle: 'Sin proyecto seleccionado' };
    const fechaBase = p.actaGarantiaFecha || p.endDate;
    if (!fechaBase) {
      return {
        vigente: true,
        detalle: p.status === 'entregado' ? 'Entregado (en período de garantía)' : 'Proyecto en curso',
      };
    }
    const dias = Math.floor((Date.now() - new Date(fechaBase).getTime()) / 86_400_000);
    return dias <= 30
      ? { vigente: true, detalle: `Garantía activa (Día ${Math.max(1, dias)}/30)` }
      : { vigente: false, detalle: `Garantía inicial vencida (${dias} días desde entrega)` };
  });

  formTicket = this.fb.group({
    titulo: ['', [Validators.required, Validators.maxLength(140)]],
    descripcion: ['', [Validators.required, Validators.maxLength(1000)]],
  });

  ngOnInit(): void {
    this.proyectosService
      .listenProyectos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lista) => {
          this.proyectos.set(lista);
          if (lista.length > 0 && !this.proyectoIdSel() && lista[0].id) {
            this.proyectoIdSel.set(lista[0].id);
          }
        },
        error: () => this.proyectos.set([]),
      });
  }

  abrirExpediente(): void {
    if (this.proyectoIdSel()) {
      this.router.navigate(['/dashboard/proyectos', this.proyectoIdSel()]);
    }
  }

  procesarCaso(resolucion: 'uso_resuelto' | 'bug_programacion' | 'mejora_ventas'): void {
    if (!this.proyectoIdSel() || this.formTicket.invalid) {
      this.formTicket.markAllAsTouched();
      return;
    }

    const v = this.formTicket.value;
    this.enviando.set(true);
    this.flujoService
      .derivarTicketSoporte({
        proyectoId: this.proyectoIdSel(),
        titulo: v.titulo || '',
        descripcion: v.descripcion || '',
        resolucion,
      })
      .subscribe({
        next: () => {
          this.enviando.set(false);
          this.formTicket.reset();
          const msg =
            resolucion === 'bug_programacion'
              ? 'Bug enviado directo al tablero de Programación para corrección y re-entrega.'
              : resolucion === 'mejora_ventas'
                ? 'Requerimiento nuevo derivado a Ventas vinculado a este proyecto.'
                : 'Consulta operativa cerrada usando documentación del proyecto.';
          this.snackBar.open(msg, 'OK', { duration: 3500 });
        },
        error: () => {
          this.enviando.set(false);
          this.snackBar.open('No se pudo procesar el caso de soporte.', 'Cerrar', { duration: 3200 });
        },
      });
  }
}
