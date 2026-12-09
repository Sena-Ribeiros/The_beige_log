// Automatic insights: plain-language findings the app works out from the log.
// Each finding needs enough days behind it (30 for correlations, 10 days with
// and 10 without for tags) and says how many days it is based on.
// These are patterns, not proof of cause.

import { BeigeLog, DayEntry, FACTORS, Factor, RatedEntry, exerciseMinutes, familyHours, friendsHours, partnerHours, sleepHoursOf, timeUseFactors } from "./model";
import { addDays, dateToNum, dynamicsOf, inStage, mean, pValueForR, pearson, periodsOf, rollingDynamics, stagesOf, stratifiedDiff, welch } from "./stats";
import { THOUGHTS, ThoughtTopic, thoughtById } from "./thoughts";

export type InsightGroup = "Overview" | "Factors" | "Next day" | "Morning to evening" | "Activities and tags" | "Rhythms" | "Life stages" | "Mood dynamics" | "Thoughts of the day";

export interface Insight {
  title: string;
  detail: string;
  tone: "up" | "down" | "neutral" | "care";
  weight: number; // used for ordering, bigger first
  group: InsightGroup;
  days: number; // how many days the finding rests on
}

export const MIN_CORR_DAYS = 30;
export const MIN_TAG_DAYS = 10;
const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

const fmt = (x: number, d = 1) => x.toFixed(d);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function allFactors(entries: DayEntry[]): Factor[] {
  return [...FACTORS, ...timeUseFactors(entries)];
}

/** Pairs of (factor on a day, mood on the same day or `lag` days later). */
export function factorPairs(entries: RatedEntry[], all: DayEntry[], f: Factor, lag = 0): { x: number[]; y: number[] } {
  const rated = new Map(entries.map((e) => [e.date, e]));
  const x: number[] = [], y: number[] = [];
  for (const e of lag === 0 ? entries : all) {
    const v = f.get(e);
    const target = rated.get(lag === 0 ? e.date : addDays(e.date, lag));
    if (v !== undefined && target) { x.push(v); y.push(target.mood); }
  }
  return { x, y };
}

/** Mood when the factor is in its top third versus its bottom third. */
function thirdsGap(x: number[], y: number[]): { low: number; high: number } | undefined {
  const idx = x.map((v, i) => [v, y[i]] as const).sort((a, b) => a[0] - b[0]);
  const k = Math.floor(idx.length / 3);
  if (k < 8) return undefined;
  const lo = idx.slice(0, k), hi = idx.slice(-k);
  if (lo[lo.length - 1][0] === hi[0][0]) return undefined;
  return { low: mean(lo.map((p) => p[1])), high: mean(hi.map((p) => p[1])) };
}

export function insightsFor(log: BeigeLog, entries: RatedEntry[], all: DayEntry[], wholeLog = true): Insight[] {
  const out: Insight[] = [];
  if (entries.length < 7) return out;
  overview(entries, out);
  factorsSameDay(entries, all, out);
  factorsNextDay(entries, all, out);
  morningToEvening(entries, out);
  sleepThreshold(entries, out);
  tags(entries, out);
  weekdays(entries, out);
  thoughtEffects(all, out);
  if (wholeLog) {
    stages(log, entries, out);
    periods(log, entries, out);
  }
  return out.sort((a, b) => b.weight - a.weight);
}

function overview(entries: RatedEntry[], out: Insight[]) {
  const last = entries[entries.length - 1].date;
  const recent = entries.filter((e) => dateToNum(e.date) > dateToNum(last) - 30);
  const before = entries.filter((e) => dateToNum(e.date) <= dateToNum(last) - 30 && dateToNum(e.date) > dateToNum(last) - 60);
  if (recent.length < 14 || before.length < 14) return;
  const diff = mean(recent.map((e) => e.mood)) - mean(before.map((e) => e.mood));
  if (Math.abs(diff) < 0.4) return;
  out.push({
    group: "Overview", tone: diff > 0 ? "up" : "down", weight: 60 + Math.abs(diff) * 10, days: recent.length + before.length,
    title: `Your mood over the last 30 days is ${diff > 0 ? "higher" : "lower"} than in the 30 days before`,
    detail: `Average ${fmt(mean(recent.map((e) => e.mood)))} compared with ${fmt(mean(before.map((e) => e.mood)))}.`,
  });
}

function factorsSameDay(entries: RatedEntry[], all: DayEntry[], out: Insight[]) {
  for (const f of allFactors(all)) {
    if (f.key === "morningMood") continue; // covered by "morning to evening"
    const { x, y } = factorPairs(entries, all, f);
    if (x.length < MIN_CORR_DAYS) continue;
    const r = pearson(x, y);
    if (r === undefined || Math.abs(r) < 0.2 || pValueForR(r, x.length) > 0.05) continue;
    const gap = thirdsGap(x, y);
    out.push({
      group: "Factors", tone: r > 0 ? "up" : "down", weight: 40 + Math.abs(r) * 50, days: x.length,
      title: `More ${lower(f.label)} goes with ${r > 0 ? "better" : "worse"} days`,
      detail: `Correlation ${fmt(r, 2)}.` + (gap ? ` Mood averages ${fmt(gap.high)} on your highest ${lower(f.label)} days and ${fmt(gap.low)} on your lowest.` : ""),
    });
  }
}

function factorsNextDay(entries: RatedEntry[], all: DayEntry[], out: Insight[]) {
  for (const f of allFactors(all)) {
    if (["sleepHours", "sleepQuality", "morningMood", "wakeEase", "rested"].includes(f.key)) continue; // these already describe the night before
    const { x, y } = factorPairs(entries, all, f, 1);
    if (x.length < MIN_CORR_DAYS) continue;
    const r = pearson(x, y);
    if (r === undefined || Math.abs(r) < 0.2 || pValueForR(r, x.length) > 0.05) continue;
    out.push({
      group: "Next day", tone: r > 0 ? "up" : "down", weight: 38 + Math.abs(r) * 50, days: x.length,
      title: `A day with more ${lower(f.label)} is followed by a ${r > 0 ? "better" : "worse"} day`,
      detail: `Correlation ${fmt(r, 2)} between ${lower(f.label)} one day and mood the next.`,
    });
  }
}

function morningToEvening(entries: RatedEntry[], out: Insight[]) {
  const both = entries.filter((e) => typeof e.morningMood === "number");
  if (both.length < MIN_CORR_DAYS) return;
  const change = both.map((e) => e.mood - (e.morningMood as number));
  const up = change.filter((c) => c >= 1).length / both.length;
  const down = change.filter((c) => c <= -1).length / both.length;
  const avg = mean(change);
  out.push({
    group: "Morning to evening", tone: "neutral", weight: 45, days: both.length,
    title: up >= down ? "Your days more often get better than worse" : "Your days more often get worse than better",
    detail: `Mood rose by a step or more from morning to evening on ${Math.round(up * 100)}% of days and fell on ${Math.round(down * 100)}%. Average change ${avg >= 0 ? "+" : ""}${fmt(avg)}.`,
  });
  let best: { f: Factor; r: number; n: number } | undefined;
  for (const f of allFactors(both)) {
    if (["morningMood", "sleepHours", "sleepQuality", "wakeEase", "rested"].includes(f.key)) continue;
    const pts = both.filter((e) => f.get(e) !== undefined);
    if (pts.length < MIN_CORR_DAYS) continue;
    const r = pearson(pts.map((e) => f.get(e) as number), pts.map((e) => e.mood - (e.morningMood as number)));
    if (r === undefined || Math.abs(r) < 0.25 || pValueForR(r, pts.length) > 0.05) continue;
    if (!best || Math.abs(r) > Math.abs(best.r)) best = { f, r, n: pts.length };
  }
  if (best) {
    out.push({
      group: "Morning to evening", tone: best.r > 0 ? "up" : "down", weight: 50 + Math.abs(best.r) * 30, days: best.n,
      title: `Days with more ${lower(best.f.label)} tend to ${best.r > 0 ? "improve" : "get worse"} after the morning`,
      detail: `Correlation ${fmt(best.r, 2)} between ${lower(best.f.label)} and the change from morning to evening mood. This was the strongest link among your fields.`,
    });
  }
}

function sleepThreshold(entries: RatedEntry[], out: Insight[]) {
  const short = entries.filter((e) => (sleepHoursOf(e) ?? 99) < 6.5);
  const enough = entries.filter((e) => (sleepHoursOf(e) ?? -1) >= 7);
  if (short.length < MIN_TAG_DAYS || enough.length < MIN_TAG_DAYS) return;
  const t = welch(short.map((e) => e.mood), enough.map((e) => e.mood));
  if (!t || t.p > 0.05 || Math.abs(t.diff) < 0.5) return;
  out.push({
    group: "Factors", tone: t.diff < 0 ? "down" : "up", weight: 50 + Math.abs(t.diff) * 10, days: short.length + enough.length,
    title: `After nights under 6.5 hours, your mood is ${fmt(Math.abs(t.diff))} points ${t.diff < 0 ? "lower" : "higher"}`,
    detail: `${short.length} short nights averaged ${fmt(mean(short.map((e) => e.mood)))}; ${enough.length} nights of 7 hours or more averaged ${fmt(mean(enough.map((e) => e.mood)))}. Sleep is one of the few factors where trials show cause and effect (Scott et al. 2021).`,
  });
}

function tags(entries: RatedEntry[], out: Insight[]) {
  const labels = new Set<string>();
  for (const e of entries) for (const t of [...e.activities, ...e.tags]) labels.add(t);
  for (const label of labels) {
    const has = (e: DayEntry) => e.activities.includes(label) || e.tags.includes(label);
    const withIt = entries.filter(has), without = entries.filter((e) => !has(e));
    if (withIt.length < MIN_TAG_DAYS || without.length < MIN_TAG_DAYS) continue;
    const t = stratifiedDiff(withIt, without);
    if (!t || t.p > 0.05 || Math.abs(t.diff) < 0.5) continue;
    const adjusted = Math.abs(t.raw - t.diff) >= 0.3;
    out.push({
      group: "Activities and tags", tone: t.diff > 0 ? "up" : "down", weight: 45 + Math.abs(t.diff) * 10, days: withIt.length,
      title: `Days with ${label} are ${fmt(Math.abs(t.diff))} points ${t.diff > 0 ? "better" : "worse"}`,
      detail: `${withIt.length} days with ${label} averaged ${fmt(mean(withIt.map((e) => e.mood)))}, other days ${fmt(mean(without.map((e) => e.mood)))}.` +
        (adjusted
          ? ` Compared within weekdays and within weekends, the difference is ${fmt(t.diff)} rather than ${fmt(t.raw)}, because ${label} days are more often ${t.raw > t.diff ? "weekends" : "weekdays"}.`
          : " Weekdays and weekends were compared separately."),
    });
    const tagDates = new Set(withIt.map((e) => e.date));
    const after = entries.filter((e) => tagDates.has(addDays(e.date, -1)) && !has(e));
    const other = entries.filter((e) => !tagDates.has(addDays(e.date, -1)) && !has(e));
    if (after.length >= MIN_TAG_DAYS && other.length >= MIN_TAG_DAYS) {
      const t2 = stratifiedDiff(after, other);
      if (t2 && t2.p <= 0.05 && Math.abs(t2.diff) >= 0.5) {
        out.push({
          group: "Next day", tone: t2.diff > 0 ? "up" : "down", weight: 40 + Math.abs(t2.diff) * 10, days: after.length,
          title: `The day after ${label}, your mood is ${fmt(Math.abs(t2.diff))} points ${t2.diff > 0 ? "higher" : "lower"}`,
          detail: `Based on ${after.length} days that followed ${label}, compared with other days without ${label}.`,
        });
      }
    }
  }
}

function weekdays(entries: RatedEntry[], out: Insight[]) {
  const groups: number[][] = Array.from({ length: 7 }, () => []);
  for (const e of entries) groups[new Date(e.date + "T12:00:00").getDay()].push(e.mood);
  if (groups.some((g) => g.length < 6)) return;
  const means = groups.map(mean);
  const best = means.indexOf(Math.max(...means)), worst = means.indexOf(Math.min(...means));
  if (means[best] - means[worst] < 0.7) return;
  out.push({
    group: "Rhythms", tone: "neutral", weight: 30 + (means[best] - means[worst]) * 5, days: entries.length,
    title: `${WEEKDAYS[best]} are your best days, ${WEEKDAYS[worst]} your hardest`,
    detail: `Average mood ${fmt(means[best])} on ${WEEKDAYS[best]} and ${fmt(means[worst])} on ${WEEKDAYS[worst]}.`,
  });
}

/** van de Leemput et al. (2014): inertia and variability rising together for weeks. */
export function earlyWarningState(entries: RatedEntry[]): { on: boolean; weeks: number } {
  const roll = rollingDynamics(entries);
  if (roll.length < 10) return { on: false, weeks: 0 };
  const lastDate = roll[roll.length - 1].end;
  const baseWins = roll.filter((w) => w.end <= addDays(lastDate, -28) && w.end > addDays(lastDate, -28 - 120));
  if (baseWins.length < 6) return { on: false, weeks: 0 };
  const baseSd = median(baseWins.map((w) => w.d.sd));
  const baseIn = median(baseWins.map((w) => w.d.inertia!));
  let weeks = 0;
  for (let i = roll.length - 1; i >= 0; i--) {
    const d = roll[i].d;
    if (d.sd > baseSd * 1.15 && d.inertia! > baseIn + 0.1) weeks++;
    else break;
  }
  return { on: weeks >= 3, weeks };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

export const EARLY_WARNING_TEXT =
  "For a few weeks now, good and bad days have carried over more than usual while also swinging more. In research this combination sometimes comes before a shift in mood, though it predicts little for any one person (van de Leemput et al. 2014). It might be a good moment to look after the basics, like sleep, movement and time with people, and to talk to someone you trust if things feel heavy.";

/** For each thought topic, the thing it might nudge on the same day. */
export const THOUGHT_OUTCOMES: Partial<Record<ThoughtTopic, { label: string; get: (e: DayEntry, all: Map<string, DayEntry>) => number | undefined; betterHigh: boolean }>> = {
  exercise: { label: "Exercise minutes", get: (e) => exerciseMinutes(e), betterHigh: true },
  presence: { label: "Being present", get: (e) => e.present, betterHigh: true },
  social: {
    label: "Hours with the people close to you",
    get: (e) => { const xs = [friendsHours(e), partnerHours(e), familyHours(e)]; return xs.every((x) => x === undefined) ? undefined : xs.reduce<number>((a, x) => a + (x ?? 0), 0); },
    betterHigh: true,
  },
  sleep: { label: "Hours slept that night", get: (e, all) => { const n = all.get(addDays(e.date, 1)); return n ? sleepHoursOf(n) : undefined; }, betterHigh: true },
  time: { label: "Feeling rushed", get: (e) => e.rushed, betterHigh: false },
};

export interface ThoughtEffect {
  topic: ThoughtTopic;
  outcome?: string;
  daysWith: number;
  daysWithout: number;
  withMean?: number;
  withoutMean?: number;
  moodWith?: number;
  moodWithout?: number;
  p?: number;
}

/** Compares days with a thought on each topic against days with a thought on another topic. */
export function thoughtEffectTable(all: DayEntry[]): ThoughtEffect[] {
  const byDate = new Map(all.map((e) => [e.date, e]));
  const shown = all.filter((e) => thoughtById(e.thoughtId));
  const nums = (xs: (number | undefined)[]) => xs.filter((v): v is number => v !== undefined);
  return [...new Set(THOUGHTS.map((t) => t.topic))].map((topic) => {
    const o = THOUGHT_OUTCOMES[topic];
    const isTopic = (e: DayEntry) => thoughtById(e.thoughtId)?.topic === topic;
    const w = shown.filter(isTopic), wo = shown.filter((e) => !isTopic(e));
    const vw = o ? nums(w.map((e) => o.get(e, byDate))) : [];
    const vwo = o ? nums(wo.map((e) => o.get(e, byDate))) : [];
    const mw = nums(w.map((e) => e.mood)), mwo = nums(wo.map((e) => e.mood));
    return {
      topic, outcome: o?.label, daysWith: w.length, daysWithout: wo.length,
      withMean: vw.length ? mean(vw) : undefined, withoutMean: vwo.length ? mean(vwo) : undefined,
      moodWith: mw.length ? mean(mw) : undefined, moodWithout: mwo.length ? mean(mwo) : undefined,
      p: vw.length >= 2 && vwo.length >= 2 ? welch(vw, vwo)?.p : undefined,
    };
  });
}

function thoughtEffects(all: DayEntry[], out: Insight[]) {
  for (const r of thoughtEffectTable(all)) {
    const o = THOUGHT_OUTCOMES[r.topic];
    if (!o || r.withMean === undefined || r.withoutMean === undefined) continue;
    if (r.daysWith < MIN_TAG_DAYS || r.daysWithout < MIN_TAG_DAYS || r.p === undefined || r.p > 0.05) continue;
    const diff = r.withMean - r.withoutMean;
    const good = o.betterHigh ? diff > 0 : diff < 0;
    out.push({
      group: "Thoughts of the day", tone: good ? "up" : "neutral", weight: 42, days: r.daysWith,
      title: `On days with a thought about ${r.topic}, ${lower(o.label)} is ${diff > 0 ? "higher" : "lower"}`,
      detail: `${fmt(r.withMean)} on those days compared with ${fmt(r.withoutMean)} on days with other thoughts.`,
    });
  }
}

function stages(log: BeigeLog, entries: RatedEntry[], out: Insight[]) {
  const st = stagesOf(log);
  for (let i = 1; i < st.length; i++) {
    const before = entries.filter((e) => inStage(e.date, st[i - 1]));
    const after = entries.filter((e) => inStage(e.date, st[i]));
    if (before.length < 14 || after.length < 14) continue;
    const t = welch(after.map((e) => e.mood), before.map((e) => e.mood));
    if (!t || Math.abs(t.diff) < 0.4) continue;
    const db = dynamicsOf(before), da = dynamicsOf(after);
    out.push({
      group: "Life stages", tone: t.diff > 0 ? "up" : "down", weight: 55 + Math.abs(t.diff) * 10, days: before.length + after.length,
      title: `Since ${st[i].event?.title ?? "this change"}, your mood is ${fmt(Math.abs(t.diff))} points ${t.diff > 0 ? "higher" : "lower"}`,
      detail: `Average ${fmt(mean(after.map((e) => e.mood)))} over ${after.length} days, compared with ${fmt(mean(before.map((e) => e.mood)))} over ${before.length} days before.` +
        (db && da ? ` Day-to-day variability went from ${fmt(db.sd)} to ${fmt(da.sd)}.` : "") +
        (t.p > 0.05 ? " The difference could still be chance." : "") +
        (after.length < 42 ? " It is still early: people often keep adjusting for months after a change (Luhmann et al. 2012)." : ""),
    });
  }
}

function periods(log: BeigeLog, entries: RatedEntry[], out: Insight[]) {
  for (const p of periodsOf(log)) {
    const range = { start: p.date, end: addDays(p.endDate!, 1) };
    const during = entries.filter((e) => inStage(e.date, range));
    const outside = entries.filter((e) => !inStage(e.date, range));
    if (during.length < 5 || outside.length < 14) continue;
    const t = stratifiedDiff(during, outside);
    if (!t || Math.abs(t.diff) < 0.5) continue;
    out.push({
      group: "Life stages", tone: t.diff > 0 ? "up" : "down", weight: 35 + Math.abs(t.diff) * 10, days: during.length,
      title: `During ${p.title}, mood was ${fmt(Math.abs(t.diff))} points ${t.diff > 0 ? "higher" : "lower"} than usual`,
      detail: `${during.length} days averaged ${fmt(mean(during.map((e) => e.mood)))}, other days ${fmt(mean(outside.map((e) => e.mood)))}. Weekdays and weekends were compared separately.` +
        (during.length < MIN_TAG_DAYS ? " Only a few days, so read this lightly." : ""),
    });
  }
}
