import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import type * as Monaco from 'monaco-editor';
import { GitInspectService } from '../../../services/git-inspect.service';
import { MonacoLoaderService } from '../../../services/monaco-loader.service';
import { ThemeService } from '../../../services/theme.service';
import { FileCommit, FileHistory } from '../../../shared/models';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';

/**
 * Historial de git de un fichero de OpenSpec: los commits que lo tocaron y, al elegir uno, su diff (antes → después)
 * en Monaco. Solo lectura: usa `GET /api/git/file-history` y `GET /api/git/diff`, nunca escribe nada.
 */
@Component({
  selector: 'app-file-history-dialog',
  imports: [DatePipe, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-history-dialog.component.html',
  styleUrl: './file-history-dialog.component.scss',
})
export class FileHistoryDialogComponent implements OnDestroy {
  private readonly git = inject(GitInspectService);
  private readonly loader = inject(MonacoLoaderService);
  private readonly theme = inject(ThemeService);

  readonly workdir = input.required<string>();
  /** Ruta del fichero relativa al workdir (p. ej. `openspec/specs/auth/spec.md`). */
  readonly path = input.required<string>();
  readonly closed = output<void>();

  private readonly diffHost = viewChild.required<ElementRef<HTMLElement>>('diffHost');

  readonly loading = signal(true);
  readonly history = signal<FileHistory | null>(null);
  readonly selected = signal<FileCommit | null>(null);
  readonly diffLoading = signal(false);
  readonly diffError = signal<string | null>(null);
  readonly binary = signal(false);
  readonly error = signal<string | null>(null);

  private readonly uid = (crypto as Crypto).randomUUID?.() ?? String(Math.random()).slice(2);
  private monaco?: typeof Monaco;
  private editor?: Monaco.editor.IStandaloneDiffEditor;
  private models: Monaco.editor.ITextModel[] = [];
  private destroyed = false;

  constructor() {
    effect(() => {
      const workdir = this.workdir();
      const path = this.path();
      untracked(() => this.loadHistory(workdir, path));
    });
    // El editor sigue al tema de la aplicación
    effect(() => {
      const theme = this.theme.resolved() === 'dark' ? 'vs-dark' : 'vs';
      this.monaco?.editor.setTheme(theme);
    });
  }

  private loadHistory(workdir: string, path: string): void {
    this.loading.set(true); this.error.set(null);
    this.git.fileHistory(workdir, path).subscribe({
      next: (h) => {
        this.history.set(h); this.loading.set(false);
        if (h.commits.length) this.select(h.commits[0]);
      },
      error: (err) => { this.loading.set(false); this.error.set(err?.error?.message ?? 'No se pudo leer el historial'); },
    });
  }

  select(commit: FileCommit): void {
    const h = this.history(); if (!h) return;
    this.selected.set(commit); this.diffLoading.set(true); this.diffError.set(null); this.binary.set(false);
    this.git.diff(this.workdir(), commit.fullHash, h.repoPath).subscribe({
      next: async (d) => {
        this.diffLoading.set(false);
        if (d.binary) { this.binary.set(true); await this.setModels('', ''); }
        else await this.setModels(d.original, d.modified);
      },
      error: (err) => { this.diffLoading.set(false); this.diffError.set(err?.error?.message ?? 'No se pudo leer el diff'); },
    });
  }

  private async setModels(original: string, modified: string): Promise<void> {
    if (!this.monaco) {
      this.monaco = await this.loader.load();
      if (this.destroyed) return;
      this.monaco.editor.setTheme(this.theme.resolved() === 'dark' ? 'vs-dark' : 'vs');
      this.editor = this.monaco.editor.createDiffEditor(this.diffHost().nativeElement, {
        readOnly: true, originalEditable: false, automaticLayout: true, renderSideBySide: true,
        minimap: { enabled: false }, scrollBeyondLastLine: false, fontSize: 13, wordWrap: 'on',
        fontFamily: "'Geist Mono Variable', ui-monospace, Menlo, monospace",
      });
    }
    const n = Date.now();
    const a = this.monaco.editor.createModel(original, 'markdown', this.monaco.Uri.file(`/hist-${this.uid}/${n}/a/${this.path()}`));
    const b = this.monaco.editor.createModel(modified, 'markdown', this.monaco.Uri.file(`/hist-${this.uid}/${n}/b/${this.path()}`));
    this.editor!.setModel({ original: a, modified: b });
    const old = this.models; this.models = [a, b];
    old.forEach(m => m.dispose());
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.editor?.dispose();
    this.models.forEach(m => m.dispose());
  }
}
