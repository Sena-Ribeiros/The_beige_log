// Small, dependency free statistics helpers. Everything runs locally.

import { BeigeLog, DayEntry, LifeEvent, RatedEntry, isRated } from "./model";

export function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function sd(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Pearson correlation. Returns undefined when it can't be computed. */
export function pearson(xs: number[], ys: number[]): number | undefined {
  const n = xs.length;
  if (n < 3 || n !== ys.length) return undefined;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return undefined;
  return sxy / Math.sqrt(sxx * syy);
}

/** Two sided p value for a Pearson r, using the t distribution (approximation). */
export function pValueForR(r: number, n: number): number {
  if (n < 4) return 1;
  const t = Math.abs(r) * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r));
  return 2 * (1 - studentTCdf(t, n - 2));
}

function studentTCdf(t: number, df: number): number {
  // Regularised incomplete beta via continued fraction.
  const x = df / (df + t * t);
  const ib = incompleteBeta(x, df / 2, 0.5);
  return 1 - 0.5 * ib;
}

function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbeta = logGamma(a + b) - logGamma(a) - logGamma(b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b + lbeta);
  if (x < (a + 1) / (a + b + 2)) return (front * betacf(x, a, b)) / a;
  return 1 - (front * betacf(1 - x, b, a)) / b;
}

function betacf(x: number, a: number, b: number): number {
  let c = 1, d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d);
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d);
    c = 1 + aa / c; c = Math.abs(c) < 1e-30 ? 1e-30 : c;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d);
    c = 1 + aa / c; c = Math.abs(c) < 1e-30 ? 1e-30 : c;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}

function logGamma(z: number): number {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

const DAY_MS = 86_400_000;

export function dateToNum(d: string): number {
  return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY_MS;
}

export function numToDate(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(d: string, n: number): string {
  return numToDate(dateToNum(d) + n);
}

/**
 * 7 day average mood for each logged day, using only days that were logged.
 * A missing day starts a new segment, so the chart shows gaps instead of
 * smoothing over them (skipped days are often bad days).
 */
export function rollingMean(entries: RatedEntry[], days = 7, minPoints = 3): { date: string; value: number; segment: number }[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const out: { date: string; value: number; segment: number }[] = [];
  let segment = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && dateToNum(sorted[i].date) - dateToNum(sorted[i - 1].date) > 1) segment++;
    const cur = dateToNum(sorted[i].date);
    const win = sorted.filter((e, j) => j <= i && dateToNum(e.date) > cur - days);
    if (win.length >= minPoints) out.push({ date: sorted[i].date, value: mean(win.map((e) => e.mood)), segment });
  }
  return out;
}

export function sortedEntries(log: BeigeLog): DayEntry[] {
  return [...log.entries].sort((a, b) => a.date.localeCompare(b.date));
}

/** Entries with an evening mood, oldest first. */
export function ratedEntries(log: BeigeLog): RatedEntry[] {
  return sortedEntries(log).filter(isRated);
}

/** Life stages: the stretches of time between events that have no end date. */
export interface Stage {
  label: string;
  start: string; // inclusive
  end?: string; // exclusive, undefined means "until now"
  event?: LifeEvent;
}

export function stagesOf(log: BeigeLog): Stage[] {
  const boundaries = log.events.filter((e) => !e.endDate).sort((a, b) => a.date.localeCompare(b.date));
  const firstEntry = sortedEntries(log)[0]?.date;
  if (boundaries.length === 0) return [{ label: "All time", start: firstEntry ?? "1970-01-01" }];
  const stages: Stage[] = [];
  if (firstEntry && firstEntry < boundaries[0].date) {
    stages.push({ label: "Before " + boundaries[0].title, start: firstEntry });
  }
  for (const ev of boundaries) stages.push({ label: "Since " + ev.title, start: ev.date, event: ev });
  // Each stage ends where the next one starts.
  for (let i = 0; i < stages.length - 1; i++) stages[i].end = stages[i + 1].start;
  return stages;
}

export function inStage(date: string, s: { start: string; end?: string }): boolean {
  return date >= s.start && (s.end === undefined || date < s.end);
}

/** Events that have an end date, shown as shaded periods. */
export function periodsOf(log: BeigeLog): LifeEvent[] {
  return log.events.filter((e) => !!e.endDate);
}

/** Welch's t test for two independent groups. `diff` is mean(a) minus mean(b). */
export function welch(a: number[], b: number[]): { diff: number; p: number } | undefined {
  if (a.length < 2 || b.length < 2) return undefined;
  const va = sd(a) ** 2 / a.length;
  const vb = sd(b) ** 2 / b.length;
  const diff = mean(a) - mean(b);
  if (va + vb === 0) return { diff, p: diff === 0 ? 1 : 0 };
  const t = Math.abs(diff) / Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / ((va * va) / (a.length - 1) + (vb * vb) / (b.length - 1));
  return { diff, p: 2 * (1 - studentTCdf(t, df)) };
}

/** Mood dynamics (Kuppens et al. 2010; Houben et al. 2015). */
export interface Dynamics {
  n: number; // days
  pairs: number; // pairs of consecutive days
  mean: number;
  sd: number; // variability
  jump?: number; // average size of the change from one day to the next
  inertia?: number; // lag-1 autocorrelation: how much mood carries over
}

export function dynamicsOf(entries: RatedEntry[]): Dynamics | undefined {
  if (entries.length < 2) return undefined;
  const moods = entries.map((e) => e.mood);
  const byDate = new Map(entries.map((e) => [e.date, e.mood]));
  const x: number[] = [], y: number[] = [];
  for (const e of entries) {
    const next = byDate.get(addDays(e.date, 1));
    if (next !== undefined) { x.push(e.mood); y.push(next); }
  }
  return {
    n: entries.length,
    pairs: x.length,
    mean: mean(moods),
    sd: sd(moods),
    jump: x.length >= 5 ? mean(x.map((v, i) => Math.abs(y[i] - v))) : undefined,
    inertia: x.length >= 10 ? pearson(x, y) : undefined,
  };
}

/** Rolling 28 day dynamics, one window per week, for the early warning check. */
export function rollingDynamics(entries: RatedEntry[], windowDays = 28, stepDays = 7): { end: string; d: Dynamics }[] {
  if (entries.length === 0) return [];
  const out: { end: string; d: Dynamics }[] = [];
  const first = entries[0].date, last = entries[entries.length - 1].date;
  for (let end = last; end >= addDays(first, windowDays - 1); end = addDays(end, -stepDays)) {
    const start = addDays(end, -windowDays + 1);
    const win = entries.filter((e) => e.date >= start && e.date <= end);
    const d = win.length >= 18 ? dynamicsOf(win) : undefined;
    if (d && d.inertia !== undefined) out.unshift({ end, d });
  }
  return out;
}

/**
 * Difference in mood between days with and without something, compared within
 * weekdays and within weekends separately, so that things that mostly happen on
 * weekends (like travel) are not credited with the usual weekend lift.
 */
export function stratifiedDiff(withIt: RatedEntry[], without: RatedEntry[]): { diff: number; raw: number; p: number } | undefined {
  const weekend = (e: DayEntry) => { const d = new Date(e.date + "T12:00:00").getDay(); return d === 0 || d === 6; };
  const raw = welch(withIt.map((e) => e.mood), without.map((e) => e.mood));
  if (!raw) return undefined;
  let num = 0, den = 0;
  for (const w of [true, false]) {
    const a = withIt.filter((e) => weekend(e) === w).map((e) => e.mood);
    const b = without.filter((e) => weekend(e) === w).map((e) => e.mood);
    if (a.length >= 3 && b.length >= 3) { num += (mean(a) - mean(b)) * a.length; den += a.length; }
  }
  if (den < withIt.length * 0.6) return { diff: raw.diff, raw: raw.diff, p: raw.p };
  return { diff: num / den, raw: raw.diff, p: raw.p };
}

/**
 * Mood in the weeks after an event, relative to the 30 days before it
 * (Luhmann et al. 2012). Weeks with fewer than 3 logged days are left as gaps.
 */
export function recoveryCurve(entries: RatedEntry[], date: string, weeks = 12): { baseline: number; baseDays: number; points: { week: number; diff: number | null; days: number }[] } | undefined {
  const before = entries.filter((e) => e.date < date && e.date >= addDays(date, -30));
  if (before.length < 10) return undefined;
  const baseline = mean(before.map((e) => e.mood));
  const points = [];
  for (let w = 0; w <= weeks; w++) {
    const from = addDays(date, w * 7), to = addDays(date, w * 7 + 6);
    const days = entries.filter((e) => e.date >= from && e.date <= to);
    points.push({ week: w, diff: days.length >= 3 ? mean(days.map((e) => e.mood)) - baseline : null, days: days.length });
  }
  return { baseline, baseDays: before.length, points };
}

/** Life change units in the 12 months up to each month end (Holmes and Rahe 1967). */
export function changeLoad(events: LifeEvent[], unitsOf: (e: LifeEvent) => number, from: string, to: string): { date: string; load: number }[] {
  const out: { date: string; load: number }[] = [];
  let y = +from.slice(0, 4), m = +from.slice(5, 7);
  for (;;) {
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // last day of month
    const d = end > to ? to : end;
    const load = events.filter((e) => e.date <= d && e.date > addDays(d, -365)).reduce((s, e) => s + unitsOf(e), 0);
    out.push({ date: d, load });
    if (end >= to) break;
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}
