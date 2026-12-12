import { Injectable, SecurityContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { marked } from 'marked';
import { highlightDeltas } from '../shared/utils/delta-highlight';

/**
 * Markdown → HTML ya saneado, con `marked` + `DomSanitizer`.
 */
@Injectable({ providedIn: 'root' })
export class MarkdownRenderService {
  constructor(private readonly sanitizer: DomSanitizer) {}

  render(markdown: string, opts: { deltas?: boolean } = {}): string {
    const html = marked.parse(markdown, { async: false }) as string;
    return this.sanitizer.sanitize(SecurityContext.HTML, opts.deltas ? highlightDeltas(html) : html) ?? '';
  }
}
