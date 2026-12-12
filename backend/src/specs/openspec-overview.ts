import {
  DeltaCounts, OpenspecDirs, SpecStatus, TaskGroup, TaskSummary,
  changeTitle, countDeltas, countRequirementHeadings, parseArchiveId, parseOpenspecCreated,
  parseStatusLine, parseTasks, purposeInfo, summarizeTasks,
} from './openspec-parse';

/** Un fichero de `openspec/` ya leído: ruta relativa al proyecto (con `/`), contenido y mtime. */
export interface SnapshotFile { path: string; content: string; mtimeMs: number }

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
  changeIds: string[];
}

export interface OverviewDelta extends DeltaCounts { capability: string }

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
  /** Carpetas de specs y de cambios (relativas al proyecto): para armar rutas en los puentes a otros modos. */
  dirs: { specsDir: string; changesDir: string };
  specs: OverviewSpec[];
  changes: OverviewChange[];
  notes: string[];
}

export interface ChangeDetail {
  id: string;
  archived: boolean;
  files: { path: string; content: string; mtimeMs: number }[];
  /** `tasks.md` ya parseado (grupos y casillas), o `null` si el cambio no tiene. */
  tasks: TaskGroup[] | null;
}

export type SearchScope = 'specs' | 'changes' | 'archive' | 'all';
export interface SearchMatch { kind: 'spec' | 'change' | 'archive'; id: string; path: string; line: number; excerpt: string }

export const MAX_SEARCH_MATCHES = 200;
export const MIN_QUERY_LENGTH = 3;

const ZERO_TASKS: TaskSummary = { total: 0, done: 0, mine: 0, mineDone: 0 };

// Orden de las pestañas de un cambio: Proposal, Design, Tasks, deltas, el resto.
function artifactRank(rel: string): number {
  if (rel === 'proposal.md') return 0;
  if (rel === 'design.md') return 1;
  if (rel === 'tasks.md') return 2;
  if (rel.startsWith('specs/')) return 3;
  return 4;
}
function byArtifact(a: string, b: string): number {
  return artifactRank(a) - artifactRank(b) || a.localeCompare(b);
}

interface ChangeBucket { id: string; archived: boolean; files: Map<string, SnapshotFile> }

/** Reparte los ficheros de `changes/` en cambios (carpeta con `proposal.md` o `tasks.md`) y notas sueltas. */
/** ¿Es `path` una nota? Un fichero suelto (no oculto) directamente dentro de la carpeta de cambios. */
export function isNotePath(path: string, dirs: OpenspecDirs): boolean {
  const prefix = dirs.changesDir + '/';
  if (typeof path !== 'string' || !path.startsWith(prefix)) return false;
  const name = path.slice(prefix.length);
  return name.length > 0 && !name.includes('/') && !name.startsWith('.');
}

function groupChanges(files: SnapshotFile[], dirs: OpenspecDirs): { changes: ChangeBucket[]; notes: string[] } {
  const prefix = dirs.changesDir + '/';
  const buckets = new Map<string, ChangeBucket>();
  const notes: string[] = [];
  for (const f of files) {
    if (!f.path.startsWith(prefix)) continue;
    const parts = f.path.slice(prefix.length).split('/');
    let id: string; let rel: string; let archived = false;
    if (parts[0] === 'archive') {
      if (parts.length < 3) continue;                        // algo suelto dentro de archive/: ni cambio ni nota
      archived = true; id = parts[1]; rel = parts.slice(2).join('/');
    } else if (parts.length === 1) {
      if (isNotePath(f.path, dirs)) notes.push(f.path);
      continue;
    } else {
      id = parts[0]; rel = parts.slice(1).join('/');
    }
    const key = `${archived ? 'a' : 'c'}:${id}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, b = { id, archived, files: new Map() });
    b.files.set(rel, f);
  }
  const changes = [...buckets.values()].filter(b => b.files.has('proposal.md') || b.files.has('tasks.md'));
  return { changes, notes };
}

export function buildOverview(files: SnapshotFile[], dirs: OpenspecDirs): SpecsOverview {
  const specPrefix = dirs.specsDir + '/';

  // ── cambios ──
  const { changes: buckets, notes } = groupChanges(files, dirs);
  const changes: OverviewChange[] = buckets.map((b) => {
    const rels = [...b.files.keys()].filter(r => r.endsWith('.md') || r === '.openspec.yaml').sort(byArtifact);
    const deltas: OverviewDelta[] = [];
    for (const [rel, f] of b.files) {
      const m = /^specs\/([^/]+)\/spec\.md$/.exec(rel);
      if (m) deltas.push({ capability: m[1], ...countDeltas(f.content) });
    }
    deltas.sort((x, y) => x.capability.localeCompare(y.capability));
    const parsed = parseArchiveId(b.id);
    const created = b.files.get('.openspec.yaml') ? parseOpenspecCreated(b.files.get('.openspec.yaml')!.content) : undefined;
    const tasksFile = b.files.get('tasks.md');
    return {
      id: b.id,
      name: parsed.name,
      archived: b.archived,
      date: (b.archived ? parsed.date : undefined) ?? created ?? parsed.date,
      title: changeTitle(b.files.get('proposal.md')?.content),
      files: rels,
      deltas,
      tasks: tasksFile ? summarizeTasks(parseTasks(tasksFile.content)) : { ...ZERO_TASKS },
    };
  });
  // Activos primero (por nombre); el archivo, de más reciente a más antiguo.
  changes.sort((a, b) => Number(a.archived) - Number(b.archived)
    || (a.archived ? b.id.localeCompare(a.id) : a.name.localeCompare(b.name)));

  // capacidad → ids de los cambios con delta para ella, el más reciente primero
  const byCapability = new Map<string, string[]>();
  const newestFirst = [...changes].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.id.localeCompare(a.id));
  for (const c of newestFirst) {
    for (const d of c.deltas) {
      const list = byCapability.get(d.capability) ?? [];
      list.push(c.id);
      byCapability.set(d.capability, list);
    }
  }

  // ── specs ──
  const caps = new Map<string, { spec?: SnapshotFile; tasks?: SnapshotFile }>();
  for (const f of files) {
    if (!f.path.startsWith(specPrefix)) continue;
    const parts = f.path.slice(specPrefix.length).split('/');
    if (parts.length !== 2) continue;
    const entry = caps.get(parts[0]) ?? {};
    if (parts[1] === 'spec.md') entry.spec = f;
    else if (parts[1] === 'tasks.md') entry.tasks = f;
    caps.set(parts[0], entry);
  }
  const specs: OverviewSpec[] = [];
  for (const [capability, e] of caps) {
    if (!e.spec) continue;
    const status = parseStatusLine(e.spec.content);
    const p = purposeInfo(e.spec.content);
    specs.push({
      capability,
      purpose: p.purpose,
      purposeIsPlaceholder: p.isPlaceholder,
      requirements: countRequirementHeadings(e.spec.content),
      updatedAt: e.spec.mtimeMs,
      ...(status ? { status: status.status, statusNote: status.note, statusDate: status.date } : {}),
      ...(e.tasks ? { tasks: summarizeTasks(parseTasks(e.tasks.content)) } : {}),
      changeIds: byCapability.get(capability) ?? [],
    });
  }
  specs.sort((a, b) => a.capability.localeCompare(b.capability));

  return {
    layout: {
      hasChanges: files.some(f => f.path.startsWith(dirs.changesDir + '/')),
      hasStatusLines: specs.some(s => s.status !== undefined),
    },
    dirs: { specsDir: dirs.specsDir, changesDir: dirs.changesDir },
    specs,
    changes,
    notes: notes.sort(),
  };
}

/** Los `.md` y `.openspec.yaml` de UN cambio, con su `tasks.md` ya parseado; `null` si no existe. */
export function buildChangeDetail(files: SnapshotFile[], dirs: OpenspecDirs, id: string, archived: boolean): ChangeDetail | null {
  const prefix = `${dirs.changesDir}/${archived ? 'archive/' : ''}${id}/`;
  const own = files
    .filter(f => f.path.startsWith(prefix) && (f.path.endsWith('.md') || f.path.endsWith('/.openspec.yaml')))
    .map(f => ({ path: f.path.slice(prefix.length), content: f.content, mtimeMs: f.mtimeMs }))
    .sort((a, b) => byArtifact(a.path, b.path));
  if (!own.some(f => f.path === 'proposal.md' || f.path === 'tasks.md')) return null;
  const tasks = own.find(f => f.path === 'tasks.md');
  return { id, archived, files: own, tasks: tasks ? parseTasks(tasks.content) : null };
}

/** Búsqueda literal, sin distinguir mayúsculas, en specs, propuestas, diseños, tareas y deltas (solo `.md`). */
export function searchSnapshot(files: SnapshotFile[], dirs: OpenspecDirs, query: string, scope: SearchScope = 'all'): SearchMatch[] {
  const q = query.toLowerCase();
  const out: SearchMatch[] = [];
  const specPrefix = dirs.specsDir + '/';
  const changePrefix = dirs.changesDir + '/';
  // Primero las specs, luego los cambios activos y al final el archivo (dentro de cada grupo, por ruta).
  const rank = (path: string) => path.startsWith(specPrefix) ? 0 : path.startsWith(changePrefix + 'archive/') ? 2 : 1;
  for (const f of [...files].sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path))) {
    if (!f.path.endsWith('.md')) continue;
    let kind: SearchMatch['kind']; let id: string;
    if (f.path.startsWith(specPrefix)) {
      kind = 'spec'; id = f.path.slice(specPrefix.length).split('/')[0];
    } else if (f.path.startsWith(changePrefix)) {
      const parts = f.path.slice(changePrefix.length).split('/');
      if (parts[0] === 'archive') { if (parts.length < 3) continue; kind = 'archive'; id = parts[1]; }
      else { if (parts.length < 2) continue; kind = 'change'; id = parts[0]; }
    } else continue;
    if (scope !== 'all' && !((scope === 'specs' && kind === 'spec') || (scope === 'changes' && kind === 'change') || (scope === 'archive' && kind === 'archive'))) continue;

    const lines = f.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const at = lines[i].toLowerCase().indexOf(q);
      if (at < 0) continue;
      out.push({ kind, id, path: f.path, line: i + 1, excerpt: excerpt(lines[i], at, q.length) });
      if (out.length >= MAX_SEARCH_MATCHES) return out;
    }
  }
  return out;
}

function excerpt(line: string, at: number, len: number): string {
  const text = line.trim();
  if (text.length <= 200) return text;
  const lead = line.length - line.trimStart().length;
  const start = Math.max(0, at - lead - 80);
  return (start > 0 ? '…' : '') + text.slice(start, start + 200) + (start + 200 < text.length ? '…' : '');
}
