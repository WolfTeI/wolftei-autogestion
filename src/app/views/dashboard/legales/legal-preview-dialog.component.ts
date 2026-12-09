import { Component, inject, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import jsPDF from 'jspdf';

export interface LegalPreviewDialogData {
  titulo: string;
  codigo: string;
  version: string;
  filename: string;
  doc: jsPDF;
  textoInterpolado: string;
}

/**
 * Visor modal de previsualización jurídica para documentos maestros PDF.
 * Renderiza el PDF generado en memoria (`blob:`) sin exponer datos externos y permite descargarlo.
 */
@Component({
  selector: 'app-legal-preview-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule, MatSnackBarModule],
  template: `
    <div class="preview-dialog">
      <header class="preview-head">
        <div>
          <span class="badge">{{ data.codigo }} · {{ data.version }}</span>
          <h2>{{ data.titulo }}</h2>
        </div>

        <div class="head-actions">
          <button mat-stroked-button type="button" (click)="verTexto.set(!verTexto())">
            <mat-icon>{{ verTexto() ? 'picture_as_pdf' : 'article' }}</mat-icon>
            {{ verTexto() ? 'Ver Visor PDF' : 'Ver Texto Plano' }}
          </button>
          <button mat-flat-button color="primary" type="button" (click)="descargar()">
            <mat-icon>download</mat-icon> Descargar PDF
          </button>
          <button mat-icon-button type="button" (click)="cerrar()">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </header>

      <div class="preview-body">
        @if (!verTexto() && safeBlobUrl) {
          <iframe class="pdf-frame" [src]="safeBlobUrl" title="Vista previa del contrato PDF"></iframe>
        } @else {
          <pre class="plain-text-box">{{ data.textoInterpolado }}</pre>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .preview-dialog {
        display: flex;
        flex-direction: column;
        height: 84vh;
        background: #140c10;
        color: #f8fafc;
      }
      .preview-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 14px 20px;
        border-bottom: 1px solid rgba(225, 29, 72, 0.25);
        background: #1d1016;
      }
      .badge {
        display: inline-block;
        font-size: 0.7rem;
        font-weight: 700;
        color: #fda4af;
        letter-spacing: 0.06em;
      }
      h2 {
        margin: 2px 0 0;
        font-size: 1.05rem;
      }
      .head-actions {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .preview-body {
        flex: 1 1 auto;
        min-height: 0;
        padding: 14px;
        display: flex;
      }
      .pdf-frame {
        width: 100%;
        height: 100%;
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 8px;
        background: #ffffff;
      }
      .plain-text-box {
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 18px;
        overflow-y: auto;
        white-space: pre-wrap;
        font-family: 'Consolas', monospace;
        font-size: 0.85rem;
        line-height: 1.55;
        background: #0d080a;
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 8px;
        color: #e2e8f0;
      }
    `,
  ],
})
export class LegalPreviewDialogComponent implements OnDestroy {
  public readonly data = inject<LegalPreviewDialogData>(MAT_DIALOG_DATA);
  private dialogRef = inject(MatDialogRef<LegalPreviewDialogComponent>);
  private sanitizer = inject(DomSanitizer);
  private snackBar = inject(MatSnackBar);

  verTexto = signal<boolean>(false);
  safeBlobUrl: SafeResourceUrl | null = null;
  private rawBlobUrl: string | null = null;

  constructor() {
    try {
      const blob = this.data.doc.output('blob');
      this.rawBlobUrl = URL.createObjectURL(blob);
      this.safeBlobUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.rawBlobUrl);
    } catch {
      this.verTexto.set(true);
    }
  }

  descargar(): void {
    this.data.doc.save(this.data.filename);
    this.snackBar.open(`PDF guardado: ${this.data.filename}`, 'OK', { duration: 3000 });
  }

  cerrar(): void {
    this.dialogRef.close();
  }

  ngOnDestroy(): void {
    if (this.rawBlobUrl) {
      URL.revokeObjectURL(this.rawBlobUrl);
    }
  }
}
