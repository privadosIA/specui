import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { MarkdownViewComponent } from '../../../shared/components/markdown-view/markdown-view.component';
import { SourceViewComponent } from '../../../shared/components/source-view/source-view.component';
import { SpecsNote } from '../../../shared/models';

/**
 * Una nota: un fichero suelto de la carpeta de cambios (`openspec/changes/idea.md`). Solo se lee, renderizado o en
 * su texto fuente; no tiene controles de edición.
 */
@Component({
  selector: 'app-note-detail',
  imports: [MarkdownViewComponent, SourceViewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './note-detail.component.html',
  styleUrl: './note-detail.component.scss',
})
export class NoteDetailComponent {
  private readonly api = inject(SpecsManagerService);

  readonly workdir = input.required<string>();
  /** Ruta relativa al proyecto, tal como la lista `overview.notes`. */
  readonly path = input.required<string>();

  readonly note = signal<SpecsNote | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly source = signal(false);

  readonly name = computed(() => this.path().split('/').pop() ?? this.path());

  constructor() {
    effect(() => {
      const workdir = this.workdir();
      const path = this.path();
      untracked(() => this.load(workdir, path));
    });
  }

  private load(workdir: string, path: string): void {
    this.note.set(null); this.error.set(null); this.loading.set(true);
    this.api.note(workdir, path).subscribe({
      next: (n) => { if (path !== this.path()) return; this.note.set(n); this.loading.set(false); },
      error: (err) => {
        if (path !== this.path()) return;
        this.loading.set(false);
        this.error.set(err?.error?.message ?? 'No se pudo leer la nota');
      },
    });
  }
}
