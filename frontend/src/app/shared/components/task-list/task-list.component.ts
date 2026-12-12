import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TaskGroup, TaskItem } from '../../models';
import { ContextMenuDirective, ContextMenuRequest } from '../../directives/context-menu.directive';
import { ProgressBarComponent } from '../progress-bar/progress-bar.component';

export interface TaskToggle { item: TaskItem; checked: boolean }
export interface TaskMenuRequest { item: TaskItem; request: ContextMenuRequest }

/**
 * Las tareas de un `tasks.md` como casillas, por grupos y con su progreso. Con `readonly` (un cambio archivado,
 * o cuando aún no se edita) las casillas se ven pero no se pueden pulsar.
 */
@Component({
  selector: 'app-task-list',
  imports: [ContextMenuDirective, ProgressBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-list.component.html',
  styleUrl: './task-list.component.scss',
})
export class TaskListComponent {
  readonly groups = input<TaskGroup[] | null>(null);
  readonly readonly = input(true);
  /** Mensaje de un guardado fallido (la casilla ya volvió a como estaba). */
  readonly error = input<string | null>(null);

  readonly toggled = output<TaskToggle>();
  /** Botón derecho sobre una tarea: quien lo recibe decide las entradas. */
  readonly taskMenu = output<TaskMenuRequest>();

  doneIn(group: TaskGroup): number {
    return group.items.filter(i => i.checked).length;
  }

  onChange(item: TaskItem, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.toggled.emit({ item, checked: input.checked });
  }
}
