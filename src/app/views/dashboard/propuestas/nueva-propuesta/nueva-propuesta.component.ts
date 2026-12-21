import { Component, DestroyRef, NgZone, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { RouterLink, Router, ActivatedRoute } from '@angular/router';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  FormArray,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { NuevoClienteDialogComponent } from '../../clientes/nuevo-cliente-dialog/nuevo-cliente-dialog.component';

import { PropuestasService, Propuesta } from '../../../../service/propuestas.service';
import { ClientesService, Cliente } from '../../../../service/clientes.service';
import { CurrencyService, DolarCotizacion } from '../../../../service/currency.service';
import { merge, Observable } from 'rxjs';
import { startWith, map } from 'rxjs/operators';

@Component({
  selector: 'app-nueva-propuesta',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    MatAutocompleteModule,
    MatDialogModule
  ],
  templateUrl: './nueva-propuesta.component.html',
  styleUrl: './nueva-propuesta.component.scss',
})
export class NuevaPropuestaComponent implements OnInit {
  private fb = inject(FormBuilder);
  private propuestasService = inject(PropuestasService);
  private clientesService = inject(ClientesService);
  private currencyService = inject(CurrencyService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  private ngZone = inject(NgZone);

  guardando = false;
  cargandoDatos = false;
  esEdicion = false;
  propuestaId: string | null = null;
  clientes: Cliente[] = [];
  filteredClientes!: Observable<Cliente[]>;
  cotizacionesDolar: DolarCotizacion[] = [];

  readonly PRESETS = [
    {
      id: 'landing',
      label: 'Landing Corporativa',
      icon: 'web',
      title: 'Sitio Web Institucional & Captación de Leads',
      objective: 'Diseño y desarrollo de presencia digital de alto impacto optimizada para SEO, velocidad de carga y conversión de clientes.',
      platform: 'Web',
      techStack: 'Angular v22 Standalone + HTML5 Semántico + SCSS + SSR',
      persistence: 'Google Firestore (Formularios y Contacto)',
      totalAmount: 380,
      currency: 'USD',
      validDays: 15,
      warrantyDays: 30,
      modules: [
        { name: 'Hero Section y Propuesta de Valor', description: 'Impacto visual inicial, copy enfocado en conversión y llamados a la acción claros.', estimatedHours: 6 },
        { name: 'Catálogo de Servicios y Soluciones', description: 'Presentación interactiva de la oferta comercial y diferenciadores técnicos.', estimatedHours: 8 },
        { name: 'Prueba Social y Testimonios', description: 'Bloque de confianza con métricas, opiniones de clientes y certificaciones.', estimatedHours: 5 },
        { name: 'Formulario de Contacto y WhatsApp Directo', description: 'Canal de recepción de consultas conectado a base de datos y apertura nativa de WhatsApp.', estimatedHours: 6 }
      ],
      phases: [
        { label: 'Fase 1: Wireframes, Arquitectura de Información y Copywriting', weeks: '1 semana' },
        { label: 'Fase 2: Maquetado UI, Animaciones y Responsive Multi-dispositivo', weeks: '1 semana' },
        { label: 'Fase 3: Optimización SEO On-Page, Testing y Despliegue en Servidor', weeks: '1 semana' }
      ]
    },
    {
      id: 'webapp',
      label: 'Sistema / Panel Web',
      icon: 'dashboard',
      title: 'Panel de Control y Gestión Operativa a Medida',
      objective: 'Desarrollo de plataforma administrativa en la nube para centralizar la gestión de clientes, presupuestos y procesos en tiempo real.',
      platform: 'WebApp',
      techStack: 'Angular v22 (Signals) + Google Firebase (Firestore/Auth) + Node.js',
      persistence: 'Google Cloud Firestore NoSQL',
      totalAmount: 890,
      currency: 'USD',
      validDays: 15,
      warrantyDays: 30,
      modules: [
        { name: 'Autenticación Segura y Control de Acceso (RBAC)', description: 'Inicio de sesión con Firebase Auth, resguardo de sesiones y roles de usuario.', estimatedHours: 10 },
        { name: 'Gestión Integral de Entidades (CRUD)', description: 'Tablas reactivas de datos con filtros en tiempo real, búsqueda y formularios validados.', estimatedHours: 16 },
        { name: 'Tablero de Control y Métricas en Tiempo Real', description: 'Métricas clave, estados en vivo y sincronización con onSnapshot sin recargas.', estimatedHours: 12 },
        { name: 'Generación y Exportación de Documentos PDF', description: 'Compilación al vuelo de recibos oficiales, cotizaciones y contratos formalizados.', estimatedHours: 10 }
      ],
      phases: [
        { label: 'Fase 1: Modelado de Datos y Políticas de Seguridad', weeks: '1 semana' },
        { label: 'Fase 2: Desarrollo de Módulos Core y Lógica de Negocio', weeks: '2 semanas' },
        { label: 'Fase 3: Reportes, Pruebas de Carga y Capacitación Operativa', weeks: '1 semana' }
      ]
    },
    {
      id: 'desktop',
      label: 'Software Escritorio (Tauri)',
      icon: 'desktop_windows',
      title: 'Aplicación Desktop Nativa de Alto Rendimiento',
      objective: 'Software de escritorio ultraliviano y seguro, con integración profunda al sistema operativo, bajo consumo de recursos y auto-actualizaciones.',
      platform: 'Escritorio (Windows)',
      techStack: 'Tauri v2 (Rust) + Angular + Windows APIs',
      persistence: 'SQLite Local Cifrado / Firestore',
      totalAmount: 1150,
      currency: 'USD',
      validDays: 15,
      warrantyDays: 30,
      modules: [
        { name: 'Núcleo Nativo en Rust con IPC Aislado', description: 'Arquitectura de seguridad OWASP que delimita comandos de sistema y origen web.', estimatedHours: 14 },
        { name: 'Bandeja del Sistema (System Tray) y Segundo Plano', description: 'Ejecución en segundo plano al lado del reloj con menú contextual personalizado.', estimatedHours: 8 },
        { name: 'Notificaciones Push Nativas de Windows', description: 'Alertas emergentes del sistema operativo ante eventos en vivo sin depender del navegador.', estimatedHours: 8 },
        { name: 'Auto-Updater Criptográfico con GitHub Releases', description: 'Comprobación y actualización desatendida con firma digital ED25519.', estimatedHours: 10 }
      ],
      phases: [
        { label: 'Fase 1: Configuración de Entorno Tauri y Capacidades Rust', weeks: '1 semana' },
        { label: 'Fase 2: Implementación de UI Reactiva y Comunicación IPC', weeks: '2 semanas' },
        { label: 'Fase 3: Generación de Instaladores WiX (es-ES) y Pruebas', weeks: '1 semana' }
      ]
    },
    {
      id: 'android',
      label: 'App Móvil Android',
      icon: 'phone_android',
      title: 'Aplicación Móvil Operativa para Android',
      objective: 'Solución móvil ágil enfocada en productividad en campo, consultas rápidas y sincronización offline-first.',
      platform: 'Mobile (Android)',
      techStack: 'Android Nativo / Web Híbrida PWA + Firebase',
      persistence: 'Cache Local IndexedDB + Firestore',
      totalAmount: 950,
      currency: 'USD',
      validDays: 15,
      warrantyDays: 30,
      modules: [
        { name: 'Interfaz Adaptada a Uso Táctil en Campo', description: 'Diseño ergónomico para operaciones con una sola mano y alta visibilidad.', estimatedHours: 12 },
        { name: 'Sincronización Offline y Cola de Acciones', description: 'Capacidad de operar sin conexión a internet y sincronizar al recuperar señal.', estimatedHours: 14 },
        { name: 'Notificaciones Push y Alertas', description: 'Avisos directos en la barra de notificaciones del celular.', estimatedHours: 8 }
      ],
      phases: [
        { label: 'Fase 1: Prototipado UX/UI Móvil y Flujo de Pantallas', weeks: '1 semana' },
        { label: 'Fase 2: Desarrollo Lógico y Persistencia Offline', weeks: '2 semanas' },
        { label: 'Fase 3: Empaquetado APK, Pruebas en Dispositivos y Despliegue', weeks: '1 semana' }
      ]
    },
    {
      id: 'mantenimiento',
      label: 'Abono de Soporte & Seguridad',
      icon: 'security',
      title: 'Servicio Mensual de Soporte Técnico y Ciberseguridad',
      objective: 'Cobertura preventiva mensual de infraestructura, parches de seguridad de librerías, copias de seguridad y bolsa de horas de mejoras.',
      platform: 'Servicio Continuo',
      techStack: 'Monitoreo de Uptime + Auditoría OWASP + Backups Automatizados',
      persistence: 'Backups Periódicos en Cloud Storage',
      totalAmount: 180,
      currency: 'USD',
      validDays: 30,
      warrantyDays: 0,
      modules: [
        { name: 'Monitoreo de Disponibilidad y Seguridad 24/7', description: 'Alertas automáticas de caídas de servidor y verificación de certificados SSL.', estimatedHours: 4 },
        { name: 'Actualización y Parches de Dependencias', description: 'Auditoría mensual de CVEs y actualización de paquetes npm/cargo.', estimatedHours: 4 },
        { name: 'Copias de Seguridad Periódicas de Base de Datos', description: 'Generación y verificación de restaurabilidad de backups semanales.', estimatedHours: 3 },
        { name: 'Bolsa de 4 Horas Mensuales de Ajustes Menores', description: 'Cambios de diseño, textos o nuevos ajustes funcionales solicitados por el cliente.', estimatedHours: 4 }
      ],
      phases: [
        { label: 'Cobertura Mensual Renovable', weeks: '4 semanas' }
      ]
    }
  ];

  aplicarPreset(presetId: string) {
    const p = this.PRESETS.find(item => item.id === presetId);
    if (!p) return;

    this.form.patchValue({
      title: p.title,
      objective: p.objective,
      platform: p.platform,
      techStack: p.techStack,
      persistence: p.persistence,
      totalAmount: p.totalAmount,
      currency: p.currency,
      validDays: p.validDays,
      warrantyDays: p.warrantyDays
    });

    this.modulesArray.clear();
    p.modules.forEach(m => {
      this.modulesArray.push(this.fb.group({
        name: [m.name, Validators.required],
        description: [m.description],
        estimatedHours: [m.estimatedHours, [Validators.required, Validators.min(1)]]
      }));
    });

    this.phasesArray.clear();
    p.phases.forEach(f => {
      this.phasesArray.push(this.fb.group({
        label: [f.label, Validators.required],
        weeks: [f.weeks]
      }));
    });

    this.snackBar.open(`Plantilla "${p.label}" cargada con éxito`, '', { duration: 2500 });
  }

  form: FormGroup = this.fb.group({
    clientId: [null], // Si se selecciona cliente
    clientPreviewName: ['', Validators.required],
    clientPreviewEmail: ['', Validators.email],
    title: ['', Validators.required],
    objective: ['', Validators.required],
    platform: ['WebApp', Validators.required],
    techStack: ['', Validators.required],
    persistence: [''],
    totalAmount: [0, [Validators.required, Validators.min(1)]],
    currency: ['USD', Validators.required],
    exchangeRateType: ['blue'], // oficial, blue, mep, cripto
    discountPercent: [0, [Validators.min(0), Validators.max(100)]], // Descuento a aplicar
    paymentTerms: ['50% anticipo / 50% contra entrega final'],
    validDays: [15, [Validators.required, Validators.min(1)]],
    warrantyDays: [30, Validators.min(0)],
    notes: [''],
    modules: this.fb.array([this.nuevoModulo()]),
    phases: this.fb.array([this.nuevaFase()]),
    infrastructureItems: this.fb.array([]), // Gastos fijos
    
    // Configuración de Cotización (Calculadora Interna)
    pricing: this.fb.group({
      baseRate: [25, Validators.required], // USD por hora
      pmMarginPercent: [15, Validators.required], // % Project Management
      riskMarginPercent: [10, Validators.required], // % Riesgo/Contingencia
      investigationMarginPercent: [5, Validators.required], // % Estudio/R&D
    })
  });

  ngOnInit() {
    this.cargarClientes();

    this.currencyService.getExchangeRates().subscribe(rates => {
      this.cotizacionesDolar = rates;
      this.calcularTotal(); // Recalcular con cotizaciones listas
    });

    // Escuchar cambios en la calculadora, las horas, la moneda y los ítems de infra en un único merge seguro
    merge(
      this.form.get('pricing')!.valueChanges,
      this.modulesArray.valueChanges,
      this.infrastructureItemsArray.valueChanges,
      this.form.get('currency')!.valueChanges,
      this.form.get('exchangeRateType')!.valueChanges,
      this.form.get('discountPercent')!.valueChanges
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.calcularTotal());

    // Detectar si estamos en modo edición
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.esEdicion = true;
      this.propuestaId = id;
      this.cargarPropuestaParaEdicion(id);
    } else {
      // Detectar si venimos desde un Proyecto
      const fromProyecto = history.state?.fromProyecto;
      const qClienteId = this.route.snapshot.queryParamMap.get('clienteId');
      const qProyectoId = this.route.snapshot.queryParamMap.get('proyectoId');

      if (fromProyecto) {
        this.form.patchValue({
          clientId: fromProyecto.clientId || null,
          clientPreviewName: fromProyecto.clientName || '',
          clientPreviewEmail: fromProyecto.clientEmail || '',
          title: fromProyecto.title || '',
          totalAmount: fromProyecto.totalAmount || 0,
          currency: fromProyecto.currency || 'USD',
        });
        if (fromProyecto.proyectoId) {
          (this.form as any).proyectoId = fromProyecto.proyectoId;
        }
        this.snackBar.open(`📋 Presupuesto vinculado al proyecto "${fromProyecto.title}".`, 'Cerrar', { duration: 3500 });
      } else if (qClienteId) {
        this.form.patchValue({ clientId: qClienteId });
        if (qProyectoId) (this.form as any).proyectoId = qProyectoId;
      }

      // Detectar si venimos desde un Informe Técnico
      const stateData = history.state?.fromInforme;
      if (stateData) {
        this.form.patchValue({
          clientId: stateData.clientId || null,
          clientPreviewName: stateData.clientName || '',
          clientPreviewEmail: stateData.clientEmail || '',
          title: stateData.title || '',
          objective: stateData.objective || '',
        });

        if (stateData.modules && stateData.modules.length > 0) {
          this.modulesArray.clear();
          stateData.modules.forEach((m: any) => {
            this.modulesArray.push(this.fb.group({
              name: [m.name, Validators.required],
              description: [m.description || ''],
              estimatedHours: [10, [Validators.required, Validators.min(1)]]
            }));
          });
        }
        this.calcularTotal();
        this.snackBar.open('📋 Alcances importados desde la Propuesta Técnica.', 'Cerrar', { duration: 4000 });
      }
    }
  }

  cargarPropuestaParaEdicion(id: string) {
    this.cargandoDatos = true;
    this.propuestasService.getById(id).subscribe({
      next: (p: Propuesta) => {
        this.cargandoDatos = false;

        // Cargar módulos
        this.modulesArray.clear();
        if (p.modules && p.modules.length > 0) {
          const horasPromedio = p.pricingDetails?.devHours
            ? Math.round(p.pricingDetails.devHours / p.modules.length)
            : 10;
          p.modules.forEach((m: any) => {
            this.modulesArray.push(this.fb.group({
              name: [m.name, Validators.required],
              description: [m.description || ''],
              estimatedHours: [m.estimatedHours || horasPromedio, [Validators.required, Validators.min(1)]]
            }));
          });
        } else {
          this.modulesArray.push(this.nuevoModulo());
        }

        // Cargar fases
        this.phasesArray.clear();
        if (p.phases && p.phases.length > 0) {
          p.phases.forEach((f: any) => {
            this.phasesArray.push(this.fb.group({
              label: [f.label, Validators.required],
              weeks: [f.weeks || '']
            }));
          });
        } else {
          this.phasesArray.push(this.nuevaFase());
        }

        // Cargar ítems de infraestructura
        this.infrastructureItemsArray.clear();
        if (p.infrastructureItems && p.infrastructureItems.length > 0) {
          p.infrastructureItems.forEach((infra: any) => {
            this.infrastructureItemsArray.push(this.fb.group({
              name: [infra.name, Validators.required],
              price: [infra.price || 0, [Validators.required, Validators.min(0)]],
              currency: [infra.currency || 'USD', Validators.required]
            }));
          });
        }

        // Cargar datos en el formulario
        this.form.patchValue({
          clientId: p.clientId || null,
          clientPreviewName: p.clientPreviewName || '',
          clientPreviewEmail: p.clientPreviewEmail || '',
          title: p.title || '',
          objective: p.objective || '',
          platform: p.platform || 'WebApp',
          techStack: p.techStack || '',
          persistence: p.persistence || '',
          totalAmount: p.totalAmount || 0,
          currency: p.currency || 'USD',
          exchangeRateType: (p as any).exchangeRateType || 'blue',
          discountPercent: p.discountPercent || 0,
          paymentTerms: p.paymentTerms || '50% anticipo / 50% contra entrega final',
          validDays: p.validDays || 15,
          warrantyDays: p.warrantyDays ?? 30,
          notes: p.notes || ''
        });

        if (p.pricingDetails) {
          this.form.get('pricing')?.patchValue({
            baseRate: p.pricingDetails.baseRate || 25,
            pmMarginPercent: p.pricingDetails.pmMarginPercent ?? 15,
            riskMarginPercent: p.pricingDetails.riskMarginPercent ?? 10,
            investigationMarginPercent: p.pricingDetails.investigationMarginPercent ?? 5
          });
        }

        this.calcularTotal();
      },
      error: (err) => {
        this.cargandoDatos = false;
        console.error('Error al cargar propuesta para edición:', err);
        this.snackBar.open('Error al cargar la propuesta para edición.', 'Cerrar', { duration: 3000 });
        this.router.navigate(['/dashboard/propuestas']);
      }
    });
  }

  cargarClientes() {
    this.clientesService.getClientes().subscribe(data => {
      this.clientes = data;
      this.filteredClientes = this.form.get('clientPreviewName')!.valueChanges.pipe(
        startWith(''),
        map(value => this._filterClientes(value || ''))
      );
    });
  }

  private _filterClientes(value: string | Cliente): Cliente[] {
    const filterValue = typeof value === 'string' ? value.toLowerCase() : value.name.toLowerCase();
    return this.clientes.filter(cliente => cliente.name.toLowerCase().includes(filterValue));
  }

  onClienteSelected(event: any) {
    const cliente: Cliente = event.option.value;
    this.form.patchValue({
      clientId: cliente.id,
      clientPreviewName: cliente.name,
      clientPreviewEmail: cliente.email
    });
  }

  abrirNuevoClienteDialog(): void {
    const dialogRef = this.dialog.open(NuevoClienteDialogComponent, {
      width: '560px',
      disableClose: true,
      autoFocus: true,
    });

    dialogRef.afterClosed().subscribe((clienteCreado: Cliente) => {
      if (clienteCreado) {
        this.clientes.unshift(clienteCreado);
        this.form.patchValue({
          clientId: clienteCreado.id,
          clientPreviewName: clienteCreado.name,
          clientPreviewEmail: clienteCreado.email || '',
        });
        this.snackBar.open(`✅ Cliente "${clienteCreado.name}" registrado y seleccionado.`, 'Cerrar', { duration: 3500 });
      }
    });
  }

  displayClienteFn(cliente: Cliente | string): string {
    return typeof cliente === 'string' ? cliente : (cliente ? cliente.name : '');
  }

  /** FormArray de módulos */
  get modulesArray(): FormArray {
    return this.form.get('modules') as FormArray;
  }

  /** FormArray de fases */
  get phasesArray(): FormArray {
    return this.form.get('phases') as FormArray;
  }

  /** FormArray de ítems de infraestructura */
  get infrastructureItemsArray(): FormArray {
    return this.form.get('infrastructureItems') as FormArray;
  }

  /** Crea un FormGroup vacío para un módulo */
  private nuevoModulo(): FormGroup {
    return this.fb.group({
      name: ['', Validators.required],
      description: [''],
      estimatedHours: [10, [Validators.required, Validators.min(1)]] // Añadimos horas para cálculo
    });
  }

  /** Crea un FormGroup vacío para una fase */
  private nuevaFase(): FormGroup {
    return this.fb.group({
      label: ['', Validators.required],
      weeks: [''],
    });
  }

  /** Crea un FormGroup vacío para un ítem de infraestructura */
  private nuevoItemInfra(): FormGroup {
    return this.fb.group({
      name: ['', Validators.required], // Ej: Hosting
      price: [0, [Validators.required, Validators.min(0)]],
      currency: ['USD', Validators.required] // ARS o USD
    });
  }

  agregarModulo() {
    this.modulesArray.push(this.nuevoModulo());
    this.calcularTotal();
  }

  quitarModulo(index: number) {
    this.modulesArray.removeAt(index);
    this.calcularTotal();
  }

  agregarFase() {
    this.phasesArray.push(this.nuevaFase());
  }

  quitarFase(index: number) {
    this.phasesArray.removeAt(index);
  }

  agregarItemInfra() {
    this.infrastructureItemsArray.push(this.nuevoItemInfra());
    this.calcularTotal();
  }

  quitarItemInfra(index: number) {
    this.infrastructureItemsArray.removeAt(index);
    this.calcularTotal();
  }

  /** Calcula el precio final automáticamente basándose en la configuración */
  calcularTotal() {
    const pricing = this.form.get('pricing')?.value;
    const modules = this.modulesArray.value;
    const finalCurrency = this.form.get('currency')?.value;
    const exchangeType = this.form.get('exchangeRateType')?.value;
    const discount = this.form.get('discountPercent')?.value || 0;

    let totalHours = 0;
    modules.forEach((mod: any) => {
      totalHours += Number(mod.estimatedHours) || 0;
    });

    // Subtotal siempre se calcula en USD primero
    const baseCostUSD = totalHours * (pricing.baseRate || 0);
    
    // Se agregan los porcentajes al costo base en USD
    const pmCostUSD = baseCostUSD * ((pricing.pmMarginPercent || 0) / 100);
    const riskCostUSD = baseCostUSD * ((pricing.riskMarginPercent || 0) / 100);
    const invCostUSD = baseCostUSD * ((pricing.investigationMarginPercent || 0) / 100);
    
    let subtotalUSD = baseCostUSD + pmCostUSD + riskCostUSD + invCostUSD;

    // Obtener tasa de cambio (usamos el valor de 'venta')
    const rateData = this.cotizacionesDolar.find(c => c.casa === exchangeType);
    const exchangeRate = rateData ? rateData.venta : 1000; // fallback a 1000 si no hay rate
    
    // Calcular infraestructura
    const infraItems = this.infrastructureItemsArray.value;
    let infraARS = 0;
    let infraUSD = 0;

    infraItems.forEach((item: any) => {
      const p = Number(item.price) || 0;
      if (item.currency === 'ARS') {
        infraARS += p;
        infraUSD += (p / exchangeRate);
      } else {
        infraUSD += p;
        infraARS += (p * exchangeRate);
      }
    });

    let finalAmount = 0;

    if (finalCurrency === 'ARS') {
      let subtotalARS = subtotalUSD * exchangeRate;
      finalAmount = subtotalARS + infraARS;
      finalAmount = finalAmount - (finalAmount * (discount / 100));
    } else {
      finalAmount = subtotalUSD + infraUSD;
      finalAmount = finalAmount - (finalAmount * (discount / 100));
    }
    
    this.form.patchValue({ totalAmount: Math.ceil(finalAmount) }, { emitEvent: false });
  }

  /** Envía o actualiza la propuesta en el servidor */
  guardar() {
    if (this.form.invalid || this.guardando) {
      this.form.markAllAsTouched();
      return;
    }
    this.guardando = true;

    // Formatear payload
    const payload = { ...this.form.value };
    
    // El control de autocomplete puede dejar un objeto, aseguramos que sea string
    if (typeof payload.clientPreviewName === 'object') {
      payload.clientPreviewName = payload.clientPreviewName.name;
    }

    // Si no tiene clientId pero el nombre coincide con un cliente existente, lo vinculamos
    if (!payload.clientId && payload.clientPreviewName) {
      const match = this.clientes.find(c => c.name.trim().toLowerCase() === payload.clientPreviewName.trim().toLowerCase());
      if (match?.id) {
        payload.clientId = match.id;
      }
    }

    // Reempacar pricing en "pricingDetails" con las horas totales sumadas
    const totalHours = payload.modules.reduce((acc: number, mod: any) => acc + (mod.estimatedHours || 0), 0);
    payload.pricingDetails = {
      ...payload.pricing,
      devHours: totalHours
    };
    delete payload.pricing;

    if (this.esEdicion && this.propuestaId) {
      // Modo Edición: Actualizar propuesta existente
      this.propuestasService.actualizar(this.propuestaId, payload).subscribe({
        next: () => {
          this.ngZone.run(() => {
            this.guardando = false;
            const ref = this.snackBar.open(
              '✅ Presupuesto actualizado correctamente.',
              'Ver detalle',
              { duration: 5000 }
            );
            ref
              .onAction()
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe(() => {
                this.router.navigate(['/dashboard/propuestas', this.propuestaId]);
              });
            this.router.navigate(['/dashboard/propuestas', this.propuestaId]);
          });
        },
        error: (err) => {
          this.ngZone.run(() => {
            this.guardando = false;
            console.error('Error al actualizar propuesta:', err);
            const msg =
              typeof err === 'string'
                ? err
                : err?.message || 'Error al actualizar la propuesta. Revisá la conexión.';
            this.snackBar.open(msg, 'Cerrar', { duration: 5500 });
          });
        }
      });
    } else {
      // Modo Creación: Registrar nueva propuesta
      this.propuestasService.crear(payload).subscribe({
        next: (resp) => {
          this.ngZone.run(() => {
            this.guardando = false;
            const ref = this.snackBar.open(
              `✅ Propuesta creada. Token: ${resp.token}`,
              'Ver detalle',
              { duration: 6000 }
            );
            ref
              .onAction()
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe(() => {
                this.router.navigate(['/dashboard/propuestas', resp.id]);
              });
            // Copiar link automáticamente al portapapeles
            const url = `https://wolftei.com.ar/propuesta/${resp.token}`;
            navigator.clipboard.writeText(url).catch(() => {});
            this.router.navigate(['/dashboard/propuestas', resp.id]);
          });
        },
        error: (err) => {
          this.ngZone.run(() => {
            this.guardando = false;
            console.error('Error al crear propuesta:', err);
            const msg =
              typeof err === 'string'
                ? err
                : err?.message || 'Error al crear la propuesta. Revisá la conexión.';
            this.snackBar.open(msg, 'Cerrar', { duration: 5500 });
          });
        },
      });
    }
  }
}
