/**
 * Marca las secciones `ADDED|MODIFIED|REMOVED|RENAMED Requirements` de un delta
 * con una clase, para poder colorearlas. Pura, sobre el HTML ya renderizado
 * (separada de MarkdownRenderService para poder probarla sin cargar `marked`,
 * que es ESM y Jest no lo carga bajo Node 22).
 */
export function highlightDeltas(html: string): string {
  return html.replace(/<h2([^>]*)>\s*(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements/gi,
    (_m, attrs: string, kind: string) => `<h2${attrs} class="delta delta-${kind.toLowerCase()}">${kind.toUpperCase()} Requirements`);
}
