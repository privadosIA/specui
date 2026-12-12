import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { OverviewSpec, SpecStatus } from '../../../shared/models';
import { statusLabel } from '../../../shared/utils/specs-view';

/**
 * «Marcar como implementadas…» sobre el grupo «Sin estado»: lista TODAS las specs (marcadas de entrada) para que se quiten las que
 * no, y solo entonces escribe. Cada spec se guarda por separado; lo que falle se cuenta aparte.
 */
@Component({
  selector: 'app-bulk-status-dialog',
  imports: [DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bulk-status-dialog.component.html',
  styleUrl: './bulk-status-dialog.component.scss',
})
export class BulkStatusDialogComponent {
  private readonly api = inject(SpecsManagerService);

  readonly workdir = input.required<string>();
  readonly specs = input.required<OverviewSpec[]>();
  readonly status = input<SpecStatus>('implemented');
  /** `true` si se escribió algo (quien lo usa relee el resumen). */
  readonly closed = output<boolean>();

  /** Las que se han quitado a mano; todas empiezan marcadas. */
  private readonly unchecked = signal<Set<string>>(new Set());
  readonly note = signal('');
  readonly saving = signal(false);
  readonly failed = signal<{ capability: string; error: string }[]>([]);

  readonly label = computed(() => statusLabel(this.status()));
  readonly selected = computed(() => this.specs().map(s => s.capability).filter(c => !this.unchecked().has(c)));

  isChecked(capability: string): boolean { return !this.unchecked().has(capability); }

  toggle(capability: string): void {
    this.unchecked.update(s => { const n = new Set(s); n.has(capability) ? n.delete(capability) : n.add(capability); return n; });
  }

  all(on: boolean): void { this.unchecked.set(on ? new Set() : new Set(this.specs().map(s => s.capability))); }

  apply(): void {
    const capabilities = this.selected();
    if (!capabilities.length) return;
    this.saving.set(true); this.failed.set([]);
    this.api.bulkStatus(this.workdir(), capabilities, this.status(), this.note().trim() || undefined).subscribe({
      next: (r) => {
        this.saving.set(false);
        if (r.failed.length === 0) this.closed.emit(true); else this.failed.set(r.failed);
      },
      error: (err) => { this.saving.set(false); this.failed.set([{ capability: '', error: err?.error?.message ?? 'No se pudo guardar' }]); },
    });
  }
}
