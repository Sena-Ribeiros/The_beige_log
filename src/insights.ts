// Automatic insights: plain-language findings the app works out from the log.
// Every finding needs enough days behind it and a reasonable effect size, so the
// list stays short and honest. These are patterns, not proof of cause.

import { BeigeLog, DayEntry, FactorKey, NUMERIC_FACTORS } from "./model";
import { addDays, dateToNum, inStage, mean, pValueForR, pearson, periodsOf, sortedEntries, stagesOf, welch } from "./stats";

export interface Insight {
  title: string;
  detail: string;
  tone: "up" | "down" | "neutral";
  weight: number; // used for ordering, bigger first
  group: "Factors" | "Activities and tags" | "Rhythms" | "Life stages" | "Overview";
}

const MIN_DAYS = 14;
const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

const fmt = (x: number, d = 1) => x.toFixed(d);
const signed = (x: number) => (x >= 0 ? "+" : "") + fmt(x);

export function insightsFor(log: BeigeLog, entriesIn?: DayEntry[]): Insight[] {
  const entries = entriesIn ?? sortedEntries(log);
  const out: Insight[] = [];
  if (entries.length < 7) return out;

  overview(entries, out);
  factorsSameDay(entries, out);
  factorsNextDay(entries, out);
  sleepThreshold(entries, out);
  tagsAndActivities(entries, out);
  weekdays(entries, out);
  inertia(entries, out);
  if (!entriesIn) {
    stages(log, entries, out);
    periods(log, entries, out);
  }
  return out.sort((a, b) => b.weight - a.weight);
}

function overview(entries: DayEntry[], out: Insight[]) {
  const last = entries[entries.length - 1].date;
  const recent = entries.filter((e) => dateToNum(e.date) > dateToNum(last) - 30);
  const before = entries.filter((e) => dateToNum(e.date) <= dateToNum(last) - 30 && dateToNum(e.date) > dateToNum(last) - 60);
  if (recent.length >= 10 && before.length >= 10) {
    const diff = mean(recent.map((e) => e.mood)) - mean(before.map((e) => e.mood));
    if (Math.abs(diff) >= 0.4) {
      out.push({
        group: "Overview",
        tone: diff > 0 ? "up" : "down",
        weight: 60 + Math.abs(diff) * 10,
        title: `Your mood over the last 30 days is ${diff > 0 ? "higher" : "lower"} than the 30 days before`,
        detail: `Average ${fmt(mean(recent.map((e) => e.mood)))} compared with ${fmt(mean(before.map((e) => e.mood)))} (${signed(diff)} points).`,
      });
    }
  }
}

function pairs(entries: DayEntry[], key: FactorKey, lag = 0): { x: number[]; y: number[] } {
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const x: number[] = [], y: number[] = [];
  for (const e of entries) {
    const v = e[key];
    const target = lag === 0 ? e : byDate.get(addDays(e.date, lag));
    if (typeof v === "number" && target) {
      x.push(v);
      y.push(target.mood);
    }
  }
  return { x, y };
}

/** Mood when the factor is in its top third versus its bottom third. */
function thirdsGap(x: number[], y: number[]): { low: number; high: number } | undefined {
  const idx = x.map((v, i) => [v, y[i]] as const).sort((a, b) => a[0] - b[0]);
  const k = Math.floor(idx.length / 3);
  if (k < 4) return undefined;
  const lowVals = idx.slice(0, k), highVals = idx.slice(-k);
  if (lowVals[lowVals.length - 1][0] === highVals[0][0]) return undefined;
  return { low: mean(lowVals.map((p) => p[1])), high: mean(highVals.map((p) => p[1])) };
}

function factorsSameDay(entries: DayEntry[], out: Insight[]) {
  for (const f of NUMERIC_FACTORS) {
    const { x, y } = pairs(entries, f.key);
    if (x.length < MIN_DAYS) continue;
    const r = pearson(x, y);
    if (r === undefined || Math.abs(r) < 0.25 || pValueForR(r, x.length) > 0.05) continue;
    const gap = thirdsGap(x, y);
    const gapText = gap ? ` On your highest ${f.label.toLowerCase()} days mood averages ${fmt(gap.high)}, on your lowest ${fmt(gap.low)}.` : "";
    out.push({
      group: "Factors",
      tone: r > 0 ? "up" : "down",
      weight: 40 + Math.abs(r) * 50,
      title: `${f.label} goes ${r > 0 ? "together with better" : "together with worse"} mood`,
      detail: `Correlation ${fmt(r, 2)} across ${x.length} days.${gapText}`,
    });
  }
}

function factorsNextDay(entries: DayEntry[], out: Insight[]) {
  for (const f of NUMERIC_FACTORS) {
    if (f.key === "sleepHours" || f.key === "sleepQuality") continue; // already about the night before
    const { x, y } = pairs(entries, f.key, 1);
    if (x.length < MIN_DAYS) continue;
    const r = pearson(x, y);
    if (r === undefined || Math.abs(r) < 0.3 || pValueForR(r, x.length) > 0.05) continue;
    out.push({
      group: "Factors",
      tone: r > 0 ? "up" : "down",
      weight: 35 + Math.abs(r) * 50,
      title: `${f.label} seems to carry over to the next day`,
      detail: `Higher ${f.label.toLowerCase()} is followed by ${r > 0 ? "better" : "worse"} mood the day after (correlation ${fmt(r, 2)}, ${x.length} pairs of days).`,
    });
  }
}

function sleepThreshold(entries: DayEntry[], out: Insight[]) {
  const short = entries.filter((e) => typeof e.sleepHours === "number" && e.sleepHours < 6.5);
  const enough = entries.filter((e) => typeof e.sleepHours === "number" && e.sleepHours >= 7);
  if (short.length < 5 || enough.length < 5) return;
  const t = welch(short.map((e) => e.mood), enough.map((e) => e.mood));
  if (!t || t.p > 0.05 || Math.abs(t.diff) < 0.5) return;
  out.push({
    group: "Factors",
    tone: t.diff < 0 ? "down" : "up",
    weight: 50 + Math.abs(t.diff) * 10,
    title: `After nights under 6.5 hours, your mood is ${fmt(Math.abs(t.diff))} points ${t.diff < 0 ? "lower" : "higher"}`,
    detail: `${short.length} short nights averaged ${fmt(mean(short.map((e) => e.mood)))}; ${enough.length} nights of 7 hours or more averaged ${fmt(mean(enough.map((e) => e.mood)))}.`,
  });
}

function tagsAndActivities(entries: DayEntry[], out: Insight[]) {
  const labels = new Map<string, (e: DayEntry) => boolean>();
  for (const e of entries) {
    for (const a of e.activities) labels.set(a, (x) => x.activities.includes(a));
    for (const t of e.tags) labels.set(t, (x) => x.tags.includes(t));
  }
  labels.set("friends", (x) => x.sawFriends === true);
  for (const [label, has] of labels) {
    const withIt = entries.filter(has).map((e) => e.mood);
    const without = entries.filter((e) => !has(e)).map((e) => e.mood);
    if (withIt.length < 5 || without.length < 5) continue;
    const t = welch(withIt, without);
    if (!t || t.p > 0.05 || Math.abs(t.diff) < 0.5) continue;
    out.push({
      group: "Activities and tags",
      tone: t.diff > 0 ? "up" : "down",
      weight: 45 + Math.abs(t.diff) * 10,
      title: `Days with ${label === "friends" ? "time with friends" : label} average ${fmt(Math.abs(t.diff))} points ${t.diff > 0 ? "higher" : "lower"}`,
      detail: `${withIt.length} days with ${label === "friends" ? "time with friends" : label} averaged ${fmt(mean(withIt))}, other days ${fmt(mean(without))}.`,
    });
    // Next-day effect, for things like alcohol or a late night.
    const byDate = new Set(entries.filter(has).map((e) => e.date));
    const after = entries.filter((e) => byDate.has(addDays(e.date, -1)) && !has(e)).map((e) => e.mood);
    const other = entries.filter((e) => !byDate.has(addDays(e.date, -1)) && !has(e)).map((e) => e.mood);
    if (after.length >= 5 && other.length >= 5) {
      const t2 = welch(after, other);
      if (t2 && t2.p <= 0.05 && Math.abs(t2.diff) >= 0.6) {
        out.push({
          group: "Activities and tags",
          tone: t2.diff > 0 ? "up" : "down",
          weight: 40 + Math.abs(t2.diff) * 10,
          title: `The day after ${label}, your mood is ${fmt(Math.abs(t2.diff))} points ${t2.diff > 0 ? "higher" : "lower"}`,
          detail: `Based on ${after.length} days that followed ${label}.`,
        });
      }
    }
  }
}

function weekdays(entries: DayEntry[], out: Insight[]) {
  const groups: number[][] = Array.from({ length: 7 }, () => []);
  for (const e of entries) groups[new Date(e.date + "T12:00:00").getDay()].push(e.mood);
  const means = groups.map((g) => (g.length >= 4 ? mean(g) : NaN));
  const valid = means.map((m, i) => [m, i] as const).filter(([m]) => !Number.isNaN(m));
  if (valid.length < 5) return;
  const best = valid.reduce((a, b) => (b[0] > a[0] ? b : a));
  const worst = valid.reduce((a, b) => (b[0] < a[0] ? b : a));
  if (best[0] - worst[0] < 0.7) return;
  out.push({
    group: "Rhythms",
    tone: "neutral",
    weight: 30 + (best[0] - worst[0]) * 5,
    title: `${WEEKDAYS[best[1]]} are your best days, ${WEEKDAYS[worst[1]]} your hardest`,
    detail: `Average mood ${fmt(best[0])} on ${WEEKDAYS[best[1]]} and ${fmt(worst[0])} on ${WEEKDAYS[worst[1]]}.`,
  });
}

function inertia(entries: DayEntry[], out: Insight[]) {
  const byDate = new Map(entries.map((e) => [e.date, e.mood]));
  const x: number[] = [], y: number[] = [];
  for (const e of entries) {
    const next = byDate.get(addDays(e.date, 1));
    if (next !== undefined) { x.push(e.mood); y.push(next); }
  }
  if (x.length < 21) return;
  const r = pearson(x, y);
  if (r === undefined) return;
  const text = r >= 0.5
    ? "Your mood tends to linger: a good or bad day is often followed by a similar one. Research links very sticky moods with getting stuck in low periods, so small resets after a bad day can help."
    : r >= 0.2
      ? "Your mood carries over a little from one day to the next, but most days start fresh."
      : "Your mood changes freely from day to day; one bad day says little about the next.";
  out.push({
    group: "Rhythms",
    tone: "neutral",
    weight: 20,
    title: "How much your mood carries over",
    detail: `${text} (Day to day correlation ${fmt(r, 2)}, ${x.length} pairs of days.)`,
  });
}

function stages(log: BeigeLog, entries: DayEntry[], out: Insight[]) {
  const st = stagesOf(log);
  if (st.length < 2) return;
  for (let i = 1; i < st.length; i++) {
    const before = entries.filter((e) => inStage(e.date, st[i - 1])).map((e) => e.mood);
    const after = entries.filter((e) => inStage(e.date, st[i])).map((e) => e.mood);
    if (before.length < 7 || after.length < 7) continue;
    const t = welch(after, before);
    if (!t || Math.abs(t.diff) < 0.4) continue;
    out.push({
      group: "Life stages",
      tone: t.diff > 0 ? "up" : "down",
      weight: 55 + Math.abs(t.diff) * 10,
      title: `Since ${st[i].event?.title ?? "this change"}, your mood is ${fmt(Math.abs(t.diff))} points ${t.diff > 0 ? "higher" : "lower"}`,
      detail: `Average ${fmt(mean(after))} over ${after.length} days, compared with ${fmt(mean(before))} over ${before.length} days in the stage before.${t.p > 0.05 ? " The difference could still be chance." : ""}`,
    });
  }
}

function periods(log: BeigeLog, entries: DayEntry[], out: Insight[]) {
  for (const p of periodsOf(log)) {
    const range = { start: p.date, end: addDays(p.endDate!, 1) };
    const during = entries.filter((e) => inStage(e.date, range)).map((e) => e.mood);
    const outside = entries.filter((e) => !inStage(e.date, range)).map((e) => e.mood);
    if (during.length < 3 || outside.length < 7) continue;
    const diff = mean(during) - mean(outside);
    if (Math.abs(diff) < 0.5) continue;
    out.push({
      group: "Life stages",
      tone: diff > 0 ? "up" : "down",
      weight: 35 + Math.abs(diff) * 10,
      title: `During ${p.title}, mood was ${fmt(Math.abs(diff))} points ${diff > 0 ? "higher" : "lower"} than usual`,
      detail: `${during.length} days averaged ${fmt(mean(during))}, other days ${fmt(mean(outside))}.`,
    });
  }
}
