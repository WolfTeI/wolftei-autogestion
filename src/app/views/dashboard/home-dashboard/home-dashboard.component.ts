import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { ContactoService } from '../../../service/contacto.service';
import { ClientesService, Cliente } from '../../../service/clientes.service';
import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { PropuestasService, Propuesta } from '../../../service/propuestas.service';
import { PagosService, Pago } from '../../../service/pagos.service';
import { GastosService, Gasto } from '../../../service/gastos.service';
import { FlujoService, SolicitudEstimacion } from '../../../service/flujo.service';
import {
  calcularPulsoEjecutivo,
  PulsoEjecutivo,
} from '../../../core/direccion/pulso-ejecutivo.util';

/**
 * Torre de Control Global de WolfTeI (`/dashboard` — Resumen Ejecutivo fuera de Dirección).
 * Brinda lectura en vivo de caja real (cobrado, egresos y saldos), embudo completo
 * desde Ventas ↔ Arquitectura hasta Entrega, radar de cuellos de botella y semáforos departamentales.
 */
@Component({
  selector: 'app-home-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    RouterModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    MatSnackBarModule,
  ],
  templateUrl: './home-dashboard.component.html',
  styleUrl: './home-dashboard.component.scss',
})
export class HomeDashboardComponent {
  private contactoService = inject(ContactoService);
  private clientesService = inject(ClientesService);
  private proyectosService = inject(ProyectosService);
  private propuestasService = inject(PropuestasService);
  private pagosService = inject(PagosService);
  private gastosService = inject(GastosService);
  private flujoService = inject(FlujoService);
  private snackBar = inject(MatSnackBar);

  cargando = signal<boolean>(false);
  propuestas = toSignal(this.propuestasService.listenPropuestas().pipe(catchError(() => of([] as Propuesta[]))), {
    initialValue: [] as Propuesta[],
  });
  proyectos = toSignal(this.proyectosService.listenProyectos().pipe(catchError(() => of([] as Proyecto[]))), {
    initialValue: [] as Proyecto[],
  });
  clientes = toSignal(this.clientesService.listenClientes().pipe(catchError(() => of([] as Cliente[]))), {
    initialValue: [] as Cliente[],
  });
  pagos = toSignal(this.pagosService.listenPagos().pipe(catchError(() => of([] as Pago[]))), {
    initialValue: [] as Pago[],
  });
  gastos = toSignal(this.gastosService.listenGastos().pipe(catchError(() => of([] as Gasto[]))), {
    initialValue: [] as Gasto[],
  });
  estimaciones = toSignal(
    this.flujoService.listenEstimaciones().pipe(catchError(() => of([] as SolicitudEstimacion[]))),
    { initialValue: [] as SolicitudEstimacion[] }
  );
  mensajes = toSignal(this.contactoService.listenMessages().pipe(catchError(() => of([] as unknown[]))), {
    initialValue: [] as unknown[],
  });

  readonly pulso = computed<PulsoEjecutivo>(() =>
    calcularPulsoEjecutivo({
      propuestas: this.propuestas(),
      proyectos: this.proyectos(),
      pagos: this.pagos(),
      gastos: this.gastos(),
      estimaciones: this.estimaciones(),
      mensajes: this.mensajes(),
    })
  );

  /** Exporta la cartera de propuestas y montos en formato CSV compatible con Excel. */
  exportarCSV(): void {
    const lista = this.propuestas();
    if (lista.length === 0) {
      this.snackBar.open('No hay propuestas para exportar.', 'Cerrar', { duration: 3000 });
      return;
    }

    const headers = ['Fecha Emision', 'Cliente', 'Titulo Proyecto', 'Estado', 'Moneda', 'Monto Inversion', 'Anticipo 50%', 'Token'];
    const rows = lista.map((p) => {
      const fecha = p.createdAt ? new Date(p.createdAt).toLocaleDateString('es-AR') : '-';
      const cliente = `"${(p.clientPreviewName || '').replace(/"/g, '""')}"`;
      const titulo = `"${(p.title || '').replace(/"/g, '""')}"`;
      const estado = p.status || 'borrador';
      const moneda = p.currency || 'USD';
      const monto = p.totalAmount || 0;
      const anticipo = Math.ceil(monto / 2);
      const token = p.token || '-';
      return [fecha, cliente, titulo, estado, moneda, monto, anticipo, token].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WolfTeI_Balance_Ejecutivo_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    this.snackBar.open('📊 Archivo CSV exportado con éxito.', '', { duration: 3000 });
  }
}
