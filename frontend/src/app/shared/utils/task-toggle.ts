import { TaskGroup } from '../models';

/** Copia de los grupos con la casilla de la línea `line` puesta a `checked` (la actualización optimista de la UI). */
export function withChecked(groups: TaskGroup[] | null, line: number, checked: boolean): TaskGroup[] | null {
  if (!groups) return groups;
  return groups.map(g => ({ ...g, items: g.items.map(i => (i.line === line ? { ...i, checked } : i)) }));
}

/** Mensaje para el usuario cuando guardar una casilla falla. */
export function taskSaveError(err: { status?: number; error?: { message?: string } } | null | undefined): string {
  if (err?.status === 409) return 'La tarea ha cambiado en disco (¿la tocó un agente?). Se ha dejado como estaba; recarga para verla como está ahora.';
  return err?.error?.message ?? 'No se pudo guardar la casilla.';
}
