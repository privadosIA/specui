import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmService } from '../../../services/confirm.service';
import { DialogComponent } from '../dialog/dialog.component';

/** Pinta la pregunta pendiente de `ConfirmService`. Va una sola vez, en `AppComponent`. */
@Component({
  selector: 'app-confirm-host',
  imports: [DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './confirm-host.component.html',
  styleUrl: './confirm-host.component.scss',
})
export class ConfirmHostComponent {
  protected readonly confirm = inject(ConfirmService);
}
