import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AuthService } from '../../../service/auth.service';
import { StatusBarService } from '../../../service/status-bar.service';
import {
  AreaOrganizacion,
  DepartamentoOrganizacion,
  OrganizacionService,
} from '../../../service/organizacion.service';
import { RolUsuario, UsuarioSistema } from '../../../core/rbac/organizacion.model';

/**
 * Panel administrativo de Organización y Usuarios:
 * permite a `admin` y `director` gestionar Departamentos, Áreas y dar de alta cuentas
 * (`director`, `ejecutivo`, `empleado`) directamente mediante el backend en Rust.
 */
@Component({
  selector: 'app-organizacion',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatSnackBarModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
  ],
  templateUrl: './organizacion.component.html',
  styleUrl: './organizacion.component.scss',
})
export class OrganizacionComponent implements OnInit {
  private fb = inject(FormBuilder);
  private orgService = inject(OrganizacionService);
  private snackBar = inject(MatSnackBar);
  private statusBar = inject(StatusBarService);
  private destroyRef = inject(DestroyRef);
  authService = inject(AuthService);

  cargando = signal<boolean>(true);
  guardandoUsuario = signal<boolean>(false);
  departamentos = signal<DepartamentoOrganizacion[]>([]);
  areas = signal<AreaOrganizacion[]>([]);
  usuarios = signal<UsuarioSistema[]>([]);
  rolSeleccionado = signal<RolUsuario>('empleado');
  deptoSeleccionado = signal<string>('');

  formUsuario!: FormGroup;
  formDepto!: FormGroup;
  formArea!: FormGroup;

  readonly rolesDisponibles = computed<ReadonlyArray<{ value: RolUsuario; label: string }>>(() => {
    const base: Array<{ value: RolUsuario; label: string }> = [
      { value: 'director', label: 'Director (Conducción General)' },
      { value: 'ejecutivo', label: 'Ejecutivo (Jefatura de Departamento)' },
      { value: 'empleado', label: 'Empleado (Área Operativa)' },
    ];
    if (this.authService.currentUser()?.role === 'admin') {
      base.unshift({ value: 'admin', label: 'Admin (Cuenta Técnica Raíz)' });
    }
    return base;
  });

  /** Áreas filtradas dinámicamente según el departamento seleccionado en el formulario de usuario. */
  readonly areasFiltradasUsuario = computed<AreaOrganizacion[]>(() => {
    const d = this.deptoSeleccionado();
    if (!d) return [];
    return this.areas().filter((a) => a.departamentoId === d && a.activa !== false);
  });

  constructor() {
    effect(() => {
      const deptos = this.departamentos().length;
      const ars = this.areas().length;
      const usActivos = this.usuarios().filter((u) => u.activo).length;
      this.statusBar.setContexto([
        { id: 'org-dept', label: 'Departamentos', value: String(deptos), icon: 'apartment', tone: 'info' },
        { id: 'org-area', label: 'Áreas', value: String(ars), icon: 'category', tone: 'neutral' },
        { id: 'org-usr', label: 'Usuarios activos', value: String(usActivos), icon: 'badge', tone: 'ok' },
      ]);
    });
  }

  ngOnInit(): void {
    this.formUsuario = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      username: ['', [Validators.required, Validators.minLength(3)]],
      nombreCompleto: [''],
      password: ['', [Validators.required, Validators.minLength(8)]],
      role: ['empleado', [Validators.required]],
      departamentoId: [''],
      areaId: [''],
    });

    this.formDepto = this.fb.group({
      id: ['', [Validators.required, Validators.maxLength(16)]],
      nombre: ['', [Validators.required, Validators.maxLength(80)]],
    });

    this.formArea = this.fb.group({
      id: ['', [Validators.required, Validators.maxLength(24)]],
      departamentoId: ['', [Validators.required]],
      nombre: ['', [Validators.required, Validators.maxLength(80)]],
    });

    this.orgService
      .listenEstructura()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (est) => {
          this.departamentos.set(est.departamentos);
          this.areas.set(est.areas);
          this.usuarios.set(est.usuarios);
          this.cargando.set(false);
        },
        error: () => {
          this.cargando.set(false);
        },
      });
  }

  alCambiarRol(role: RolUsuario): void {
    this.rolSeleccionado.set(role);
    if (role === 'admin' || role === 'director') {
      this.formUsuario.patchValue({ departamentoId: '', areaId: '' });
      this.deptoSeleccionado.set('');
    } else if (role === 'ejecutivo') {
      this.formUsuario.patchValue({ areaId: '' });
    }
  }

  alCambiarDepto(deptoId: string): void {
    this.deptoSeleccionado.set(deptoId || '');
    this.formUsuario.patchValue({ areaId: '' });
  }

  crearUsuario(): void {
    if (this.formUsuario.invalid) {
      this.formUsuario.markAllAsTouched();
      return;
    }

    this.guardandoUsuario.set(true);
    const val = this.formUsuario.value;
    this.orgService
      .crearUsuario({
        email: val.email,
        username: val.username,
        nombreCompleto: val.nombreCompleto,
        password: val.password,
        role: val.role,
        departamentoId: val.departamentoId || null,
        areaId: val.areaId || null,
      })
      .subscribe({
        next: (creado) => {
          this.guardandoUsuario.set(false);
          this.formUsuario.reset({ role: 'empleado', departamentoId: '', areaId: '' });
          this.rolSeleccionado.set('empleado');
          this.deptoSeleccionado.set('');
          this.snackBar.open(
            `Usuario "${creado.username}" (${creado.role}) creado en Firebase Auth y Rust.`,
            'Cerrar',
            { duration: 4000 }
          );
        },
        error: (err) => {
          this.guardandoUsuario.set(false);
          const msg = typeof err === 'string' ? err : err?.message || 'No se pudo crear el usuario.';
          this.snackBar.open(msg, 'Cerrar', { duration: 4500 });
        },
      });
  }

  alternarEstadoUsuario(usuario: UsuarioSistema): void {
    if (!usuario.uid) return;
    const nuevoEstado = !usuario.activo;
    this.orgService.actualizarUsuario({ uid: usuario.uid, activo: nuevoEstado }).subscribe({
      next: () => {
        this.snackBar.open(
          `Usuario "${usuario.username}" ${nuevoEstado ? 'habilitado' : 'deshabilitado'}.`,
          '',
          { duration: 2800 }
        );
      },
      error: (err) => {
        const msg = typeof err === 'string' ? err : 'No se pudo actualizar el estado.';
        this.snackBar.open(msg, 'Cerrar', { duration: 3500 });
      },
    });
  }

  guardarDepartamento(): void {
    if (this.formDepto.invalid) return;
    const { id, nombre } = this.formDepto.value;
    this.orgService.guardarDepartamento(id, nombre, true).subscribe({
      next: () => {
        this.formDepto.reset();
        this.snackBar.open('Departamento guardado.', '', { duration: 2500 });
      },
      error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 3500 }),
    });
  }

  guardarArea(): void {
    if (this.formArea.invalid) return;
    const { id, departamentoId, nombre } = this.formArea.value;
    this.orgService.guardarArea(id, departamentoId, nombre, true).subscribe({
      next: () => {
        this.formArea.reset();
        this.snackBar.open('Área guardada.', '', { duration: 2500 });
      },
      error: (e) => this.snackBar.open(String(e), 'Cerrar', { duration: 3500 }),
    });
  }

  areasDeDepartamento(deptoId: string): AreaOrganizacion[] {
    return this.areas().filter((a) => a.departamentoId === deptoId);
  }
}
