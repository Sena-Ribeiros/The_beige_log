// Keeps one log in step between the computer and the phone.
// Both devices open the same .beigelog file (for example through Google Drive), so
// the file can change on disk while the app has it open. Before every save the app
// reads the file again and merges: what this device changed since it last read the
// file wins for those items, and everything the other device changed is kept.
// Items are matched by day (entries, check-ins), by id (life events, habits), by
// period (time use reviews) and by name (settings).

import { BeigeLog, DayEntry, parseLog, serialiseLog } from "./model";

type Keyed<T> = Map<string, T>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function byKey<T>(items: T[] | undefined, key: (x: T) => string): Keyed<T> {
  const m = new Map<string, T>();
  for (const x of items ?? []) m.set(key(x), x);
  return m;
}

/**
 * Three way merge of a list. `base` is the list as this device last read or wrote it,
 * `mine` is the list now in this app, `theirs` is the list now on disk.
 * When both sides changed the same item, `newer` picks one (default: mine).
 */
function mergeList<T>(base: T[] | undefined, mine: T[] | undefined, theirs: T[] | undefined, key: (x: T) => string, both?: (m: T, t: T, b: T | undefined) => T): T[] {
  const B = byKey(base, key), M = byKey(mine, key), T = byKey(theirs, key);
  const out: T[] = [];
  for (const k of new Set([...M.keys(), ...T.keys(), ...B.keys()])) {
    const b = B.get(k), m = M.get(k), t = T.get(k);
    const mineChanged = !same(b, m), theirsChanged = !same(b, t);
    let pick: T | undefined;
    if (mineChanged && theirsChanged) {
      if (m === undefined) pick = t; // deleted here, edited there: keep the edit
      else if (t === undefined) pick = m; // edited here, deleted there: keep the edit
      else pick = both ? both(m, t, b) : m;
    } else if (mineChanged) pick = m;
    else pick = t;
    if (pick !== undefined) out.push(pick);
  }
  return out;
}

function mergeValue<T>(base: T, mine: T, theirs: T): T {
  return same(base, mine) ? theirs : mine;
}

/**
 * Field by field merge of one day, for when both devices changed the same day (for example
 * the morning on the phone and the time use on the computer). Fields changed here win.
 */
export function mergeEntry(base: DayEntry | undefined, mine: DayEntry, theirs: DayEntry): DayEntry {
  const b = (base ?? {}) as unknown as Record<string, unknown>;
  const m = mine as unknown as Record<string, unknown>, t = theirs as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
    const v = same(b[k], m[k]) ? t[k] : m[k];
    if (v !== undefined) out[k] = v;
  }
  out.updatedAt = (mine.updatedAt ?? "") > (theirs.updatedAt ?? "") ? mine.updatedAt : theirs.updatedAt;
  return out as unknown as DayEntry;
}

const laterUpdate = <T extends { updatedAt?: string }>(a: T, b: T) => ((b.updatedAt ?? "") > (a.updatedAt ?? "") ? b : a);

export function mergeLogs(base: BeigeLog, mine: BeigeLog, theirs: BeigeLog): BeigeLog {
  const bs = base.settings ?? {}, ms = mine.settings ?? {}, ts = theirs.settings ?? {};
  const settings: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(bs), ...Object.keys(ms), ...Object.keys(ts)])) {
    const key = k as keyof typeof bs;
    if (key === "habits") continue;
    const v = mergeValue(bs[key], ms[key], ts[key]);
    if (v !== undefined) settings[k] = v;
  }
  if (bs.habits || ms.habits || ts.habits) settings.habits = mergeList(bs.habits, ms.habits, ts.habits, (x) => x.id);
  return {
    ...mine,
    createdAt: theirs.createdAt < mine.createdAt ? theirs.createdAt : mine.createdAt,
    entries: mergeList(base.entries, mine.entries, theirs.entries, (x) => x.date, (m, t, b) => mergeEntry(b, m, t)),
    events: mergeList(base.events, mine.events, theirs.events, (x) => x.id),
    checkins: mergeList(base.checkins, mine.checkins, theirs.checkins, (x) => x.date),
    reviews: mergeList(base.reviews, mine.reviews, theirs.reviews, (x) => x.start + "|" + x.end, laterUpdate),
    settings,
  };
}

/** Copies every field of `from` into `into`, so code holding the `into` object sees the new data. */
export function replaceContents(into: BeigeLog, from: BeigeLog) {
  for (const k of Object.keys(into)) delete (into as unknown as Record<string, unknown>)[k];
  Object.assign(into, from);
}

/** A deep copy, used to remember the file as last read or written. */
export const snapshot = (log: BeigeLog): BeigeLog => parseLog(serialiseLog(log));
