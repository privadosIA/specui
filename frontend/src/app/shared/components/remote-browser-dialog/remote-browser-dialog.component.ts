import { ChangeDetectionStrategy, Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { LucideArrowLeft, LucideArrowUp, LucideCheck, LucideFolder, LucideFolderPlus, LucideX } from '@lucide/angular';
import { RemoteService } from '../../../services/remote.service';
import { SshConfigHost } from '../../models';
import { DialogComponent } from '../dialog/dialog.component';

/**
 * Elegir una carpeta de otra máquina por SSH: se escoge el host (un alias de `~/.ssh/config` o `usuario@host[:puerto]`),
 * se navega por sus carpetas y se devuelve un `ssh://host/ruta`. Solo se listan carpetas.
 */
@Component({
  selector: 'app-remote-browser-dialog',
  imports: [DialogComponent, LucideArrowLeft, LucideArrowUp, LucideCheck, LucideFolder, LucideFolderPlus, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './remote-browser-dialog.component.html',
  styleUrl: './remote-browser-dialog.component.scss',
})
export class RemoteBrowserDialogComponent implements OnInit {
  private readonly remote = inject(RemoteService);

  readonly folderChosen = output<string>();
  readonly closed = output<void>();

  readonly hosts = signal<SshConfigHost[]>([]);
  /** Los de `~/.ssh/config` y los guardados en Ajustes, en dos grupos del desplegable. */
  readonly configHosts = computed(() => this.hosts().filter(h => h.source !== 'saved'));
  readonly savedHosts = computed(() => this.hosts().filter(h => h.source === 'saved'));
  readonly hostsLoading = signal(false);

  /** '' = usar `manualHost` (campo libre); si no, el alias elegido del desplegable. */
  readonly selectedAlias = signal('');
  readonly manualHost = signal('');
  readonly activeHost = computed(() => this.selectedAlias() || this.manualHost().trim());

  readonly browsing = signal(false);
  readonly currentPath = signal('');
  readonly pathDraft = signal('');
  readonly entries = signal<string[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly creatingFolder = signal(false);
  readonly newFolderName = signal('');
  readonly creating = signal(false);

  ngOnInit(): void {
    this.hostsLoading.set(true);
    this.remote.sshHosts().subscribe({
      next: ({ hosts }) => { this.hosts.set(hosts); this.hostsLoading.set(false); },
      error: () => this.hostsLoading.set(false),
    });
  }

  hostLabel(h: SshConfigHost): string {
    if (h.source === 'saved') return h.label ? `${h.label} (${h.alias})` : h.alias;
    return h.hostName ? `${h.alias} (${h.user ? h.user + '@' : ''}${h.hostName})` : h.alias;
  }

  startBrowse(): void {
    const host = this.activeHost();
    if (host) this.load(host, undefined);
  }

  backToHostPick(): void {
    this.browsing.set(false);
    this.entries.set([]);
    this.error.set(null);
  }

  enterFolder(name: string): void {
    this.load(this.activeHost(), this.child(name));
  }

  goUp(): void {
    const parent = this.currentPath().replace(/\/+$/, '').split('/').slice(0, -1).join('/');
    this.load(this.activeHost(), parent || '/');
  }

  goToDraft(): void {
    this.load(this.activeHost(), this.pathDraft());
  }

  confirm(): void {
    this.folderChosen.emit(`ssh://${this.activeHost()}${this.currentPath()}`);
  }

  startCreateFolder(): void {
    this.creatingFolder.set(true);
    this.newFolderName.set('');
  }

  cancelCreateFolder(): void {
    this.creatingFolder.set(false);
  }

  /** Crea la carpeta y entra directamente en ella. */
  confirmCreateFolder(): void {
    const name = this.newFolderName().trim();
    if (!name) return;
    const path = this.child(name);
    this.creating.set(true);
    this.error.set(null);
    this.remote.mkdir(this.activeHost(), path).subscribe({
      next: () => { this.creating.set(false); this.creatingFolder.set(false); this.load(this.activeHost(), path); },
      error: (err) => { this.creating.set(false); this.error.set(err?.error?.message ?? 'No se pudo crear la carpeta'); },
    });
  }

  private child(name: string): string {
    const base = this.currentPath().endsWith('/') ? this.currentPath() : `${this.currentPath()}/`;
    return `${base}${name}`;
  }

  private load(host: string, path: string | undefined): void {
    this.loading.set(true);
    this.error.set(null);
    this.remote.browse(host, path).subscribe({
      next: ({ path: resolved, entries }) => {
        this.browsing.set(true);
        this.currentPath.set(resolved);
        this.pathDraft.set(resolved);
        this.entries.set(entries);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'No se pudo explorar esa ruta');
        this.loading.set(false);
      },
    });
  }
}
