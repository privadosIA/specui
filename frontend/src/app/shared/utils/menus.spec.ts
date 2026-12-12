import { OverviewSpec } from '../models';
import { MenuItem } from './context-menu';
import { ChangeMenuCtx, DetailTextCtx, SpecMenuCtx, TaskMenuCtx, changeRowMenu, changeTabMenu, detailTextMenu, graphNodeMenu, specRowMenu, taskMenu } from './menus';

const spec = (over: Partial<OverviewSpec> = {}): OverviewSpec => ({
  capability: 'auth', purpose: 'Login', purposeIsPlaceholder: false, requirements: 3, updatedAt: 0, changeIds: [], ...over,
});
const ids = (items: MenuItem[]) => items.map(i => i.id);
const calls: string[] = [];
const rec = (name: string) => (...args: unknown[]) => { calls.push(`${name}:${args.join('|')}`); };
beforeEach(() => { calls.length = 0; });

describe('specRowMenu', () => {
  const ctx = (over: Partial<SpecMenuCtx> = {}): SpecMenuCtx => ({
    spec: spec({ status: 'in-progress' }), path: 'openspec/specs/auth/spec.md', statusEditable: true, hasChanges: true, isGitRepo: true,
    open: rec('open'), edit: rec('edit'), setStatus: rec('status'), copy: rec('copy'), showHistory: rec('history'), focusInGraph: rec('focus'), ...over,
  });

  it('con todo disponible ofrece abrir, editar, estados, copiar, historial git y enfocar', () => {
    expect(ids(specRowMenu(ctx()))).toEqual(['open', 'edit', 'status-proposed', 'status-in-progress', 'status-implemented', 'status-archived',
      'copy-name', 'copy-path', 'history', 'focus']);
  });

  it('sin líneas de estado no hay entradas de estado', () => {
    expect(ids(specRowMenu(ctx({ statusEditable: false }))).some(i => i.startsWith('status'))).toBe(false);
  });

  it('el estado actual sale marcado y deshabilitado; los demás cambian el estado', () => {
    const items = specRowMenu(ctx());
    const current = items.find(i => i.id === 'status-in-progress')!;
    expect(current.disabled).toBe(true);
    expect(current.hint).toBe('actual');
    items.find(i => i.id === 'status-archived')!.run();
    expect(calls).toEqual(['status:archived']);
  });

  it('sin git no hay historial, y sin flujo de cambios no hay grafo', () => {
    expect(ids(specRowMenu(ctx({ isGitRepo: false })))).not.toContain('history');
    expect(ids(specRowMenu(ctx({ hasChanges: false })))).not.toContain('focus');
  });

  it('copiar nombre y ruta usan lo que dice el contexto; abrir y editar llaman a lo existente', () => {
    const items = specRowMenu(ctx());
    items.find(i => i.id === 'copy-name')!.run();
    items.find(i => i.id === 'copy-path')!.run();
    items.find(i => i.id === 'open')!.run();
    items.find(i => i.id === 'edit')!.run();
    items.find(i => i.id === 'history')!.run();
    items.find(i => i.id === 'focus')!.run();
    expect(calls).toEqual(['copy:auth|Nombre', 'copy:openspec/specs/auth/spec.md|Ruta', 'open:', 'edit:', 'history:openspec/specs/auth/spec.md', 'focus:']);
  });
});

describe('changeRowMenu', () => {
  const ctx = (over: Partial<ChangeMenuCtx> = {}): ChangeMenuCtx => ({
    id: '2026-12-12-x', archived: false, path: 'openspec/changes/2026-12-12-x', isGitRepo: true,
    open: rec('open'), edit: rec('edit'), copy: rec('copy'), showHistory: rec('history'), focusInGraph: rec('focus'), ...over,
  });

  it('un cambio activo se puede editar', () => {
    expect(ids(changeRowMenu(ctx()))).toEqual(['open', 'edit', 'copy-id', 'copy-path', 'history', 'focus']);
  });

  it('un cambio archivado no ofrece ninguna entrada que lo edite', () => {
    const items = changeRowMenu(ctx({ archived: true }));
    expect(ids(items)).not.toContain('edit');
    expect(items.some(i => /Editar/.test(i.label))).toBe(false);
  });

  it('sin git no hay historial; el historial es el de su propuesta', () => {
    expect(ids(changeRowMenu(ctx({ isGitRepo: false })))).not.toContain('history');
    changeRowMenu(ctx()).find(i => i.id === 'history')!.run();
    expect(calls).toEqual(['history:openspec/changes/2026-12-12-x/proposal.md']);
  });
});

describe('detailTextMenu', () => {
  const ctx = (over: Partial<DetailTextCtx> = {}): DetailTextCtx => ({
    selection: '', filePath: 'openspec/specs/auth/spec.md', isSource: false, canToggleSource: true, canEdit: true, isGitRepo: true,
    toggleSource: rec('toggle'), edit: rec('edit'), copy: rec('copy'), showHistory: rec('history'), ...over,
  });

  it('sin selección no ofrece «Copiar selección»', () => {
    expect(ids(detailTextMenu(ctx()))).toEqual(['copy-path', 'toggle-source', 'edit', 'history']);
    expect(ids(detailTextMenu(ctx({ selection: '   ' })))).not.toContain('copy-selection');
  });

  it('con selección copia exactamente ese texto', () => {
    const items = detailTextMenu(ctx({ selection: 'Una frase.' }));
    expect(ids(items)[0]).toBe('copy-selection');
    items[0].run();
    expect(calls).toEqual(['copy:Una frase.|Selección']);
  });

  it('el conmutador dice lo que hará, y no sale donde no se puede conmutar', () => {
    expect(detailTextMenu(ctx()).find(i => i.id === 'toggle-source')!.label).toBe('Ver fuente');
    expect(detailTextMenu(ctx({ isSource: true })).find(i => i.id === 'toggle-source')!.label).toBe('Ver renderizada');
    expect(ids(detailTextMenu(ctx({ canToggleSource: false })))).not.toContain('toggle-source');
  });

  it('sin permiso de edición o sin git, esas entradas no están', () => {
    const items = ids(detailTextMenu(ctx({ canEdit: false, isGitRepo: false })));
    expect(items).toEqual(['copy-path', 'toggle-source']);
  });
});

describe('taskMenu', () => {
  const item = (checked: boolean) => ({ line: 3, checked, text: '1.1 Revisar el contrato' });
  const ctx = (over: Partial<TaskMenuCtx> = {}): TaskMenuCtx => ({
    item: item(false), readonly: false, canEditText: true, toggle: rec('toggle'), editText: rec('editText'), copy: rec('copy'), ...over,
  });

  it('marca una abierta y desmarca una hecha, igual que su casilla', () => {
    taskMenu(ctx()).find(i => i.id === 'toggle')!.run();
    const done = taskMenu(ctx({ item: item(true) })).find(i => i.id === 'toggle')!;
    expect(done.label).toBe('Desmarcar');
    done.run();
    expect(calls).toEqual(['toggle:true', 'toggle:false']);
  });

  it('en un cambio archivado no se puede marcar', () => {
    expect(ids(taskMenu(ctx({ readonly: true, canEditText: false })))).toEqual(['copy-text']);
  });

  it('copia el texto de la tarea y ofrece editar el fichero si se puede', () => {
    const items = taskMenu(ctx());
    items.find(i => i.id === 'copy-text')!.run();
    expect(calls).toEqual(['copy:1.1 Revisar el contrato|Tarea']);
    expect(ids(items)).toContain('edit-text');
  });
});

describe('graphNodeMenu', () => {
  const base = { open: rec('open'), focus: rec('focus'), copy: rec('copy') };

  it('un nodo de spec: abrir, enfocar y copiar el nombre', () => {
    const items = graphNodeMenu({ kind: 'spec', id: 'auth', openable: true, ...base });
    expect(ids(items)).toEqual(['open', 'focus', 'copy-name']);
    items[2].run();
    expect(calls).toEqual(['copy:auth|Nombre']);
  });

  it('un nodo de cambio copia el id; una spec que ya no existe no se abre', () => {
    expect(graphNodeMenu({ kind: 'change', id: 'c1', openable: true, ...base }).find(i => i.id === 'copy-name')!.label).toBe('Copiar id');
    expect(ids(graphNodeMenu({ kind: 'spec', id: 'vieja', openable: false, ...base }))).toEqual(['focus', 'copy-name']);
  });
});

describe('changeTabMenu', () => {
  const ctx = (over = {}) => ({ filePath: 'openspec/changes/c/proposal.md', canEdit: true, isGitRepo: true, edit: rec('edit'), copy: rec('copy'), showHistory: rec('history'), ...over });

  it('copiar ruta, editar si se puede e historial git si es un repo', () => {
    expect(ids(changeTabMenu(ctx()))).toEqual(['copy-path', 'edit', 'history']);
    expect(ids(changeTabMenu(ctx({ canEdit: false, isGitRepo: false })))).toEqual(['copy-path']);
  });
});
