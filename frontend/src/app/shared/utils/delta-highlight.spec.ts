import { highlightDeltas } from './delta-highlight';

describe('highlightDeltas', () => {
  it('marca los encabezados de las cuatro secciones, sin tocar el resto', () => {
    const html = '<h2>Purpose</h2><h2>ADDED Requirements</h2><h3>Requirement: x</h3><h2>Modified Requirements</h2><h2 id="r">REMOVED Requirements</h2><h2>RENAMED Requirements</h2>';
    const out = highlightDeltas(html);
    expect(out).toContain('<h2>Purpose</h2>');
    expect(out).toContain('<h2 class="delta delta-added">ADDED Requirements');
    expect(out).toContain('<h2 class="delta delta-modified">MODIFIED Requirements');
    expect(out).toContain('<h2 id="r" class="delta delta-removed">REMOVED Requirements');
    expect(out).toContain('<h2 class="delta delta-renamed">RENAMED Requirements');
    expect(out).toContain('<h3>Requirement: x</h3>');
  });
});
