import { ChangeDetectionStrategy, Component, OnInit, computed, inject, linkedSignal, output, signal } from '@angular/core';
import { ConfirmService } from '../../../services/confirm.service';
import { DesktopService } from '../../../services/desktop.service';
import { SettingsSaveError, SettingsService } from '../../../services/settings.service';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { SettingsDraft, SshHostSetting, StoredSettings } from '../../../shared/models';
import { draftErrors, hasDraftErrors, isDraftDirty, isExposedHost, toDraft, toPatch } from '../../../shared/utils/settings-draft';
import { ServerSectionComponent } from '../server-section/server-section.component';
import { SshHostsSectionComponent } from '../ssh-hosts-section/ssh-hosts-section.component';

/**
 * «Ajustes»: hosts SSH guardados y puerto/interfaz del servidor, en `~/.specui/settings.json`. Se edita una copia (el
 * borrador) y solo se guarda al pulsar «Guardar»; cerrar con cambios pregunta antes de perderlos.
 */
@Component({
  selector: 'app-settings-dialog',
  imports: [DialogComponent, ServerSectionComponent, SshHostsSectionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-dialog.component.html',
  styleUrl: './settings-dialog.component.scss',
})
export class SettingsDialogComponent implements OnInit {
  private readonly api = inject(SettingsService);
  private readonly confirm = inject(ConfirmService);
  /** Dentro de la app de escritorio, «Servidor» no es editable (lo gestiona la app). */
  readonly desktop = inject(DesktopService).isDesktop();

  readonly closed = output<void>();

  readonly response = this.api.settings;
  readonly loading = this.api.loading;
  readonly loadError = this.api.loadError;

  /** Lo guardado, como `computed` para que el borrador solo se reinicie cuando el servidor devuelve otra cosa. */
  private readonly stored = computed<StoredSettings | null>(() => this.response()?.settings ?? null);
  readonly savedDraft = computed<SettingsDraft | null>(() => {
    const stored = this.stored();
    return stored ? toDraft(stored) : null;
  });

  /** La copia que se edita. Se rehace al cargar y tras guardar; la computación no lee nada más (ver trampa de `linkedSignal`). */
  readonly draft = linkedSignal<StoredSettings | null, SettingsDraft | null>({
    source: this.stored,
    computation: (stored) => (stored ? toDraft(stored) : null),
  });

  readonly errors = computed(() => {
    const draft = this.draft();
    return draft ? draftErrors(draft) : null;
  });
  readonly dirty = computed(() => {
    const draft = this.draft();
    const saved = this.savedDraft();
    return !!draft && !!saved && isDraftDirty(draft, saved);
  });

  readonly saving = signal(false);
  readonly saveError = signal<SettingsSaveError | null>(null);
  /** Tras guardar: `null` = nada que avisar; `true` = cambió el puerto o la interfaz, que piden reiniciar. */
  readonly savedNotice = signal<{ restart: boolean } | null>(null);

  readonly canSave = computed(() => {
    const errors = this.errors();
    return this.dirty() && !!errors && !hasDraftErrors(errors) && !this.saving();
  });

  /** La interfaz que se usará: la del entorno si manda, y si no la del borrador (vacía = 127.0.0.1). */
  readonly exposed = computed(() => {
    const info = this.response()?.server.host;
    const draft = this.draft();
    if (!info || !draft) return false;
    return isExposedHost(info.source === 'env' ? info.effective : draft.server.host);
  });

  ngOnInit(): void {
    this.api.settings.set(null);
    this.load();
  }

  load(): void {
    this.api.load();
  }

  setServer(server: SettingsDraft['server']): void {
    this.edit(draft => ({ ...draft, server }));
  }

  setHosts(sshHosts: SshHostSetting[]): void {
    this.edit(draft => ({ ...draft, sshHosts }));
  }

  private edit(change: (draft: SettingsDraft) => SettingsDraft): void {
    this.draft.update(draft => (draft ? change(draft) : draft));
    this.saveError.set(null);
    this.savedNotice.set(null);
  }

  save(): void {
    const draft = this.draft();
    if (!draft || !this.canSave()) return;
    const before = JSON.stringify(this.stored()?.server ?? {});
    this.saving.set(true);
    this.saveError.set(null);
    this.api.save(toPatch(draft)).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.savedNotice.set({ restart: JSON.stringify(r.settings.server) !== before });
      },
      error: (err) => {
        this.saving.set(false);
        this.saveError.set(this.api.saveError(err));
      },
    });
  }

  /** Esc, clic en el fondo, ✕ o «Cerrar»: con cambios sin guardar, pregunta antes de perderlos. */
  async requestClose(): Promise<void> {
    if (this.dirty()) {
      const discard = await this.confirm.ask({
        title: 'Cambios sin guardar',
        message: 'Has cambiado los ajustes y no los has guardado. Si cierras, se pierden.',
        confirmLabel: 'Cerrar sin guardar',
        cancelLabel: 'Seguir editando',
        danger: true,
      });
      if (!discard) return;
    }
    this.closed.emit();
  }
}
