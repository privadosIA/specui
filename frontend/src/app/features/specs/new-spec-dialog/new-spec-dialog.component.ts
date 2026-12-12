import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { CAPABILITY_NAME_HINT, isCapabilityName } from '../../../shared/utils/capability-name';

/** «Nueva spec»: una spec mínima y válida con `**Status: proposed**` (solo proyectos de líneas de estado). */
@Component({
  selector: 'app-new-spec-dialog',
  imports: [DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-spec-dialog.component.html',
  styleUrl: './new-spec-dialog.component.scss',
})
export class NewSpecDialogComponent {
  private readonly api = inject(SpecsManagerService);

  readonly workdir = input.required<string>();
  /** Capacidades que ya existen (para avisar antes de intentarlo). */
  readonly existing = input<string[]>([]);
  /** El nombre de la spec creada, o `null` si se cancela. */
  readonly closed = output<string | null>();

  readonly name = signal('');
  readonly purpose = signal('');
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly nameProblem = computed(() => {
    const name = this.name();
    if (!name) return null;
    if (!isCapabilityName(name)) return CAPABILITY_NAME_HINT;
    if (this.existing().includes(name)) return 'Ya existe una spec con ese nombre.';
    return null;
  });
  readonly canCreate = computed(() => !!this.name() && !this.nameProblem() && !this.saving());

  create(): void {
    if (!this.canCreate()) return;
    this.saving.set(true); this.error.set(null);
    this.api.create(this.workdir(), this.name(), this.purpose().trim() || undefined).subscribe({
      next: (r) => this.closed.emit(r.capability),
      error: (err) => { this.saving.set(false); this.error.set(err?.error?.message ?? 'No se pudo crear la spec'); },
    });
  }
}
