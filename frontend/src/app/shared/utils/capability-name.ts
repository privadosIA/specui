/** Nombre de capacidad en kebab-case: minúsculas, números y guiones sueltos entre palabras. */
export const CAPABILITY_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const CAPABILITY_NAME_HINT = 'Solo minúsculas, números y guiones (kebab-case), p. ej. «user-auth».';

export function isCapabilityName(name: string): boolean {
  return name.length <= 63 && CAPABILITY_NAME_RE.test(name);
}

const slug = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Nombre sugerido para una spec importada: el del fichero, o si no sirve el primer título (`# auth Specification` → `auth`). */
export function suggestCapability(fileName: string | null, content: string): string {
  const fromFile = fileName ? slug(fileName.replace(/\.(md|markdown)$/i, '')) : '';
  if (fromFile && fromFile !== 'spec') return fromFile;
  const heading = /^#\s+(.+?)\s*$/m.exec(content)?.[1] ?? '';
  return slug(heading.replace(/\s+(specification|spec)$/i, ''));
}
