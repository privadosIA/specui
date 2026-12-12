// Tipos de `GET/PUT/PATCH/POST /api/specs/*` — espejo de lo que devuelve el backend (`backend/src/specs`).

export type SpecStatus = 'proposed' | 'in-progress' | 'implemented' | 'archived';

export interface TaskSummary { total: number; done: number; mine: number; mineDone: number }

export interface TaskItem { line: number; checked: boolean; owner?: 'yo' | 'agente'; text: string }
export interface TaskGroup { title: string | null; items: TaskItem[] }

export interface OverviewSpec {
  capability: string;
  purpose: string;
  purposeIsPlaceholder: boolean;
  requirements: number;
  updatedAt: number;
  status?: SpecStatus;
  statusNote?: string;
  statusDate?: string;
  tasks?: TaskSummary;
  /** Cambios (activos o archivados) con un delta para ella, el más reciente primero. */
  changeIds: string[];
}

export interface OverviewDelta { capability: string; added: number; modified: number; removed: number; renamed: number }

export interface OverviewChange {
  id: string;
  name: string;
  archived: boolean;
  date?: string;
  title?: string;
  files: string[];
  deltas: OverviewDelta[];
  tasks: TaskSummary;
}

export interface SpecsOverview {
  layout: { hasChanges: boolean; hasStatusLines: boolean };
  dirs: { specsDir: string; changesDir: string };
  specs: OverviewSpec[];
  changes: OverviewChange[];
  notes: string[];
}

export interface SpecsChangeDetail {
  id: string;
  archived: boolean;
  files: { path: string; content: string; mtimeMs: number }[];
  tasks: TaskGroup[] | null;
}

/** Una nota (fichero suelto de la carpeta de cambios): solo lectura. `truncated` = pasaba del tope del servidor. */
export interface SpecsNote { path: string; content: string; mtimeMs: number; truncated: boolean }

export type SpecsSearchScope = 'specs' | 'changes' | 'archive' | 'all';
export interface SpecsSearchMatch { kind: 'spec' | 'change' | 'archive'; id: string; path: string; line: number; excerpt: string }

// ── Importar ──
export interface ImportCandidate {
  id: string; files: number; bytes: number; skippedFiles: number;
  hasProposal: boolean; hasTasks: boolean; validId: boolean;
  /** Ya existe un cambio con ese id (activo o archivado): se saltaría */
  existsAs: 'active' | 'archive' | null;
}
export interface ImportScan { single: boolean; changes: ImportCandidate[]; ignored: string[] }
