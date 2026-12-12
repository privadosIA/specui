import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { LucideFileUp } from '@lucide/angular';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { SpecStatus } from '../../../shared/models';
import { CAPABILITY_NAME_HINT, isCapabilityName, suggestCapability } from '../../../shared/utils/capability-name';

const STATUSES: { value: SpecStatus | ''; label: string }[] = [
  { value: '', label: 'Sin estado (tal cual)' }, { value: 'proposed', label: 'Propuesta' }, { value: 'in-progress', label: 'En curso' },
  { value: 'implemented', label: 'Implementada' }, { value: 'archived', label: 'Archivada' },
];

/**
 * «Importar spec»: un markdown (pegado o un `.md`) como `openspec/specs/<nombre>/spec.md`, TAL CUAL, sin reescribirlo. Estado
 * opcional; el aviso de formato se muestra pero nunca bloquea. Si el nombre ya existe, pide confirmar antes de sobrescribir.
 */
@Component({
  selector: 'app-import-spec-dialog',
  imports: [DialogComponent, LucideFileUp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-spec-dialog.component.html',
  styleUrl: './import-spec-dialog.component.scss',
})
export class ImportSpecDialogComponent implements OnDestroy {
  private readonly api = inject(SpecsManagerService);

  readonly workdir = input.required<string>();
  readonly existing = input<string[]>([]);
  /** Nombre de la spec importada, o `null` si se cancela. */
  readonly closed = output<string | null>();

  readonly statuses = STATUSES;
  readonly content = signal('');
  readonly name = signal('');
  readonly status = signal<SpecStatus | ''>('');
  readonly fileName = signal<string | null>(null);
  readonly warnings = signal<string[]>([]);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  /** El nombre ya existía en el servidor: se pide confirmar antes de sobrescribir. */
  readonly clash = signal(false);

  private nameTouched = false;
  private lintTimer?: ReturnType<typeof setTimeout>;

  readonly nameProblem = computed(() => (this.name() && !isCapabilityName(this.name()) ? CAPABILITY_NAME_HINT : null));
  readonly exists = computed(() => this.existing().includes(this.name()));
  readonly canImport = computed(() => !!this.content().trim() && !!this.name() && !this.nameProblem() && !this.saving());

  onContent(text: string): void {
    this.content.set(text);
    this.clash.set(false);
    if (!this.nameTouched) this.name.set(suggestCapability(this.fileName(), text));
    clearTimeout(this.lintTimer);
    this.lintTimer = setTimeout(() => {
      if (!this.content().trim()) { this.warnings.set([]); return; }
      this.api.lint(this.content(), 'spec').subscribe({ next: (r) => this.warnings.set(r.warnings), error: () => undefined });
    }, 500);
  }

  onName(value: string): void {
    this.nameTouched = true;
    this.name.set(value);
    this.clash.set(false);
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.fileName.set(file.name);
      this.nameTouched = false;
      this.onContent(String(reader.result ?? ''));
    };
    reader.readAsText(file);
  }

  import(overwrite = false): void {
    if (!this.canImport()) return;
    this.saving.set(true); this.error.set(null);
    this.api.importSpec(this.workdir(), this.name(), this.content(), this.status() || null, overwrite).subscribe({
      next: (r) => this.closed.emit(r.capability),
      error: (err) => {
        this.saving.set(false);
        if (err?.status === 409) this.clash.set(true); else this.error.set(err?.error?.message ?? 'No se pudo importar la spec');
      },
    });
  }

  ngOnDestroy(): void { clearTimeout(this.lintTimer); }
}
