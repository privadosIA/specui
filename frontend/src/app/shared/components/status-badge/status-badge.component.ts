import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SpecStatus } from '../../models';
import { statusLabel, statusTone } from '../../utils/specs-view';

/** Estado de una spec con su texto (nunca solo el color). Sin estado, muestra «Sin estado» apagado. */
@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './status-badge.component.html',
  styleUrl: './status-badge.component.scss',
})
export class StatusBadgeComponent {
  readonly status = input<SpecStatus | null | undefined>(null);

  readonly label = computed(() => statusLabel(this.status() ?? 'none'));
  readonly tone = computed(() => statusTone(this.status() ?? 'none'));
}
