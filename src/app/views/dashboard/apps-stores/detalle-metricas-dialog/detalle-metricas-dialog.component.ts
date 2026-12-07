import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AppStoreItem } from '../../../../service/apps-stores.service';
import { FilaTablaMetrica } from '../../../../utils/store-metrics.sanitizer';

export interface DetalleMetricasDialogData {
  app: AppStoreItem;
}

/**
 * Modal de telemetría detallada que interpreta el campo incrustado `metricasDetalladas`
 * adaptando la vista según la plataforma origen (`microsoft_store` o `google_play`).
 */
@Component({
  selector: 'app-detalle-metricas-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule, MatTabsModule],
  templateUrl: './detalle-metricas-dialog.component.html',
  styleUrl: './detalle-metricas-dialog.component.scss',
})
export class DetalleMetricasDialogComponent {
  private dialogRef = inject(MatDialogRef<DetalleMetricasDialogComponent>);
  private snackBar = inject(MatSnackBar);
  data = inject<DetalleMetricasDialogData>(MAT_DIALOG_DATA);

  mostrarJsonCrudo = signal<boolean>(false);

  get app(): AppStoreItem {
    return this.data.app;
  }

  get detalle() {
    return this.app.metricasDetalladas;
  }

  get esMicrosoft(): boolean {
    return (
      this.detalle?.esquema === 'microsoft_store' ||
      this.app.plataforma === 'microsoft_store'
    );
  }

  get seccionesGoogle(): { key: string; valor: any }[] {
    const g = this.detalle?.google;
    if (!g) return [];
    return Object.entries(g).map(([key, valor]) => ({ key, valor }));
  }

  get desgloseEstrellasLista(): { label: string; valor: string }[] {
    const desglose = this.detalle?.microsoft?.reviews?.desgloseEstrellas;
    if (!desglose) return [];
    return Object.entries(desglose).map(([k, v]) => ({
      label: k.replace('_estrellas', ' ★'),
      valor: String(v),
    }));
  }

  /**
   * Extrae las columnas de una lista heterogénea de filas (objetos clave-valor o arreglos).
   */
  obtenerColumnas(rows?: FilaTablaMetrica[]): string[] {
    if (!rows || rows.length === 0) return [];
    const primera = rows[0];
    if (Array.isArray(primera)) {
      return primera.map((_, idx) => `Col ${idx + 1}`);
    }
    return Object.keys(primera);
  }

  /**
   * Obtiene el valor formateado de una celda en una fila genérica de tabla.
   */
  obtenerCelda(row: FilaTablaMetrica, col: string, colIdx: number): string {
    if (Array.isArray(row)) {
      return String(row[colIdx] ?? '-');
    }
    return String(row[col] ?? '-');
  }

  async copiarJsonCompleto(): Promise<void> {
    if (!this.detalle) return;
    await navigator.clipboard.writeText(JSON.stringify(this.detalle, null, 2));
    this.snackBar.open('JSON detallado copiado al portapapeles.', '', { duration: 3000 });
  }

  irAEditar(): void {
    this.dialogRef.close('editar');
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}
