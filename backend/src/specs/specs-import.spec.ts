import { groupChanges } from './specs-import';

const f = (path: string, size = 10) => ({ path, size });

describe('groupChanges', () => {
  it('una carpeta con proposal/tasks/design ES un cambio y se llama como la carpeta', () => {
    const r = groupChanges([f('proposal.md'), f('tasks.md', 5), f('specs/auth/spec.md'), f('.openspec.yaml')], 'add-x');
    expect(r.single).toBe(true);
    expect(r.changes).toEqual([{ id: 'add-x', files: 4, bytes: 35, skippedFiles: 0, hasProposal: true, hasTasks: true }]);
  });

  it('una carpeta de cambios da uno por subcarpeta con marcador; el resto se ignora y los sueltos no cuentan', () => {
    const r = groupChanges([
      f('README-vector.md'), f('b-change/proposal.md'), f('b-change/specs/x/spec.md'), f('a-change/tasks.md'),
      f('notas/algo.md'), f('c-change/design.md'),
    ], 'changes');
    expect(r.single).toBe(false);
    expect(r.changes.map(c => [c.id, c.files, c.hasProposal, c.hasTasks])).toEqual([
      ['a-change', 1, false, true], ['b-change', 2, true, false], ['c-change', 1, false, false],
    ]);
    expect(r.ignored).toEqual(['notas']);
  });

  it('deja fuera .git y node_modules, y cuenta aparte lo que pasa del tope de tamaño', () => {
    const r = groupChanges([f('c/proposal.md'), f('c/.git/HEAD'), f('c/node_modules/x/index.js'), f('c/grande.bin', 5 * 1024 * 1024)], 'r');
    expect(r.changes[0]).toMatchObject({ id: 'c', files: 1, skippedFiles: 1 });
  });
});
