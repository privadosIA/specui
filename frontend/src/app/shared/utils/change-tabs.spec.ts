import { changeTabGroups, deltaOf, deltaSummary, groupOf, itemLabel, pickTab, tabFor } from './change-tabs';

describe('change-detail', () => {
  describe('tabFor', () => {
    it('da nombre a los artefactos conocidos y a los deltas', () => {
      expect(tabFor('proposal.md').label).toBe('Proposal');
      expect(tabFor('design.md').label).toBe('Design');
      expect(tabFor('tasks.md').label).toBe('Tasks');
      expect(tabFor('specs/auth/spec.md').label).toBe('Δ auth');
    });

    it('un fichero cualquiera se llama como su ruta', () => {
      expect(tabFor('notas/otro.md').label).toBe('notas/otro.md');
      expect(tabFor('specs/a/b/spec.md').label).toBe('specs/a/b/spec.md');
    });
  });

  describe('pickTab', () => {
    const paths = ['proposal.md', 'tasks.md', 'specs/auth/spec.md', 'specs/db/spec.md'];

    it('abre el fichero pedido si existe', () => {
      expect(pickTab(paths, 'tasks.md', null)).toBe('tasks.md');
    });

    it('si no, el delta de la capacidad pedida', () => {
      expect(pickTab(paths, null, 'db')).toBe('specs/db/spec.md');
      expect(pickTab(paths, 'no-existe.md', 'db')).toBe('specs/db/spec.md');
    });

    it('si no hay petición válida, la primera', () => {
      expect(pickTab(paths, null, null)).toBe('proposal.md');
      expect(pickTab(paths, 'x.md', 'nada')).toBe('proposal.md');
    });

    it('sin ficheros no hay pestaña', () => {
      expect(pickTab([], null, null)).toBeNull();
    });
  });

  describe('pestañas agrupadas', () => {
    const many = ['proposal.md', 'design.md', 'tasks.md', ...Array.from({ length: 11 }, (_, i) => `specs/cap-${i}/spec.md`)];

    it('con muchos deltas hay siempre las mismas pestañas: Proposal · Design · Tasks · Specs (N)', () => {
      expect(changeTabGroups(many).map(g => g.label)).toEqual(['Proposal', 'Design', 'Tasks', 'Specs (11)']);
      expect(changeTabGroups(many)[3].paths).toHaveLength(11);
    });

    it('omite las pestañas sin ficheros, en este orden fijo aunque lleguen desordenadas', () => {
      expect(changeTabGroups(['tasks.md', 'specs/a/spec.md', 'proposal.md']).map(g => g.id)).toEqual(['proposal', 'tasks', 'specs']);
      expect(changeTabGroups(['specs/a/spec.md']).map(g => g.id)).toEqual(['specs']);
      expect(changeTabGroups([])).toEqual([]);
    });

    it('«Otros (N)» solo existe con ficheros que no son proposal, design, tasks ni delta', () => {
      expect(changeTabGroups(['proposal.md']).some(g => g.id === 'other')).toBe(false);
      const g = changeTabGroups(['proposal.md', '.openspec.yaml', 'notas/otro.md', 'specs/a/b/spec.md']);
      expect(g[g.length - 1]).toEqual({ id: 'other', label: 'Otros (3)', paths: ['.openspec.yaml', 'notas/otro.md', 'specs/a/b/spec.md'] });
    });

    it('cada fichero pertenece a una pestaña, y la elegida por foco cae en la suya', () => {
      expect(groupOf('proposal.md')).toBe('proposal');
      expect(groupOf('specs/db/spec.md')).toBe('specs');
      expect(groupOf('README.md')).toBe('other');
      expect(groupOf(pickTab(many, null, 'cap-7')!)).toBe('specs');
      expect(pickTab(many, null, 'cap-7')).toBe('specs/cap-7/spec.md');
    });

    it('conserva el orden de los ficheros dentro de Specs', () => {
      expect(changeTabGroups(['specs/b/spec.md', 'specs/a/spec.md']).find(g => g.id === 'specs')!.paths).toEqual(['specs/b/spec.md', 'specs/a/spec.md']);
    });
  });

  describe('lista de deltas', () => {
    it('itemLabel: la capacidad de un delta o la ruta', () => {
      expect(itemLabel('specs/auth/spec.md')).toBe('auth');
      expect(itemLabel('notas/otro.md')).toBe('notas/otro.md');
    });

    it('deltaSummary resume lo que hace, sin ceros, y con palabras en el title', () => {
      expect(deltaSummary({ capability: 'a', added: 2, modified: 1, removed: 0, renamed: 0 })).toEqual({ short: '+2 ~1', title: '2 añadidos, 1 modificado' });
      expect(deltaSummary({ capability: 'a', added: 0, modified: 0, removed: 3, renamed: 1 })).toEqual({ short: '−3 ↻1', title: '3 quitados, 1 renombrado' });
      expect(deltaSummary({ capability: 'a', added: 0, modified: 0, removed: 0, renamed: 0 }).short).toBe('—');
      expect(deltaSummary(undefined)).toEqual({ short: '', title: '' });
    });

    it('deltaOf busca el delta de la capacidad de esa ruta', () => {
      const deltas = [{ capability: 'a', added: 1, modified: 0, removed: 0, renamed: 0 }, { capability: 'b', added: 0, modified: 2, removed: 0, renamed: 0 }];
      expect(deltaOf(deltas, 'specs/b/spec.md')?.modified).toBe(2);
      expect(deltaOf(deltas, 'specs/c/spec.md')).toBeUndefined();
      expect(deltaOf(deltas, 'proposal.md')).toBeUndefined();
    });
  });
});
