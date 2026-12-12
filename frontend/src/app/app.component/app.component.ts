import { ChangeDetectionStrategy, Component, ComponentRef, ViewContainerRef, computed, effect, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LucideMonitor, LucideMoon, LucideSun } from '@lucide/angular';
import { ContextMenuService } from '../services/context-menu.service';
import { ThemeService } from '../services/theme.service';
import { ConfirmHostComponent } from '../shared/components/confirm-host/confirm-host.component';

const THEME_LABEL = { system: 'Tema del sistema', light: 'Tema claro', dark: 'Tema oscuro' } as const;

@Component({
  selector: 'app-root',
  imports: [ConfirmHostComponent, RouterOutlet, LucideMonitor, LucideMoon, LucideSun],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  private readonly theme = inject(ThemeService);

  private readonly viewContainer = inject(ViewContainerRef);
  private readonly contextMenu = inject(ContextMenuService);
  private contextMenuHost: ComponentRef<unknown> | null = null;
  private mountingMenu = false;
  private settingsDialog: ComponentRef<unknown> | null = null;
  private opening = false;

  readonly mode = this.theme.mode;
  readonly themeLabel = computed(() => THEME_LABEL[this.theme.mode()]);

  constructor() {
    // El menú contextual se descarga y se monta la primera vez que se abre uno.
    effect(() => {
      if (this.contextMenu.state() && !this.contextMenuHost && !this.mountingMenu) void this.mountContextMenu();
    });
  }

  private async mountContextMenu(): Promise<void> {
    this.mountingMenu = true;
    try {
      const { ContextMenuHostComponent } = await import('../shared/components/context-menu-host/context-menu-host.component');
      this.contextMenuHost = this.viewContainer.createComponent(ContextMenuHostComponent);
    } finally {
      this.mountingMenu = false;
    }
  }

  cycleTheme(): void {
    this.theme.cycle();
  }

  /** Ajustes se descarga al abrirlo por primera vez (no pesa en la carga inicial) y se destruye al cerrarlo. */
  async openSettings(): Promise<void> {
    if (this.settingsDialog || this.opening) return;
    this.opening = true;
    try {
      const { SettingsDialogComponent } = await import('../features/settings/settings-dialog/settings-dialog.component');
      const dialog = this.viewContainer.createComponent(SettingsDialogComponent);
      this.settingsDialog = dialog;
      dialog.instance.closed.subscribe(() => {
        dialog.destroy();
        this.settingsDialog = null;
      });
    } finally {
      this.opening = false;
    }
  }
}
