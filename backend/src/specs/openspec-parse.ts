/**
 * Parsers PUROS de ficheros OpenSpec (spec-manager, openspec/specs/spec-manager/spec.md).
 * Sin I/O: reciben texto y devuelven datos, para poder probarlos con fixtures
 * y reutilizarlos tal cual para un proyecto local o `ssh://`.
 */

// ── Línea de estado (convención "Status line") ───────────────────────────────

export const SPEC_STATUSES = ['proposed', 'in-progress', 'implemented', 'archived'] as const;
export type SpecStatus = typeof SPEC_STATUSES[number];

export interface StatusLine { status: SpecStatus; note: string; date?: string }

const FENCE_RE = /^\s{0,3}(```|~~~)/;

/** Recorre las líneas saltándose los bloques de código (``` / ~~~); `fn` recibe cada línea fuera de uno. */
function eachLineOutsideFences(content: string, fn: (line: string, index: number) => boolean | void): void {
  let fence: string | null = null;
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE_RE.exec(lines[i]);
    if (m) {
      if (fence === null) fence = m[1];
      else if (fence === m[1]) fence = null;
      continue;
    }
    if (fence !== null) continue;
    if (fn(lines[i], i) === false) return;
  }
}

/**
 * Estado de una spec: la PRIMERA línea `**Status: <valor>**` (sin distinguir
 * mayúsculas) anterior a `## Requirements` y fuera de un bloque de código.
 * Sin línea, o con un valor que no es de los cuatro conocidos → `null`: nunca
 * se adivina. El resto de la línea es la nota; el primer `YYYY-MM-DD` de la
 * nota, la fecha.
 */
export function parseStatusLine(content: string): StatusLine | null {
  let result: StatusLine | null = null;
  eachLineOutsideFences(content, (line) => {
    if (/^##\s+Requirements\b/i.test(line)) return false;
    const m = /^\*\*Status:\s*([a-z-]+)\*\*(.*)$/i.exec(line);
    if (!m) return;
    const status = m[1].toLowerCase() as SpecStatus;
    if ((SPEC_STATUSES as readonly string[]).includes(status)) {
      const note = m[2].trim();
      result = { status, note, date: /\d{4}-\d{2}-\d{2}/.exec(note)?.[0] };
    }
    return false; // la primera línea que coincide manda, sea o no un valor conocido
  });
  return result;
}

// ── Tareas ───────────────────────────────────────────────────────────────────

export type TaskOwner = 'yo' | 'agente';

export interface TaskItem {
  /** Línea (0-based) del fichero: lo que usará marcar una casilla sin tocar nada más. */
  line: number;
  checked: boolean;
  owner?: TaskOwner;
  /** Texto tal cual, tras la casilla y la etiqueta (OpenSpec numera: `1.1 …`). */
  text: string;
}

export interface TaskGroup { title: string | null; items: TaskItem[] }

export interface TaskSummary { total: number; done: number; mine: number; mineDone: number }

const TASK_RE = /^\s*[-*]\s+\[([ xX])\]\s?(.*)$/;
const OWNER_RE = /^@(yo|me|agente|agent)\b\s*/i;

/** `## <texto>` abre un grupo; lo anterior al primero forma un grupo sin nombre. Dentro de un bloque de código no se mira. */
export function parseTasks(content: string): TaskGroup[] {
  const groups: TaskGroup[] = [];
  let current: TaskGroup = { title: null, items: [] };
  eachLineOutsideFences(content, (line, index) => {
    const heading = /^##\s+(?!#)(.*\S)\s*$/.exec(line);
    if (heading) {
      if (current.title !== null || current.items.length > 0) groups.push(current);
      current = { title: heading[1], items: [] };
      return;
    }
    const m = TASK_RE.exec(line);
    if (!m) return;
    let text = m[2];
    let owner: TaskOwner | undefined;
    const o = OWNER_RE.exec(text);
    if (o) {
      owner = /^(yo|me)$/i.test(o[1]) ? 'yo' : 'agente';
      text = text.slice(o[0].length);
    }
    current.items.push({ line: index, checked: m[1].toLowerCase() === 'x', owner, text: text.trimEnd() });
  });
  if (current.title !== null || current.items.length > 0) groups.push(current);
  return groups;
}

export function summarizeTasks(groups: TaskGroup[]): TaskSummary {
  const s: TaskSummary = { total: 0, done: 0, mine: 0, mineDone: 0 };
  for (const g of groups) {
    for (const it of g.items) {
      s.total++;
      if (it.checked) s.done++;
      if (it.owner === 'yo') { s.mine++; if (it.checked) s.mineDone++; }
    }
  }
  return s;
}

// ── Deltas de un cambio ──────────────────────────────────────────────────────

export interface DeltaCounts { added: number; modified: number; removed: number; renamed: number }

/**
 * Nº de requisitos por sección de un delta. ADDED, MODIFIED y REMOVED cuentan
 * encabezados `### Requirement:`. RENAMED no los lleva: cada renombrado es una
 * pareja `- FROM: …` / `- TO: …`, así que se cuenta una por cada `- FROM:`
 * (contar encabezados daba siempre 0 en los deltas reales).
 */
export function countDeltas(content: string): DeltaCounts {
  const counts: DeltaCounts = { added: 0, modified: 0, removed: 0, renamed: 0 };
  let section: keyof DeltaCounts | null = null;
  eachLineOutsideFences(content, (line) => {
    const h = /^##\s+(?!#)(.*\S)\s*$/.exec(line);
    if (h) {
      const s = /^(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements$/i.exec(h[1]);
      section = s ? (s[1].toLowerCase() as keyof DeltaCounts) : null;
      return;
    }
    if (section === 'renamed') { if (/^[-*]\s+FROM:/i.test(line)) counts.renamed++; }
    else if (section && /^###\s+Requirement:/.test(line)) counts[section]++;
  });
  return counts;
}

// ── Spec: propósito, requisitos ──────────────────────────────────────────────

export function countRequirementHeadings(content: string): number {
  let n = 0;
  eachLineOutsideFences(content, (line) => { if (/^###\s+Requirement:/.test(line)) n++; });
  return n;
}

const PLACEHOLDER_RE = /^TBD\b.*created by archiving change/i;

/** Primer párrafo de `## Purpose` (≤ 300 car.) y si es el relleno que deja el archivado ("TBD - created by archiving change …"). */
export function purposeInfo(content: string): { purpose: string; isPlaceholder: boolean } {
  const m = /^##\s+Purpose\s*\n+((?:[^\n#][^\n]*\n?)+)/m.exec(content);
  const first = m ? m[1].split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim() : '';
  return { purpose: first.slice(0, 300), isPlaceholder: PLACEHOLDER_RE.test(first) };
}

// ── Cambios ──────────────────────────────────────────────────────────────────

/** `2026-10-31-add-dashboard-generator` → fecha y nombre; sin prefijo de fecha, solo el nombre. */
export function parseArchiveId(id: string): { date?: string; name: string } {
  const m = /^(\d{4}-\d{2}-\d{2})-(.+)$/.exec(id);
  return m ? { date: m[1], name: m[2] } : { name: id };
}

export function parseOpenspecCreated(yaml: string): string | undefined {
  return /^created:\s*['"]?(\d{4}-\d{2}-\d{2})/m.exec(yaml)?.[1];
}

const GENERIC_TITLES = /^(proposal|why|what changes|change|propuesta)$/i;

/**
 * Título legible de un cambio. El primer encabezado de `proposal.md` es casi
 * siempre el genérico `# Proposal` (los 134 cambios archivados de
 * un proyecto real), que no dice nada: en ese caso, la primera frase de `## Why`.
 */
export function changeTitle(proposal: string | undefined): string | undefined {
  if (!proposal) return undefined;
  const heading = /^#\s+(.*\S)\s*$/m.exec(proposal)?.[1];
  if (heading && !GENERIC_TITLES.test(heading.replace(/^change:\s*/i, ''))) return heading.replace(/^change:\s*/i, '').slice(0, 160);
  const why = /^##\s+Why\s*\n+([^\n#][^\n]*)/m.exec(proposal)?.[1];
  if (!why) return undefined;
  const sentence = why.trim().split(/(?<=[.!?])\s/)[0];
  return sentence.length > 160 ? sentence.slice(0, 157) + '…' : sentence;
}

// ── Carpetas de OpenSpec ─────────────────────────────────────────────────────

export interface OpenspecDirs { specsDir: string; changesDir: string }

export const DEFAULT_DIRS: OpenspecDirs = { specsDir: 'openspec/specs', changesDir: 'openspec/changes' };

/** Una carpeta del proyecto: relativa, sin `..` ni rutas absolutas; si no, la de por defecto. */
function safeRelDir(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const v = value.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (!v || v.startsWith('/') || /^[a-zA-Z]:/.test(v) || v.split('/').some(seg => seg === '..' || seg === '')) return fallback;
  return v;
}

/** `openspec/config.json` (`specs_dir`, `changes_dir`) o los valores por defecto. `config.yaml` no declara rutas: no se mira. */
export function resolveDirs(configJson?: string | null): OpenspecDirs {
  if (!configJson) return { ...DEFAULT_DIRS };
  try {
    const c = JSON.parse(configJson);
    return {
      specsDir: safeRelDir(c?.specs_dir, DEFAULT_DIRS.specsDir),
      changesDir: safeRelDir(c?.changes_dir, DEFAULT_DIRS.changesDir),
    };
  } catch {
    return { ...DEFAULT_DIRS };
  }
}

// ── Escritura de la línea de estado (fase 2) ─────────────────────────────────

const STATUS_LINE_RE = /^\*\*Status:\s*([a-z-]+)\*\*/i;

/** `**Status: <estado>** (<fecha>)` y, si hay, `: <nota>`. Sin salto de línea. */
export function formatStatusLine(status: SpecStatus, note: string | undefined, today: string): string {
  const n = (note ?? '').replace(/\s+/g, ' ').trim();
  return `**Status: ${status}** (${today})${n ? `: ${n}` : ''}`;
}

/**
 * Reescribe la línea de estado de una spec sin tocar ningún otro byte: la sustituye en el sitio, o —si no hay— la inserta
 * al final de `## Purpose` (o tras el título); `status === null` la quita. Respeta CRLF. La primera línea `**Status:` antes de
 * `## Requirements` y fuera de un bloque de código es "la" línea (sea o no un valor conocido), igual que `parseStatusLine`.
 */
export function rewriteStatusLine(content: string, status: SpecStatus | null, note: string | undefined, today: string): string {
  const lines = content.split('\n'); // los `\r` se quedan al final de cada línea: nada se normaliza
  const cr = content.includes('\r\n') ? '\r' : '';
  const blank = (i: number) => i >= 0 && i < lines.length && lines[i].trim() === '';

  let found = -1, purpose = -1, title = -1, requirements = lines.length;
  eachLineOutsideFences(content, (line, i) => {
    if (/^##\s+Requirements\b/i.test(line)) { requirements = i; return false; }
    if (found < 0 && STATUS_LINE_RE.test(line)) found = i;
    if (purpose < 0 && /^##\s+Purpose\b/i.test(line)) purpose = i;
    if (title < 0 && /^#\s+\S/.test(line)) title = i;
  });

  if (found >= 0) {
    if (status === null) {
      lines.splice(found, 1);
      if (blank(found - 1) && blank(found)) lines.splice(found - 1, 1); // no deja dos huecos seguidos
    } else {
      lines[found] = formatStatusLine(status, note, today) + cr;
    }
    return lines.join('\n');
  }
  if (status === null) return content;

  const line = formatStatusLine(status, note, today) + cr;
  const gap = cr; // línea en blanco con el mismo fin de línea
  if (purpose >= 0) {
    let end = lines.length;
    for (let i = purpose + 1; i < Math.min(requirements + 1, lines.length); i++) {
      if (/^##\s/.test(lines[i]) && i !== purpose) { end = i; break; }
    }
    let j = end - 1;
    while (j > purpose && blank(j)) j--;
    const insert = [gap, line];
    if (end === j + 1 && end < lines.length) insert.push(gap); // pegada al siguiente encabezado
    lines.splice(j + 1, 0, ...insert);
  } else if (title >= 0) {
    lines.splice(title + 1, 0, gap, line);
  } else {
    lines.unshift(line, gap);
  }
  return lines.join('\n');
}

// ── Lint de un delta de cambio ───────────────────────────────────────────────

/** Avisos (no bloquean) de un `specs/<capacidad>/spec.md` de un cambio: las reglas de los deltas de OpenSpec. */
export function lintDelta(content: string): string[] {
  const warnings: string[] = [];
  if (!/^##\s+(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements\b/m.test(content)) {
    warnings.push('Falta una sección "## ADDED|MODIFIED|REMOVED|RENAMED Requirements".');
  }
  for (const section of content.split(/^##\s+/m).slice(1)) {
    const head = section.split('\n')[0];
    if (!/^(ADDED|MODIFIED)\s+Requirements\b/i.test(head)) continue;
    for (const req of section.split(/^###\s+Requirement:/m).slice(1)) {
      const name = req.split('\n')[0].trim() || '(sin nombre)';
      const text = req.split(/^####\s+Scenario:/m)[0];
      if (!/\b(SHALL|MUST)\b/.test(text)) warnings.push(`"${name}": el requisito no contiene SHALL ni MUST.`);
      if (!/^####\s+Scenario:/m.test(req)) warnings.push(`"${name}": no tiene ningún "#### Scenario:".`);
    }
  }
  if (/^###\s+Scenario:/m.test(content)) warnings.push('Hay escenarios con 3 "#": deben ser "#### Scenario:".');
  return warnings;
}
