import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { LucideSearch, LucideServer } from '@lucide/angular';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { RemoteBrowserDialogComponent } from '../../../shared/components/remote-browser-dialog/remote-browser-dialog.component';
import { ImportCandidate, ImportScan } from '../../../shared/models';

type Target = 'active' | 'archive';

/**
 * «Importar cambios»: copia cambios de OpenSpec de otra carpeta del MISMO destino (local o `ssh://`) a `changes/<id>/`, o a
 * `changes/archive/<id>/` si ya están hechos. Antes de copiar lista lo que hay y qué se saltaría. Nunca sobrescribe ni toca el origen.
 */
@Component({
  selector: 'app-import-changes-dialog',
  imports: [DialogComponent, LucideSearch, LucideServer, RemoteBrowserDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-changes-dialog.component.html',
  styleUrl: './import-changes-dialog.component.scss',
})
export class ImportChangesDialogComponent {
  private readonly api = inject(SpecsManagerService);

  readonly workdir = input.required<string>();
  /** `true` si se copió algo (quien lo usa relee el resumen). */
  readonly closed = output<boolean>();

  readonly source = signal('');
  readonly target = signal<Target>('active');
  readonly scanning = signal(false);
  readonly importing = signal(false);
  readonly scan = signal<ImportScan | null>(null);
  readonly error = signal<string | null>(null);
  readonly result = signal<{ imported: string[]; skipped: { id: string; reason: string }[] } | null>(null);
  readonly remoteOpen = signal(false);
  /** Las que se han quitado a mano; todas las importables empiezan marcadas. */
  private readonly unchecked = signal<Set<string>>(new Set());

  readonly importable = computed(() => (this.scan()?.changes ?? []).filter(c => this.canImport(c)));
  readonly selectedIds = computed(() => this.importable().map(c => c.id).filter(id => !this.unchecked().has(id)));
  readonly didImport = computed(() => !!this.result()?.imported.length);

  canImport(c: ImportCandidate): boolean { return c.validId && !c.existsAs; }
  isChecked(id: string): boolean { return !this.unchecked().has(id); }

  onRemoteChosen(path: string): void {
    this.remoteOpen.set(false);
    this.source.set(path);
    this.search();
  }

  search(): void {
    const src = this.source().trim();
    if (!src) return;
    this.scanning.set(true); this.error.set(null); this.scan.set(null); this.result.set(null); this.unchecked.set(new Set());
    this.api.scanImport(this.workdir(), src).subscribe({
      next: (s) => { this.scan.set(s); this.scanning.set(false); },
      error: (err) => { this.scanning.set(false); this.error.set(err?.error?.message ?? 'No se pudo leer esa carpeta'); },
    });
  }

  toggle(id: string): void {
    this.unchecked.update(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  all(on: boolean): void { this.unchecked.set(on ? new Set() : new Set(this.importable().map(c => c.id))); }

  run(): void {
    const ids = this.selectedIds();
    if (!ids.length) return;
    this.importing.set(true); this.error.set(null);
    this.api.importChanges(this.workdir(), this.source().trim(), ids, this.target()).subscribe({
      next: (r) => { this.importing.set(false); this.result.set(r); },
      error: (err) => { this.importing.set(false); this.error.set(err?.error?.message ?? 'No se pudo importar'); },
    });
  }

  size(bytes: number): string {
    return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }
}
