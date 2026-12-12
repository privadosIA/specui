import { CAPABILITY_NAME_RE, countRequirements, lintSpec, specPurpose, toCapabilityName } from './spec-text';

const GOOD_SPEC = `# auth Specification

## Purpose
Login de usuarios.

## Requirements

### Requirement: Login
The system SHALL issue a token on valid credentials.

#### Scenario: Valid credentials
- **WHEN** the user posts valid credentials
- **THEN** a token is returned
`;

describe('spec-text', () => {
  it('toCapabilityName normaliza a kebab-case sin acentos', () => {
    expect(toCapabilityName('Gestión de Órdenes')).toBe('gestion-de-ordenes');
    expect(toCapabilityName('User Auth')).toBe('user-auth');
    expect(toCapabilityName('!!!')).toBe('');
  });

  it('CAPABILITY_NAME_RE rechaza separadores de ruta y nombres vacíos o largos', () => {
    expect(CAPABILITY_NAME_RE.test('mock-api')).toBe(true);
    for (const bad of ['', '../x', 'a/b', '-a', 'A', 'a b', 'x'.repeat(64)]) expect(CAPABILITY_NAME_RE.test(bad)).toBe(false);
  });

  it('lintSpec no avisa de una spec correcta', () => {
    expect(lintSpec(GOOD_SPEC)).toEqual([]);
  });

  it('lintSpec detecta lo que openspec validate rechazaría', () => {
    const bad = lintSpec('# x\n\n## Requirements\n\n### Requirement: A\nHace cosas.\n\n### Scenario: s\n- WHEN a\n').join('\n');
    expect(bad).toMatch(/Purpose/);
    expect(bad).toMatch(/SHALL ni MUST/);
    expect(bad).toMatch(/Scenario/);
    expect(bad).toMatch(/3 "#"/);
  });

  it('lintSpec avisa si no hay requisitos', () => {
    expect(lintSpec('# x\n\n## Purpose\nalgo\n\n## Requirements\n').join('\n')).toMatch(/ningún "### Requirement:"/);
  });

  it('countRequirements y specPurpose', () => {
    expect(countRequirements(GOOD_SPEC)).toBe(1);
    expect(countRequirements('nada')).toBe(0);
    expect(specPurpose(GOOD_SPEC)).toBe('Login de usuarios.');
    expect(specPurpose('# x\n')).toBe('');
  });
});
