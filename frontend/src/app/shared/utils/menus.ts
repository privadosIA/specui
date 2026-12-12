// Qué entradas ofrece el menú contextual en cada tipo de elemento (funciones PURAS). Cada función recibe el contexto —¿archivado?,
// ¿git?, ¿líneas de estado?, ¿hay selección?— y las acciones que YA existen en la interfaz; devuelve solo las entradas que aplican.
// Lo que falta se omite (no se deshabilita), salvo el estado actual, que se muestra marcado.
import type { OverviewSpec, SpecStatus, TaskItem } from '../models';
import type { MenuItem } from './context-menu';

const STATUS_LABELS: { value: SpecStatus; label: string }[] = [
  { value: 'proposed', label: 'Propuesta' },
  { value: 'in-progress', label: 'En curso' },
  { value: 'implemented', label: 'Implementada' },
  { value: 'archived', label: 'Archivada' },
];

type Copy = (text: string, what: string) => void;

// ── filas de spec ──

export interface SpecMenuCtx {
  spec: OverviewSpec;
  /** `openspec/specs/<capacidad>/spec.md`, relativa al proyecto. */
  path: string;
  /** El proyecto usa líneas de estado (o no tiene flujo de cambios): solo ahí se cambia el estado. */
  statusEditable: boolean;
  hasChanges: boolean;
  isGitRepo: boolean;
  open: () => void;
  edit: () => void;
  setStatus: (status: SpecStatus) => void;
  copy: Copy;
  showHistory: (path: string) => void;
  focusInGraph: () => void;
}

export function specRowMenu(c: SpecMenuCtx): MenuItem[] {
  const items: MenuItem[] = [
    { id: 'open', label: 'Abrir', run: c.open },
    { id: 'edit', label: 'Editar', run: c.edit },
  ];
  if (c.statusEditable) {
    STATUS_LABELS.forEach((s, i) => items.push({
      id: `status-${s.value}`, label: `Estado: ${s.label}`, run: () => c.setStatus(s.value),
      disabled: c.spec.status === s.value, hint: c.spec.status === s.value ? 'actual' : undefined, separatorBefore: i === 0,
    }));
  }
  items.push(
    { id: 'copy-name', label: 'Copiar nombre', run: () => c.copy(c.spec.capability, 'Nombre'), separatorBefore: true },
    { id: 'copy-path', label: 'Copiar ruta', run: () => c.copy(c.path, 'Ruta') },
  );
  if (c.isGitRepo) items.push({ id: 'history', label: 'Ver historial git', run: () => c.showHistory(c.path), separatorBefore: true });
  if (c.hasChanges) items.push({ id: 'focus', label: 'Enfocar en el grafo', run: c.focusInGraph, separatorBefore: !c.isGitRepo });
  return items;
}

// ── filas de cambio ──

export interface ChangeMenuCtx {
  id: string;
  archived: boolean;
  /** Carpeta del cambio relativa al proyecto, p. ej. `openspec/changes/mi-cambio`. */
  path: string;
  isGitRepo: boolean;
  open: () => void;
  /** Editar su propuesta (solo cambios activos). */
  edit: () => void;
  copy: Copy;
  showHistory: (path: string) => void;
  focusInGraph: () => void;
}

export function changeRowMenu(c: ChangeMenuCtx): MenuItem[] {
  const items: MenuItem[] = [{ id: 'open', label: 'Abrir', run: c.open }];
  if (!c.archived) items.push({ id: 'edit', label: 'Editar propuesta', run: c.edit });
  items.push(
    { id: 'copy-id', label: 'Copiar id', run: () => c.copy(c.id, 'Id'), separatorBefore: true },
    { id: 'copy-path', label: 'Copiar ruta', run: () => c.copy(c.path, 'Ruta') },
  );
  if (c.isGitRepo) items.push({ id: 'history', label: 'Ver historial git', run: () => c.showHistory(`${c.path}/proposal.md`), separatorBefore: true });
  items.push({ id: 'focus', label: 'Enfocar en el grafo', run: c.focusInGraph, separatorBefore: !c.isGitRepo });
  return items;
}

// ── texto del detalle (markdown o fuente) ──

export interface DetailTextCtx {
  /** Lo que haya seleccionado en el momento de abrir el menú. */
  selection: string;
  /** Ruta del fichero abierto, relativa al proyecto. */
  filePath: string;
  /** Se está viendo el texto fuente (`true`) o el renderizado. */
  isSource: boolean;
  /** Se puede alternar fuente/renderizada (un `tasks.md` con casillas o un `.yaml` no). */
  canToggleSource: boolean;
  canEdit: boolean;
  isGitRepo: boolean;
  toggleSource: () => void;
  edit: () => void;
  copy: Copy;
  showHistory: (path: string) => void;
}

export function detailTextMenu(c: DetailTextCtx): MenuItem[] {
  const items: MenuItem[] = [];
  if (c.selection.trim()) items.push({ id: 'copy-selection', label: 'Copiar selección', run: () => c.copy(c.selection, 'Selección') });
  items.push({ id: 'copy-path', label: 'Copiar ruta del fichero', run: () => c.copy(c.filePath, 'Ruta') });
  if (c.canToggleSource) items.push({ id: 'toggle-source', label: c.isSource ? 'Ver renderizada' : 'Ver fuente', run: c.toggleSource, separatorBefore: true });
  if (c.canEdit) items.push({ id: 'edit', label: 'Editar', run: c.edit, separatorBefore: !c.canToggleSource });
  if (c.isGitRepo) items.push({ id: 'history', label: 'Ver historial git', run: () => c.showHistory(c.filePath), separatorBefore: true });
  return items;
}

// ── tareas ──

export interface TaskMenuCtx {
  item: TaskItem;
  /** Un cambio archivado: las casillas no se tocan. */
  readonly: boolean;
  /** Se puede editar el texto del fichero de tareas. */
  canEditText: boolean;
  /** Lo mismo que pulsar su casilla. */
  toggle: (checked: boolean) => void;
  editText: () => void;
  copy: Copy;
}

export function taskMenu(c: TaskMenuCtx): MenuItem[] {
  const items: MenuItem[] = [];
  if (!c.readonly) items.push({ id: 'toggle', label: c.item.checked ? 'Desmarcar' : 'Marcar como hecha', run: () => c.toggle(!c.item.checked) });
  items.push({ id: 'copy-text', label: 'Copiar texto de la tarea', run: () => c.copy(c.item.text, 'Tarea'), separatorBefore: !c.readonly });
  if (c.canEditText) items.push({ id: 'edit-text', label: 'Editar el texto de las tareas', run: c.editText, separatorBefore: true });
  return items;
}

// ── nodos del grafo ──

export interface GraphNodeCtx {
  kind: 'spec' | 'change';
  id: string;
  /** Un nodo de spec que ya no tiene spec solo existe en los cambios que la tocaron: no se abre. */
  openable: boolean;
  open: () => void;
  focus: () => void;
  copy: Copy;
}

export function graphNodeMenu(c: GraphNodeCtx): MenuItem[] {
  const items: MenuItem[] = [];
  if (c.openable) items.push({ id: 'open', label: 'Abrir', run: c.open });
  items.push(
    { id: 'focus', label: 'Enfocar', run: c.focus },
    { id: 'copy-name', label: c.kind === 'spec' ? 'Copiar nombre' : 'Copiar id', run: () => c.copy(c.id, c.kind === 'spec' ? 'Nombre' : 'Id'), separatorBefore: true },
  );
  return items;
}

// ── pestañas de un cambio ──

export interface ChangeTabCtx {
  filePath: string;
  canEdit: boolean;
  isGitRepo: boolean;
  edit: () => void;
  copy: Copy;
  showHistory: (path: string) => void;
}

export function changeTabMenu(c: ChangeTabCtx): MenuItem[] {
  const items: MenuItem[] = [{ id: 'copy-path', label: 'Copiar ruta del fichero', run: () => c.copy(c.filePath, 'Ruta') }];
  if (c.canEdit) items.push({ id: 'edit', label: 'Editar', run: c.edit, separatorBefore: true });
  if (c.isGitRepo) items.push({ id: 'history', label: 'Ver historial git', run: () => c.showHistory(c.filePath), separatorBefore: true });
  return items;
}
