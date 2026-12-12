// Tipos de `GET /api/workdir/check`.

export type WorkdirRejection = 'empty' | 'relative' | 'not-found' | 'not-directory' | 'outside-root' | 'unreachable';

export type WorkdirCheck = { ok: true } | { ok: false; reason: WorkdirRejection };
