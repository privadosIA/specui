import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SettingSource, SettingsDraft, SettingsDraftErrors, SettingsResponse } from '../../../shared/models';

const SOURCE_LABEL: Record<SettingSource, string> = {
  env: 'la variable de entorno',
  file: 'los ajustes',
  default: 'el valor por defecto',
};

/**
 * Puerto y interfaz en los que escucha el backend. Se aplican al reiniciarlo: nada de esto cambia en caliente.
 * Una variable de entorno (`PORT`/`HOST`) manda sobre lo guardado, y aquí se dice cuándo es el caso.
 */
@Component({
  selector: 'app-server-section',
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './server-section.component.html',
  styleUrl: './server-section.component.scss',
})
export class ServerSectionComponent {
  readonly server = input.required<SettingsDraft['server']>();
  readonly info = input.required<SettingsResponse['server']>();
  readonly errors = input.required<SettingsDraftErrors>();
  /** La interfaz que se usará deja la API al alcance de la red. */
  readonly exposed = input(false);
  readonly disabled = input(false);
  /** Dentro de la app de escritorio la gestiona ella: el puerto y la interfaz no se editan. */
  readonly desktop = input(false);
  readonly serverChange = output<SettingsDraft['server']>();

  sourceLabel(source: SettingSource): string {
    return SOURCE_LABEL[source];
  }

  set(field: 'port' | 'host', value: string): void {
    this.serverChange.emit({ ...this.server(), [field]: value });
  }
}
