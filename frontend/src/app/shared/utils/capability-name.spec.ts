import { isCapabilityName, suggestCapability } from './capability-name';

describe('capability-name', () => {
  it('acepta kebab-case y rechaza lo demás', () => {
    for (const ok of ['auth', 'user-auth', 'a1-b2', 'x']) expect(isCapabilityName(ok)).toBe(true);
    for (const bad of ['', 'User', 'user_auth', '-a', 'a-', 'a--b', 'a b', '../x', 'a/b', 'x'.repeat(64)]) expect(isCapabilityName(bad)).toBe(false);
  });

  it('sugiere el nombre del fichero', () => {
    expect(suggestCapability('Mi Spec Nueva.md', '')).toBe('mi-spec-nueva');
    expect(suggestCapability('pagos.markdown', '# otra cosa')).toBe('pagos');
  });

  it('si el fichero se llama spec.md, usa el título sin «Specification»', () => {
    expect(suggestCapability('spec.md', '# auth Specification\n')).toBe('auth');
    expect(suggestCapability(null, '# Gestión de Órdenes Spec\n\ntexto')).toBe('gestion-de-ordenes');
  });

  it('sin nada que sugerir da cadena vacía', () => {
    expect(suggestCapability(null, 'sin título')).toBe('');
  });
});
