import {
  rewriteStatusLine, lintDelta,
  changeTitle, countDeltas, countRequirementHeadings, parseArchiveId, parseOpenspecCreated, parseStatusLine,
  parseTasks, purposeInfo, resolveDirs, summarizeTasks,
} from './openspec-parse';

describe('parseStatusLine', () => {
  it('lee el estado, la nota y la primera fecha (convención existente)', () => {
    const s = parseStatusLine('# git-worktree Specification\n\n## Purpose\n\n**Status: implemented** (2026-12-10): aislamiento hecho.\n\n## Requirements\n');
    expect(s).toEqual({ status: 'implemented', note: '(2026-12-10): aislamiento hecho.', date: '2026-12-10' });
  });

  it('acepta los cuatro valores y no distingue mayúsculas', () => {
    for (const v of ['proposed', 'in-progress', 'implemented', 'archived']) {
      expect(parseStatusLine(`**STATUS: ${v}**`)?.status).toBe(v);
    }
  });

  it('sin línea, o con un valor desconocido → sin estado (nunca se adivina)', () => {
    expect(parseStatusLine('# x\n\n## Purpose\ntexto\n')).toBeNull();
    expect(parseStatusLine('**Status: draft**')).toBeNull();
    expect(parseStatusLine('**Status: Phases 1, 2 and 3 implemented** (2026-12-11)')).toBeNull();
  });

  it('la PRIMERA línea que coincide manda, aunque su valor no sea conocido', () => {
    expect(parseStatusLine('**Status: draft**\n**Status: implemented**')).toBeNull();
  });

  it('una línea dentro de un bloque de código (``` o ~~~) no es un estado', () => {
    expect(parseStatusLine('Ejemplo:\n\n```md\n**Status: implemented**\n```\n')).toBeNull();
    expect(parseStatusLine('~~~\n**Status: proposed**\n~~~\n\n**Status: in-progress**')?.status).toBe('in-progress');
  });

  it('solo cuenta antes de `## Requirements`', () => {
    expect(parseStatusLine('## Purpose\nx\n\n## Requirements\n\n**Status: implemented**')).toBeNull();
  });

  it('CRLF', () => {
    expect(parseStatusLine('## Purpose\r\n\r\n**Status: proposed** (2026-01-02)\r\n')).toEqual({ status: 'proposed', note: '(2026-01-02)', date: '2026-01-02' });
  });
});

describe('parseTasks / summarizeTasks', () => {
  const sample = [
    '# Tasks',
    '',
    '- [x] suelta antes de cualquier grupo',
    '',
    '## 1. Contract, client',
    '',
    '- [x] 1.1 Root `package.json`',
    '- [ ] 1.2 @agente no es etiqueta si no va pegada a la casilla',
    '- [ ] @agente 1.3 Implementar',
    '',
    '## Para ti',
    '- [ ] @yo Revisar',
    '- [X] @me Decidir',
    '- [ ] @agent Probar',
    '### Subtítulo que no abre grupo',
    '- [ ] sigue en el grupo anterior',
  ].join('\n');

  it('grupos, casillas, etiquetas de dueño y números de línea', () => {
    const g = parseTasks(sample);
    expect(g.map(x => x.title)).toEqual([null, '1. Contract, client', 'Para ti']);
    expect(g[0].items).toEqual([{ line: 2, checked: true, owner: undefined, text: 'suelta antes de cualquier grupo' }]);
    expect(g[1].items.map(i => [i.checked, i.owner, i.text])).toEqual([
      [true, undefined, '1.1 Root `package.json`'],
      [false, undefined, '1.2 @agente no es etiqueta si no va pegada a la casilla'],
      [false, 'agente', '1.3 Implementar'],
    ]);
    expect(g[2].items.map(i => [i.checked, i.owner])).toEqual([[false, 'yo'], [true, 'yo'], [false, 'agente'], [false, undefined]]);
    // `line` apunta a la línea REAL del fichero (la que tocará marcar una casilla)
    const lines = sample.split('\n');
    for (const grp of g) for (const it of grp.items) expect(lines[it.line]).toMatch(/\[[ xX]\]/);
  });

  it('resumen: total, hechas, mías y mías hechas', () => {
    expect(summarizeTasks(parseTasks(sample))).toEqual({ total: 8, done: 3, mine: 2, mineDone: 1 });
    expect(summarizeTasks(parseTasks('sin tareas'))).toEqual({ total: 0, done: 0, mine: 0, mineDone: 0 });
  });

  it('una casilla dentro de un bloque de código no cuenta', () => {
    expect(parseTasks('```\n- [ ] ejemplo\n```\n- [ ] real')[0].items).toHaveLength(1);
  });

  it('CRLF y formato numerado de OpenSpec', () => {
    const g = parseTasks('## 1. A\r\n\r\n- [x] 1.1 uno\r\n- [ ] 1.2 dos\r\n');
    expect(g[0].items.map(i => i.text)).toEqual(['1.1 uno', '1.2 dos']);
  });
});

describe('countDeltas', () => {
  it('cuenta los requisitos de cada tipo de sección', () => {
    const c = countDeltas([
      '# Spec Delta', '## Purpose', 'x',
      '## ADDED Requirements', '### Requirement: a', '### Requirement: b',
      '## MODIFIED Requirements', '### Requirement: c',
      '## REMOVED Requirements', '### Requirement: d', '### Requirement: e', '### Requirement: f',
      '## RENAMED Requirements', '- FROM: `### Requirement: x`', '- TO: `### Requirement: y`',
      '- FROM: `### Requirement: p`', '- TO: `### Requirement: q`',
    ].join('\n'));
    expect(c).toEqual({ added: 2, modified: 1, removed: 3, renamed: 2 });
  });

  it('un requisito fuera de una sección de delta, o dentro de un bloque de código, no cuenta', () => {
    expect(countDeltas('## Requirements\n### Requirement: x\n## ADDED Requirements\n```\n### Requirement: y\n```')).toEqual({ added: 0, modified: 0, removed: 0, renamed: 0 });
  });
});

describe('purposeInfo / requisitos', () => {
  it('primer párrafo del Purpose', () => {
    expect(purposeInfo('# x\n\n## Purpose\nPrimera línea\nsegunda.\n\nOtro párrafo\n\n## Requirements\n')).toEqual({ purpose: 'Primera línea segunda.', isPlaceholder: false });
  });
  it('detecta el relleno que deja el archivado', () => {
    const p = purposeInfo('## Purpose\nTBD - created by archiving change extract-animation-dataset-lib. Update Purpose after archive.\n\n## Requirements');
    expect(p.isPlaceholder).toBe(true);
  });
  it('sin Purpose → vacío, no relleno', () => {
    expect(purposeInfo('# x\n')).toEqual({ purpose: '', isPlaceholder: false });
  });
  it('cuenta los encabezados de requisito sin contar los de ejemplos en bloques de código', () => {
    expect(countRequirementHeadings('### Requirement: a\n```\n### Requirement: b\n```\n### Requirement: c')).toBe(2);
  });
});

describe('cambios', () => {
  it('id de archivo → fecha y nombre', () => {
    expect(parseArchiveId('2026-10-31-add-dashboard-generator')).toEqual({ date: '2026-10-31', name: 'add-dashboard-generator' });
    expect(parseArchiveId('add-thing')).toEqual({ name: 'add-thing' });
  });
  it('`created` de .openspec.yaml', () => {
    expect(parseOpenspecCreated('schema: spec-driven\ncreated: 2026-10-31\n')).toBe('2026-10-31');
    expect(parseOpenspecCreated('created: "2026-01-02"')).toBe('2026-01-02');
    expect(parseOpenspecCreated('schema: x')).toBeUndefined();
  });
  it('título: el primer encabezado si dice algo; si es el genérico, la primera frase de Why', () => {
    expect(changeTitle('# Change: Añadir el generador\n\n## Why\nx')).toBe('Añadir el generador');
    expect(changeTitle('# Proposal\n\n## Why\n\nThe media server is one. The rest is long.\n\n## What Changes')).toBe('The media server is one.');
    expect(changeTitle('## Why\nSolo una frase.')).toBe('Solo una frase.');
    expect(changeTitle('# Proposal\n')).toBeUndefined();
    expect(changeTitle(undefined)).toBeUndefined();
  });
});

describe('resolveDirs', () => {
  it('por defecto, o desde config.json', () => {
    expect(resolveDirs(null)).toEqual({ specsDir: 'openspec/specs', changesDir: 'openspec/changes' });
    expect(resolveDirs('{"specs_dir":"openspec/especificaciones","changes_dir":"openspec/cambios/"}')).toEqual({ specsDir: 'openspec/especificaciones', changesDir: 'openspec/cambios' });
  });
  it('rechaza rutas absolutas, con `..` o de Windows, y un JSON roto', () => {
    for (const bad of ['/etc', '../fuera', 'openspec/../../x', 'C:\\x', '']) {
      expect(resolveDirs(JSON.stringify({ specs_dir: bad, changes_dir: bad }))).toEqual({ specsDir: 'openspec/specs', changesDir: 'openspec/changes' });
    }
    expect(resolveDirs('{no es json')).toEqual({ specsDir: 'openspec/specs', changesDir: 'openspec/changes' });
  });
});

describe('rewriteStatusLine', () => {
  const BASE = '# auth Specification\n\n## Purpose\nLogin de usuarios.\n\n## Requirements\n### Requirement: Login\nSHALL.\n';
  const D = '2026-12-11';

  it('inserta la línea al final de Purpose, con huecos, sin tocar nada más', () => {
    const r = rewriteStatusLine(BASE, 'proposed', undefined, D);
    expect(r).toBe('# auth Specification\n\n## Purpose\nLogin de usuarios.\n\n**Status: proposed** (2026-12-11)\n\n## Requirements\n### Requirement: Login\nSHALL.\n');
    expect(parseStatusLine(r)).toMatchObject({ status: 'proposed', date: D });
  });

  it('inserta tras el encabezado cuando Purpose va pegado al siguiente', () => {
    const r = rewriteStatusLine('# x\n## Purpose\nTexto.\n## Requirements\n', 'in-progress', 'a medias', D);
    expect(r).toBe('# x\n## Purpose\nTexto.\n\n**Status: in-progress** (2026-12-11): a medias\n\n## Requirements\n');
  });

  it('sustituye la existente en el sitio (cualquier valor, también uno desconocido) y la nota anterior no se arrastra', () => {
    const src = BASE.replace('Login de usuarios.\n', 'Login de usuarios.\n\n**Status: in-progress** (2026-01-01): viejo\n');
    expect(rewriteStatusLine(src, 'implemented', undefined, D)).toContain('\n**Status: implemented** (2026-12-11)\n');
    expect(rewriteStatusLine(src, 'implemented', undefined, D)).not.toContain('viejo');
    const odd = BASE.replace('Login de usuarios.\n', 'Login de usuarios.\n\n**Status: wip** (x)\n');
    expect(rewriteStatusLine(odd, 'proposed', undefined, D)).toContain('**Status: proposed** (2026-12-11)');
  });

  it('null la quita sin dejar dos huecos seguidos; sin línea no hace nada', () => {
    const withLine = rewriteStatusLine(BASE, 'proposed', undefined, D);
    expect(rewriteStatusLine(withLine, null, undefined, D)).toBe(BASE);
    expect(rewriteStatusLine(BASE, null, undefined, D)).toBe(BASE);
  });

  it('respeta CRLF (la línea nueva y el hueco llevan \\r) y no mira dentro de bloques de código ni después de Requirements', () => {
    const crlf = BASE.replace(/\n/g, '\r\n');
    const r = rewriteStatusLine(crlf, 'proposed', undefined, D);
    expect(r).toBe(rewriteStatusLine(BASE, 'proposed', undefined, D).replace(/\n/g, '\r\n'));
    const fenced = '# x\n\n## Purpose\n```\n**Status: implemented** (a)\n```\n\n## Requirements\n**Status: implemented** (b)\n';
    const out = rewriteStatusLine(fenced, 'proposed', undefined, D);
    expect(out).toContain('```\n**Status: implemented** (a)\n```\n\n**Status: proposed**');
    expect(out).toContain('## Requirements\n**Status: implemented** (b)');
  });

  it('sin Purpose la pone tras el título; sin título, al principio', () => {
    expect(rewriteStatusLine('# x\n\n## Requirements\n', 'proposed', undefined, D)).toBe('# x\n\n**Status: proposed** (2026-12-11)\n\n## Requirements\n');
    expect(rewriteStatusLine('texto\n', 'proposed', undefined, D)).toBe('**Status: proposed** (2026-12-11)\n\ntexto\n');
  });
});

describe('lintDelta', () => {
  it('avisa de lo que el CLI exigiría y calla con un delta correcto', () => {
    expect(lintDelta('texto')).toEqual(expect.arrayContaining([expect.stringMatching(/Falta una sección/)]));
    const bad = lintDelta('## ADDED Requirements\n### Requirement: A\nsin la palabra clave\n');
    expect(bad.join('|')).toMatch(/SHALL ni MUST/);
    expect(bad.join('|')).toMatch(/Scenario/);
    const good = '## ADDED Requirements\n### Requirement: A\nThe system SHALL do it.\n\n#### Scenario: ok\n- **WHEN** x\n- **THEN** y\n\n## REMOVED Requirements\n### Requirement: B\n';
    expect(lintDelta(good)).toEqual([]);
  });
});
