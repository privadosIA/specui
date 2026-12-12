import { TestBed } from '@angular/core/testing';
import { ConfirmService } from './confirm.service';
import { EditStateService } from './edit-state.service';

describe('ConfirmService', () => {
  it('ask queda pendiente hasta que se responde, y devuelve la respuesta', async () => {
    const confirm = TestBed.inject(ConfirmService);
    const p = confirm.ask({ title: 't', message: 'm' });
    expect(confirm.pending()?.title).toBe('t');
    confirm.answer(true);
    await expect(p).resolves.toBe(true);
    expect(confirm.pending()).toBeNull();
  });

  it('una pregunta nueva descarta la anterior como un «no»', async () => {
    const confirm = TestBed.inject(ConfirmService);
    const first = confirm.ask({ title: 'a', message: '' });
    const second = confirm.ask({ title: 'b', message: '' });
    await expect(first).resolves.toBe(false);
    expect(confirm.pending()?.title).toBe('b');
    confirm.answer(false);
    await expect(second).resolves.toBe(false);
  });
});

describe('EditStateService', () => {
  it('sin nada sin guardar se puede salir sin preguntar', async () => {
    const edit = TestBed.inject(EditStateService);
    const confirm = TestBed.inject(ConfirmService);
    await expect(edit.confirmLeave()).resolves.toBe(true);
    expect(confirm.pending()).toBeNull();
  });

  it('con texto sin guardar pregunta; si se acepta, queda limpio', async () => {
    const edit = TestBed.inject(EditStateService);
    const confirm = TestBed.inject(ConfirmService);
    edit.dirty.set(true);
    const p = edit.confirmLeave();
    expect(confirm.pending()).toMatchObject({ danger: true, confirmLabel: 'Salir sin guardar' });
    confirm.answer(true);
    await expect(p).resolves.toBe(true);
    expect(edit.dirty()).toBe(false);
  });

  it('si no se acepta, sigue sucio y no se sale', async () => {
    const edit = TestBed.inject(EditStateService);
    const confirm = TestBed.inject(ConfirmService);
    edit.dirty.set(true);
    const p = edit.confirmLeave();
    confirm.answer(false);
    await expect(p).resolves.toBe(false);
    expect(edit.dirty()).toBe(true);
  });
});
