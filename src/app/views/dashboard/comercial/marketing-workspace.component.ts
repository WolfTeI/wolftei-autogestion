import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { combineLatest, of, Subscription } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { ProyectosService, Proyecto } from '../../../service/proyectos.service';
import { ClientesService, Cliente } from '../../../service/clientes.service';
import { ContactoService, Mail } from '../../../service/contacto.service';
import { PropuestasService, Propuesta } from '../../../service/propuestas.service';
import { Settings, SettingsService } from '../../../service/settings.service';
import { WhatsAppService } from '../../../service/whatsapp.service';
import { MessagesComponent } from '../messages/messages.component';
import { AppsStoresComponent } from '../apps-stores/apps-stores.component';

export interface ResenaMarketing {
  proyectoId: string;
  proyectoTitle: string;
  clientName: string;
  stars: number;
  comment: string;
  fecha: string;
  publicada: boolean;
}

/**
 * Estación operativa de Marketing y Difusión (`COM_MKT`).
 * Reúne reputación (reseñas, estrellas y vitrina pública), campañas/audiencia de clientes,
 * promociones web globales, mensajes entrantes y métricas de Apps & Tiendas.
 */
@Component({
  selector: 'app-marketing-workspace',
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
    MatSlideToggleModule,
    MatSnackBarModule,
    MessagesComponent,
    AppsStoresComponent,
  ],
  templateUrl: './marketing-workspace.component.html',
  styleUrl: './marketing-workspace.component.scss',
})
export class MarketingWorkspaceComponent implements OnInit, OnDestroy {
  private proyectosService = inject(ProyectosService);
  private clientesService = inject(ClientesService);
  private contactoService = inject(ContactoService);
  private propuestasService = inject(PropuestasService);
  private settingsService = inject(SettingsService);
  private whatsappService = inject(WhatsAppService);
  private fb = inject(FormBuilder);
  private snackBar = inject(MatSnackBar);

  private sub?: Subscription;
  private subPromo?: Subscription;

  proyectos = signal<Proyecto[]>([]);
  clientes = signal<Cliente[]>([]);
  mensajes = signal<Mail[]>([]);
  propuestas = signal<Propuesta[]>([]);
  filtroAudiencia = signal<string>('');
  guardandoPromo = signal<boolean>(false);

  formPromo = this.fb.group({
    promoActive: [false],
    discountPercentage: [15, [Validators.required, Validators.min(1), Validators.max(80)]],
    promoEndDate: [''],
  });

  readonly resenas = computed<ResenaMarketing[]>(() => {
    const cliMap = new Map(this.clientes().map((c) => [c.id, c.name]));
    return this.proyectos()
      .filter((p) => p.reviewCompleted && !!p.reviewStars)
      .map((p) => ({
        proyectoId: p.id || '',
        proyectoTitle: p.title,
        clientName: cliMap.get(p.clientId) || p.clientName || 'Cliente WolfTeI',
        stars: p.reviewStars || 5,
        comment: p.reviewComment || 'Calificación sin comentario escrito.',
        fecha: p.updatedAt || p.createdAt || '',
        publicada: !!p.reviewPublicada,
      }));
  });

  readonly promedioEstrellas = computed<number>(() => {
    const items = this.resenas();
    if (items.length === 0) return 5.0;
    const sum = items.reduce((acc, r) => acc + r.stars, 0);
    return Number((sum / items.length).toFixed(1));
  });

  readonly resenasPublicadasCount = computed<number>(
    () => this.resenas().filter((r) => r.publicada).length
  );

  readonly estadisticasCampana = computed(() => {
    const msgs = this.mensajes().length;
    const props = this.propuestas();
    const ganadas = props.filter(
      (p) => p.status === 'aceptado' || p.status === 'en_desarrollo' || p.status === 'finalizado'
    ).length;
    const cincoEstrellas = this.resenas().filter((r) => r.stars === 5).length;
    const tasaCierre = props.length > 0 ? Math.round((ganadas / props.length) * 100) : 0;
    return {
      mensajesWeb: msgs,
      propuestasTotales: props.length,
      ganadas,
      tasaCierre,
      cincoEstrellas,
    };
  });

  readonly audienciaFiltrada = computed<Cliente[]>(() => {
    const q = this.filtroAudiencia().trim().toLowerCase();
    const lista = this.clientes();
    if (!q) return lista;
    return lista.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
    );
  });

  ngOnInit(): void {
    this.sub = combineLatest({
      proyectos: this.proyectosService.listenProyectos().pipe(catchError(() => of([]))),
      clientes: this.clientesService.listenClientes().pipe(catchError(() => of([]))),
      mensajes: this.contactoService.listenMessages().pipe(catchError(() => of([]))),
      propuestas: this.propuestasService.listenPropuestas().pipe(catchError(() => of([]))),
    }).subscribe(({ proyectos, clientes, mensajes, propuestas }) => {
      this.proyectos.set(proyectos);
      this.clientes.set(clientes);
      this.mensajes.set(mensajes);
      this.propuestas.set(propuestas);
    });

    this.settingsService.fetchSettings();
    this.subPromo = this.settingsService.settings$.subscribe((s) => {
      this.formPromo.patchValue(
        {
          promoActive: !!s.promoActive,
          discountPercentage: s.discountPercentage ?? 15,
          promoEndDate: s.promoEndDate || '',
        },
        { emitEvent: false }
      );
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.subPromo?.unsubscribe();
  }

  alternarVitrina(r: ResenaMarketing, publicada: boolean): void {
    this.proyectosService.alternarPublicacionResena(r.proyectoId, publicada).subscribe({
      next: () => {
        this.snackBar.open(
          publicada ? 'Reseña publicada en vitrina wolftei.com.ar.' : 'Reseña quitada de la web pública.',
          'OK',
          { duration: 2800 }
        );
      },
      error: () => {
        this.snackBar.open('No se pudo actualizar la vitrina de reseñas.', 'Cerrar', { duration: 3000 });
      },
    });
  }

  copiarTestimonioSocial(r: ResenaMarketing): void {
    const texto = `"${r.comment}"\n— ${r.clientName} (${r.proyectoTitle}) · ${'⭐'.repeat(r.stars)} (${r.stars}/5)\nhttps://wolftei.com.ar`;
    navigator.clipboard.writeText(texto).then(() => {
      this.snackBar.open('Testimonio formateado para redes copiado al portapapeles.', 'OK', {
        duration: 2500,
      });
    });
  }

  guardarPromocionWeb(): void {
    if (this.formPromo.invalid) return;
    const v = this.formPromo.value;
    const payload: Settings = {
      promoActive: !!v.promoActive,
      discountPercentage: Number(v.discountPercentage) || 15,
      promoEndDate: v.promoEndDate || null,
    };

    this.guardandoPromo.set(true);
    this.settingsService.updateSettings(payload).subscribe({
      next: () => {
        this.guardandoPromo.set(false);
        this.snackBar.open('Promoción web sincronizada en wolftei.com.ar.', 'OK', { duration: 2800 });
      },
      error: () => {
        this.guardandoPromo.set(false);
        this.snackBar.open('Error actualizando promoción global.', 'Cerrar', { duration: 3000 });
      },
    });
  }

  copiarEmailsAudiencia(): void {
    const emails = Array.from(
      new Set(
        this.audienciaFiltrada()
          .map((c) => (c.email || '').trim())
          .filter(Boolean)
      )
    );
    if (emails.length === 0) {
      this.snackBar.open('No hay correos cargados en este segmento.', 'Cerrar', { duration: 2500 });
      return;
    }
    navigator.clipboard.writeText(emails.join(', ')).then(() => {
      this.snackBar.open(`${emails.length} correos copiados para campaña de difusión.`, 'OK', {
        duration: 2800,
      });
    });
  }

  contactarCampanaWhatsApp(cli: Cliente): void {
    if (!cli.phone) {
      this.snackBar.open('Este cliente no tiene teléfono registrado.', 'Cerrar', { duration: 2500 });
      return;
    }
    const msg = `Hola ${cli.name}, te escribimos de WolfTeI para compartirte nuestras novedades y beneficios vigentes para potenciar tu sistema.`;
    this.whatsappService.abrirChat(cli.phone, msg);
  }
}
