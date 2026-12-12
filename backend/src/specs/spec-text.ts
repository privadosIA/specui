/**
 * Funciones puras sobre el texto de una spec (`spec.md`): nombre de capacidad, lint, nº de requisitos y propósito.
 */

/** Nombre de capacidad válido: kebab-case, empieza por letra o número, máximo 63 caracteres. */
export const CAPABILITY_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Normaliza a kebab-case ("User Auth" → "user-auth"); '' si no queda nada válido */
export function toCapabilityName(raw: string): string {
  const name = raw.trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);
  return CAPABILITY_NAME_RE.test(name) ? name : '';
}

/**
 * Comprobaciones del formato OpenSpec que el CLI `openspec validate` exige —
 * avisos para el usuario, no errores: nunca bloquean el guardado.
 */
export function lintSpec(content: string): string[] {
  const warnings: string[] = [];
  if (!/^#\s+\S/m.test(content)) warnings.push('Falta el título ("# <capacidad> Specification").');
  if (!/^##\s+Purpose\b/m.test(content)) warnings.push('Falta la sección "## Purpose".');
  if (!/^##\s+Requirements\b/m.test(content)) warnings.push('Falta la sección "## Requirements".');
  const reqs = content.split(/^###\s+Requirement:/m).slice(1);
  if (!reqs.length) warnings.push('No hay ningún "### Requirement:".');
  reqs.forEach(body => {
    const name = body.split('\n')[0].trim() || '(sin nombre)';
    const text = body.split(/^####\s+Scenario:/m)[0];
    if (!/\b(SHALL|MUST)\b/.test(text)) warnings.push(`"${name}": el requisito no contiene SHALL ni MUST.`);
    if (!/^####\s+Scenario:/m.test(body)) warnings.push(`"${name}": no tiene ningún "#### Scenario:".`);
  });
  if (/^###\s+Scenario:/m.test(content)) warnings.push('Hay escenarios con 3 "#": deben ser "#### Scenario:".');
  return warnings;
}

/** Número de requisitos de una spec */
export function countRequirements(content: string): number {
  return (content.match(/^###\s+Requirement:/gm) ?? []).length;
}

/** Primera línea útil de "## Purpose" — para resumir una spec */
export function specPurpose(content: string): string {
  const m = content.match(/^##\s+Purpose\s*\n+([^\n#][^\n]*)/m);
  return m ? m[1].trim().slice(0, 200) : '';
}
