// Backup reminders (spec 2026-12-18): a copy outside the iPhone is a backup file shared from it, or the copy a linked
// PC says it kept. Only ever a banner: after a week, when something changed since that copy.
const DAY = 864e5, BANNER_DAYS = 7;

/** { banner, days, never } since the last copy outside. */
export function reminderState(meta, { now = new Date(), hasData = true, changedAt = null } = {}) {
  // A time later than now came from a clock that was ahead: ignore it, or reminders would stay silent until that date.
  const past = [meta.lastBackupAt, meta.lastPcSyncAt].filter(Boolean).map(Date.parse).filter(x => x <= now);
  const out = past.length ? Math.max(...past) : null, from = out ?? (Date.parse(meta.startedAt) <= now ? Date.parse(meta.startedAt) : +now);
  const days = Math.floor((now - from) / DAY);
  const changed = out == null || !changedAt || Date.parse(changedAt) > out;
  return { banner: hasData && changed && days >= BANNER_DAYS, days, never: out == null };
}

export const recordBackup = (meta, now = new Date()) => ({ ...meta, lastBackupAt: now.toISOString() });
export const recordSync = (meta, now = new Date()) => ({ ...meta, lastPcSyncAt: now.toISOString() });
