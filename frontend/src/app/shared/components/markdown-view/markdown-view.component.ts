import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MarkdownRenderService } from '../../../services/markdown-render.service';

/** Markdown ya renderizado y saneado. Con `deltas`, resalta las secciones ADDED/MODIFIED/REMOVED/RENAMED. */
@Component({
  selector: 'app-markdown-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './markdown-view.component.html',
  styleUrl: './markdown-view.component.scss',
})
export class MarkdownViewComponent {
  private readonly markdown = inject(MarkdownRenderService);

  readonly content = input.required<string>();
  readonly deltas = input(false);

  readonly html = computed(() => this.markdown.render(this.content(), { deltas: this.deltas() }));
}
