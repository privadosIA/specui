import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { LucideChevronDown, LucideCircleAlert, LucideCircleCheck, LucideFolder, LucideFolderOpen, LucideRefreshCw, LucideServer } from '@lucide/angular';
import { DesktopService } from '../../../services/desktop.service';
import { WorkdirService } from '../../../services/workdir.service';

export type WorkdirState = 'empty' | 'checking' | 'valid' | 'invalid';

/** La carpeta del proyecto: una ruta local o `ssh://…`, con su estado, los recientes y el explorador de carpetas remotas. */
@Component({
  selector: 'app-workdir-bar',
  imports: [LucideChevronDown, LucideCircleAlert, LucideCircleCheck, LucideFolder, LucideFolderOpen, LucideRefreshCw, LucideServer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workdir-bar.component.html',
  styleUrl: './workdir-bar.component.scss',
})
export class WorkdirBarComponent {
  private readonly workdirs = inject(WorkdirService);
  private readonly desktop = inject(DesktopService);

  readonly workdir = input.required<string>();
  readonly state = input<WorkdirState>('empty');
  /** Se está leyendo `openspec/` (gira el icono de releer). */
  readonly loading = input(false);

  readonly workdirChange = output<string>();
  readonly browseRemote = output<void>();
  readonly refresh = output<void>();

  readonly recents = this.workdirs.recents;
  /** Dentro de la app de escritorio hay un diálogo nativo para elegir carpetas locales; en el navegador no (no da la ruta absoluta). */
  readonly isDesktop = this.desktop.isDesktop();
  private readonly pathInput = viewChild.required<ElementRef<HTMLInputElement>>('pathInput');

  commit(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.workdirChange.emit(input.value);
    // Si quien lo usa no acepta el cambio (p. ej. hay texto sin guardar), el campo vuelve a mostrar la carpeta de siempre
    queueMicrotask(() => { input.value = this.workdir(); });
  }

  chooseRecent(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const value = select.value;
    select.value = '';
    if (value) this.workdirChange.emit(value);
  }

  /** «Carpeta local»: el diálogo de carpetas del sistema; la elegida se valida como cualquier otra. Cancelar no cambia nada. */
  async pickLocal(): Promise<void> {
    const path = await this.desktop.pickFolder();
    if (path) this.workdirChange.emit(path);
  }

  focus(): void {
    this.pathInput().nativeElement.focus();
  }
}
