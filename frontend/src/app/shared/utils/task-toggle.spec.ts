import { taskSaveError, withChecked } from './task-toggle';

describe('task-toggle', () => {
  const groups = [
    { title: 'A', items: [{ line: 1, checked: false, text: 'uno' }, { line: 2, checked: true, text: 'dos' }] },
    { title: null, items: [{ line: 5, checked: false, owner: 'yo' as const, text: 'tres' }] },
  ];

  it('cambia solo la casilla de esa línea y no muta lo original', () => {
    const r = withChecked(groups, 5, true)!;
    expect(r[1].items[0]).toEqual({ line: 5, checked: true, owner: 'yo', text: 'tres' });
    expect(r[0].items.map(i => i.checked)).toEqual([false, true]);
    expect(groups[1].items[0].checked).toBe(false);
  });

  it('tolera null y una línea que no existe', () => {
    expect(withChecked(null, 1, true)).toBeNull();
    expect(withChecked(groups, 99, true)).toEqual(groups);
  });

  it('explica el 409 y usa el mensaje del servidor en el resto', () => {
    expect(taskSaveError({ status: 409 })).toMatch(/cambiado en disco/);
    expect(taskSaveError({ status: 400, error: { message: 'Línea inválida' } })).toBe('Línea inválida');
    expect(taskSaveError(null)).toMatch(/No se pudo guardar/);
  });
});
