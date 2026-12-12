import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RemoteService } from '../../../services/remote.service';
import { AutoAnimateDirective } from '../../../shared/directives/auto-animate.directive';
import { SettingsDraftErrors, SshHostSetting, SshTestResult } from '../../../shared/models';
import { MAX_LABEL_LENGTH, MAX_SSH_HOSTS } from '../../../shared/utils/settings-draft';

/** `testing` mientras corre la prueba; si no, lo que respondió el servidor. */
type RowTest = 'testing' | SshTestResult;

/**
 * Hosts SSH guardados (hasta 5): destino `usuario@host[:puerto]` y etiqueta. Se suman a los alias de `~/.ssh/config`
 * en «Carpeta remota». Nunca contraseñas: la autenticación es la del agente o la clave SSH del sistema.
 * Cada fila se puede probar con un `ssh` no interactivo, sin guardarla antes.
 */
@Component({
  selector: 'app-ssh-hosts-section',
  imports: [AutoAnimateDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ssh-hosts-section.component.html',
  styleUrl: './ssh-hosts-section.component.scss',
})
export class SshHostsSectionComponent {
  private readonly remote = inject(RemoteService);

  readonly hosts = input.required<SshHostSetting[]>();
  readonly errors = input.required<SettingsDraftErrors>();
  readonly disabled = input(false);
  readonly hostsChange = output<SshHostSetting[]>();

  readonly max = MAX_SSH_HOSTS;
  readonly maxLabel = MAX_LABEL_LENGTH;
  readonly canAdd = computed(() => this.hosts().length < MAX_SSH_HOSTS);

  /** Resultado de «Probar» por fila; se borra al editar el destino de esa fila o al quitar una (los índices se mueven). */
  readonly tests = signal<Record<number, RowTest>>({});

  setField(index: number, field: keyof SshHostSetting, value: string): void {
    this.hostsChange.emit(this.hosts().map((h, i) => (i === index ? { ...h, [field]: value } : h)));
    if (field === 'destination') this.tests.update(({ [index]: _gone, ...rest }) => rest);
  }

  add(): void {
    if (this.canAdd()) this.hostsChange.emit([...this.hosts(), { destination: '', label: '' }]);
  }

  remove(index: number): void {
    this.hostsChange.emit(this.hosts().filter((_, i) => i !== index));
    this.tests.set({});
  }

  canTest(index: number): boolean {
    const destination = this.hosts()[index]?.destination.trim();
    return !!destination && !this.errors().hosts[index]?.destination && this.tests()[index] !== 'testing';
  }

  test(index: number): void {
    if (!this.canTest(index)) return;
    const destination = this.hosts()[index].destination.trim();
    this.tests.update(t => ({ ...t, [index]: 'testing' }));
    const done = (result: SshTestResult) => this.tests.update(t => ({ ...t, [index]: result }));
    this.remote.test(destination).subscribe({
      next: done,
      error: () => done({ ok: false, reason: 'No se pudo comprobar: ¿está el servidor en marcha?' }),
    });
  }

  result(index: number): SshTestResult | null {
    const t = this.tests()[index];
    return t && t !== 'testing' ? t : null;
  }

  isTesting(index: number): boolean {
    return this.tests()[index] === 'testing';
  }
}
