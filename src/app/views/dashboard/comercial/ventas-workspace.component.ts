import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { combineLatest, of, Subscription } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { PropuestasService, Propuesta } from '../../../service/propuestas.service';
import { ClientesService, Cliente } from '../../../service/clientes.service';
import { WhatsAppService } from '../../../service/whatsapp.service';
import { PropuestasComponent } from '../propuestas/propuestas.component';
import { ClientesComponent } from '../clientes/clientes.component';
import { EstimacionesFlujoComponent } from '../flujo/estimaciones-flujo.component';
import { FlujoConfigComponent } from '../flujo/flujo-config.component';

/**
 * Estación operativa de Ventas y Presupuestos (`COM_VTA`).
 * Aporta métricas de conversión, cola prioritaria de seguimiento sobre presupuestos vistos/enviados,
 * relevamiento de necesidades hacia Arquitectura, gestión comercial de propuestas y directorio de clientes.
 */
@Component({
  selector: 'app-ventas-workspace',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    DatePipe,
    RouterLink,
    MatTabsModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    MatSnackBarModule,
    PropuestasComponent,
    ClientesComponent,
    EstimacionesFlujoComponent,
    FlujoConfigComponent,
  ],
  templateUrl: './ventas-workspace.component.html',
  styleUrl: './ventas-workspace.component.scss',
})
export class VentasWorkspaceComponent implements OnInit, OnDestroy {
  private propuestasService = inject(PropuestasService);
  private clientesService = inject(ClientesService);
  private whatsappService = inject(WhatsAppService);
  private router = inject(Router);
  private snackBar = inject(MatSnackBar);

  private sub?: Subscription;

  propuestas = signal<Propuesta[]>([]);
  clientes = signal<Cliente[]>([]);

  readonly enSeguimiento = computed<Propuesta[]>(() =>
    this.propuestas()
      .filter((p) => !p.status || p.status === 'borrador' || p.status === 'enviado' || p.status === 'visto')
      .sort((a, b) => {
        const peso = (s?: string) => (s === 'visto' ? 0 : s === 'enviado' ? 1 : 2);
        return peso(a.status) - peso(b.status);
      })
  );

  readonly cerradas = computed<Propuesta[]>(() =>
    this.propuestas().filter(
      (p) => p.status === 'aceptado' || p.status === 'en_desarrollo' || p.status === 'finalizado'
    )
  );

  readonly vistasSinCierre = computed<number>(
    () => this.propuestas().filter((p) => p.status === 'visto').length
  );

  readonly tasaConversion = computed<number>(() => {
    const total = this.propuestas().length;
    if (total === 0) return 0;
    return Math.round((this.cerradas().length / total) * 100);
  });

  readonly pipelineUSD = computed<number>(() =>
    this.enSeguimiento()
      .filter((p) => p.currency === 'USD')
      .reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0)
  );

  readonly pipelineARS = computed<number>(() =>
    this.enSeguimiento()
      .filter((p) => p.currency === 'ARS')
      .reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0)
  );

  ngOnInit(): void {
    this.sub = combineLatest({
      propuestas: this.propuestasService.listenPropuestas().pipe(catchError(() => of([]))),
      clientes: this.clientesService.listenClientes().pipe(catchError(() => of([]))),
    }).subscribe(({ propuestas, clientes }) => {
      this.propuestas.set(propuestas);
      this.clientes.set(clientes);
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  copiarLinkPresupuesto(p: Propuesta): void {
    if (!p.token) {
      this.snackBar.open('Esta propuesta todavía no tiene enlace público.', 'Cerrar', { duration: 2500 });
      return;
    }
    const url = `https://wolftei.com.ar/propuesta/${p.token}`;
    navigator.clipboard.writeText(url).then(() => {
      this.snackBar.open('Enlace de presupuesto copiado al portapapeles.', 'OK', { duration: 2500 });
    });
  }

  seguimientoWhatsApp(p: Propuesta): void {
    const cli = this.clientes().find(
      (c) => (p.clientId && c.id === p.clientId) || c.name === p.clientPreviewName
    );
    const link = p.token ? `https://wolftei.com.ar/propuesta/${p.token}` : '';
    const msg = `Hola ${p.clientPreviewName}, te escribo de WolfTeI por el presupuesto "${p.title}". ¿Pudiste revisarlo o querés que veamos alguna consulta? ${link}`.trim();
    this.whatsappService.abrirChat(cli?.phone || '', msg);
  }

  abrirPropuesta(p: Propuesta): void {
    if (p.id) {
      this.router.navigate(['/dashboard/propuestas', p.id]);
    }
  }
}
