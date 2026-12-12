import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { LucideCircleAlert, LucideRotateCw, LucideSave, LucideX } from '@lucide/angular';
import type * as Monaco from 'monaco-editor';
import { EditStateService } from '../../../services/edit-state.service';
import { MonacoLoaderService } from '../../../services/monaco-loader.service';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { ThemeService } from '../../../services/theme.service';

export interface SaveRequest { content: string; overwrite: boolean }

/**
 * Editor de texto (Monaco, `markdown`) de un fichero del gestor: `spec.md`, el `tasks.md` lateral o un `.md` de un cambio activo.
 * Guardado SOLO manual (Ctrl/Cmd+S o «Guardar»): el padre hace la llamada HTTP y, si va bien, vuelve a pasar el texto guardado en
 * `content`; ahí el editor lo da por guardado. Los avisos de formato (lint) nunca bloquean. Un modelo por instancia con URI
 * propia, porque el registro de modelos de Monaco es global a la página. El estado «sin guardar» vive en `EditStateService`.
 */
@Component({
  selector: 'app-spec-editor',
  imports: [LucideCircleAlert, LucideRotateCw, LucideSave, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './spec-editor.component.html',
  styleUrl: './spec-editor.component.scss',
})
export class SpecEditorComponent implements OnDestroy {
  private readonly loader = inject(MonacoLoaderService);
  private readonly api = inject(SpecsManagerService);
  private readonly theme = inject(ThemeService);
  private readonly editState = inject(EditStateService);

  readonly content = input.required<string>();
  readonly label = input('');
  readonly lintKind = input<'spec' | 'delta' | 'none'>('spec');
  readonly saving = input(false);
  /** El guardado dio 409: se ofrece recargar (se pierde lo escrito) o sobrescribir. */
  readonly conflict = input(false);
  readonly error = input<string | null>(null);

  readonly save = output<SaveRequest>();
  readonly reload = output<void>();
  readonly closed = output<void>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  readonly dirty = signal(false);
  readonly warnings = signal<string[]>([]);
  readonly showWarnings = signal(false);
  readonly loading = signal(true);
  readonly failed = signal<string | null>(null);

  private readonly uid = (crypto as Crypto).randomUUID?.() ?? String(Math.random()).slice(2);
  private monaco?: typeof Monaco;
  private editor?: Monaco.editor.IStandaloneCodeEditor;
  private model?: Monaco.editor.ITextModel;
  /** Texto que se da por guardado: sucio = el modelo ya no coincide (volver a escribir lo mismo lo deja limpio). */
  private savedValue = '';
  private lintTimer?: ReturnType<typeof setTimeout>;
  private lintSeq = 0;
  private destroyed = false;

  constructor() {
    // El editor se crea una vez, con el primer texto
    effect(() => {
      const host = this.host().nativeElement;
      const initial = untracked(() => this.content());
      untracked(() => void this.create(host, initial));
    });
    // El texto guardado (o recargado) que pasa el padre se da por limpio
    effect(() => {
      const content = this.content();
      untracked(() => this.adopt(content));
    });
    // El tema de Monaco sigue al de la aplicación
    effect(() => {
      const dark = this.theme.resolved() === 'dark';
      this.monaco?.editor.setTheme(dark ? 'vs-dark' : 'vs');
    });
  }

  private async create(host: HTMLElement, initial: string): Promise<void> {
    try {
      const monaco = await this.loader.load();
      if (this.destroyed) return;
      this.monaco = monaco;
      monaco.editor.setTheme(this.theme.resolved() === 'dark' ? 'vs-dark' : 'vs');
      this.model = monaco.editor.createModel(initial, 'markdown', monaco.Uri.file(`/${this.uid}/${this.label() || 'spec'}.md`));
      this.savedValue = this.model.getValue();
      this.editor = monaco.editor.create(host, {
        model: this.model, automaticLayout: true, wordWrap: 'on', minimap: { enabled: false },
        fontSize: 14, lineHeight: 22, scrollBeyondLastLine: false, padding: { top: 12, bottom: 12 }, renderWhitespace: 'trailing',
        fontFamily: "'Geist Mono Variable', ui-monospace, Menlo, monospace",
      });
      this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => this.doSave(false));
      this.model.onDidChangeContent(() => {
        const dirty = this.model!.getValue() !== this.savedValue;
        if (dirty !== this.dirty()) this.setDirty(dirty);
        this.scheduleLint();
      });
      this.loading.set(false);
      this.scheduleLint(0);
    } catch (err) {
      this.failed.set((err as Error)?.message ?? 'No se pudo cargar el editor');
      this.loading.set(false);
    }
  }

  /** El padre pasa un texto nuevo (guardado o recargado): se adopta, se da por limpio y se revisa el formato. */
  private adopt(content: string): void {
    if (!this.model) return;
    if (this.model.getValue() !== content) this.model.setValue(content);
    this.savedValue = this.model.getValue();
    if (this.dirty()) this.setDirty(false);
    this.scheduleLint(0);
  }

  private setDirty(dirty: boolean): void {
    this.dirty.set(dirty);
    this.editState.dirty.set(dirty);
  }

  private scheduleLint(delay = 700): void {
    clearTimeout(this.lintTimer);
    const kind = this.lintKind();
    if (kind === 'none') { this.warnings.set([]); return; }
    this.lintTimer = setTimeout(() => {
      const seq = ++this.lintSeq;
      this.api.lint(this.model?.getValue() ?? '', kind).subscribe({
        next: (r) => { if (seq === this.lintSeq && !this.destroyed) this.warnings.set(r.warnings); },
        error: () => { /* el lint es un extra: sin él se sigue editando */ },
      });
    }, delay);
  }

  doSave(overwrite: boolean): void {
    if (this.saving() || !this.model) return;
    this.save.emit({ content: this.model.getValue(), overwrite });
  }

  async close(): Promise<void> {
    if (await this.editState.confirmLeave()) this.closed.emit();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.lintTimer);
    this.editor?.dispose();
    this.model?.dispose();
    this.editState.dirty.set(false);
  }
}
