// Weekly reviews: the work week (Monday to Friday) and the full week (Monday to Sunday). Each period shows a
// summary of the mental log for those days, worked out by the app, and the time
// audit review for the same days when the time_audit skill wrote one. Daily
// time audits stay on each day's Today page.

import type { App } from "../main";
import { ENERGY, MOOD_DAY, MOOD_MORNING, PRESENT, RUSHED, SLEEP_QUALITY, STRESS, WORKLOAD, Anchor, anchorLabel } from "../anchors";
import { DayEntry, TimeUseReview, exerciseMinutes, familyHours, friendsHours, laptopHours, partnerHours, partnerWord, phoneHours, phoneUnlocks, videoSocialHours, sleepHoursOf, todayISO } from "../model";
import { addDays, mean } from "../stats";
import { parseTimeUse } from "../timeuse";
import { h, prettyDate } from "../ui";

export type PeriodKind = "start" | "work" | "full";
export const PERIODS: { id: PeriodKind; title: string; days: number; hint: string }[] = [
  { id: "work", title: "Work week", days: 5, hint: "Monday to Friday" },
  { id: "full", title: "Full week", days: 7, hint: "Monday to Sunday" },
];

/** Which period a review from the skill belongs to: by its title, or by its length if the title is unusual. */
export function periodOf(r: TimeUseReview): PeriodKind {
  const t = r.title.toLowerCase();
  if (/start|beginning/.test(t)) return "start";
  if (/work/.test(t)) return "work";
  if (/full|whole/.test(t)) return "full";
  const days = Math.round((Date.parse(r.end) - Date.parse(r.start)) / 864e5) + 1;
  return days <= 3 ? "start" : days <= 5 ? "work" : "full";
}

function mondayOf(date: string): string {
  const dow = new Date(date + "T12:00:00").getDay(); // 0 = Sunday
  return addDays(date, -((dow + 6) % 7));
}

const fmtH = (x: number) => (x < 1 ? `${Math.round(x * 60)} min` : `${x.toFixed(1)} h`);

function avg(es: DayEntry[], get: (e: DayEntry) => number | undefined) {
  const xs = es.map(get).filter((x): x is number => typeof x === "number");
  return xs.length ? { value: mean(xs), n: xs.length } : undefined;
}

function sum(es: DayEntry[], get: (e: DayEntry) => number | undefined) {
  const xs = es.map(get).filter((x): x is number => typeof x === "number");
  return xs.length ? xs.reduce((a, b) => a + b, 0) : undefined;
}

function moodVsUsual(diff: number): string {
  const a = Math.abs(diff);
  if (a < 0.4) return "about your usual";
  const dir = diff > 0 ? "better" : "lower";
  return a < 1 ? `a bit ${dir} than your usual` : a < 2 ? `clearly ${dir} than your usual` : `much ${dir} than your usual`;
}

/** The mental log summary for a run of days. */
function logSummary(app: App, start: string, end: string): HTMLElement {
  const es = app.log.entries.filter((e) => e.date >= start && e.date <= end);
  const rated = es.filter((e) => e.mood !== undefined);
  if (!rated.length && !es.some((e) => e.morningMood !== undefined)) {
    return h("p", { class: "muted" }, "Nothing logged for these days.");
  }
  const allMood = avg(app.log.entries, (e) => e.mood);
  const mood = avg(es, (e) => e.mood);
  const word = (list: Anchor[], a?: { value: number; n: number }) => (a ? anchorLabel(list, a.value) : "…");
  const rows: [string, string][] = [];
  const add = (label: string, list: Anchor[], get: (e: DayEntry) => number | undefined) => {
    const a = avg(es, get);
    if (a) rows.push([label, word(list, a)]);
  };
  add("Woke up", MOOD_MORNING, (e) => e.morningMood);
  add("Energy", ENERGY, (e) => e.energy);
  add("Stress", STRESS, (e) => e.stress);
  add("Present", PRESENT, (e) => e.present);
  add("Rushed", RUSHED, (e) => e.rushed);
  add("Workload", WORKLOAD, (e) => e.workload);
  const sq = avg(es, (e) => e.sleepQuality);
  if (sq) rows.push(["Sleep quality", anchorLabel(SLEEP_QUALITY, sq.value)]);
  const highs = [...new Set(es.filter((e) => e.highPoint).map((e) => e.highPoint!))];
  const lows = [...new Set(es.filter((e) => e.lowPoint).map((e) => e.lowPoint!))];
  const tags = new Map<string, number>();
  for (const e of es) for (const t of [...e.activities, ...e.tags]) tags.set(t, (tags.get(t) ?? 0) + 1);

  return h("div", { class: "week-log" },
    h("p", { class: "week-mood" },
      mood ? h("strong", {}, anchorLabel(MOOD_DAY, mood.value)) : "No evening mood logged",
      mood && allMood && app.log.entries.length >= 14 ? `, ${moodVsUsual(mood.value - allMood.value)}` : "",
      h("span", { class: "muted" }, ` · ${es.length} of ${Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1} days logged`)),
    rows.length ? h("dl", { class: "week-rows" }, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])) : "",
    highs.length ? h("p", { class: "small" }, h("span", { class: "muted" }, "High points: "), highs.join("; ")) : "",
    lows.length ? h("p", { class: "small" }, h("span", { class: "muted" }, "Low points: "), lows.join("; ")) : "",
    tags.size ? h("div", { class: "entry-tags" }, ...[...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => h("span", { class: "tag small" }, n > 1 ? `${t} ×${n}` : t))) : "",
  );
}

/** Time from the time audit lines for a run of days: sleep, people, exercise and each calendar. */
function timeSummary(app: App, start: string, end: string): HTMLElement | "" {
  const es = app.log.entries.filter((e) => e.date >= start && e.date <= end);
  const rows: [string, string][] = [];
  const sleep = avg(es, sleepHoursOf);
  if (sleep) rows.push(["Sleep", `${sleep.value.toFixed(1)} h a night`]);
  const gf = sum(es, partnerHours), fr = sum(es, friendsHours), fa = sum(es, familyHours), ex = sum(es, exerciseMinutes);
  if (gf !== undefined) rows.push([`With ${partnerWord()}`, fmtH(gf)]);
  if (fr !== undefined) rows.push(["With friends", fmtH(fr)]);
  if (fa !== undefined) rows.push(["With family", fmtH(fa)]);
  if (ex !== undefined) rows.push(["Exercise", `${Math.round(ex)} min`]);
  const ph = avg(es, phoneHours), lp = avg(es, laptopHours), vs = avg(es, videoSocialHours), ul = avg(es, phoneUnlocks);
  if (ph) rows.push(["Phone", `${fmtH(ph.value)} a day${ul ? `, ${Math.round(ul.value)} unlocks` : ""}`]);
  if (lp) rows.push(["Laptop", `${fmtH(lp.value)} a day`]);
  if (vs) rows.push(["Video and social", `${fmtH(vs.value)} a day`]);
  const totals = new Map<string, number>();
  for (const e of es) {
    const t = parseTimeUse(e.timeUse);
    if (!t) continue;
    for (const [k, v] of Object.entries(t.categories)) if (k.toLowerCase() !== "sleep") totals.set(k, (totals.get(k) ?? 0) + v);
  }
  if (!rows.length && !totals.size) return "";
  return h("div", { class: "week-time" },
    rows.length ? h("dl", { class: "week-rows" }, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])) : "",
    totals.size ? h("p", { class: "small" }, h("span", { class: "muted" }, "Time use: "),
      [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmtH(v)}`).join(", ")) : "");
}

export function weeksView(page: HTMLElement, app: App, arg?: string) {
  let kind: PeriodKind = (PERIODS.find((p) => p.id === arg)?.id) ?? "full";
  let shown = 8;
  const seg = h("div", { class: "seg" });
  const list = h("div", { class: "weeks" });
  const today = todayISO();
  const reviews = app.log.reviews ?? [];
  const first = [...app.log.entries.map((e) => e.date), ...reviews.map((r) => r.start)].sort()[0];

  const draw = () => {
    const p = PERIODS.find((x) => x.id === kind)!;
    seg.replaceChildren(...PERIODS.map((x) => h("button", { class: x.id === kind ? "on" : "", onclick: () => { kind = x.id; shown = 8; draw(); } }, x.title)));
    const periods: { start: string; end: string; review?: TimeUseReview }[] = [];
    const byStart = new Map(reviews.filter((r) => periodOf(r) === kind).map((r) => [r.start + "|" + r.end, r]));
    if (first) {
      for (let mon = mondayOf(today); mon >= mondayOf(first); mon = addDays(mon, -7)) {
        const end = addDays(mon, p.days - 1);
        periods.push({ start: mon, end, review: byStart.get(mon + "|" + end) });
        byStart.delete(mon + "|" + end);
      }
    }
    // Reviews whose dates don't line up with a Monday still get shown.
    for (const r of byStart.values()) periods.push({ start: r.start, end: r.end, review: r });
    periods.sort((a, b) => b.start.localeCompare(a.start));
    list.replaceChildren(
      periods.length ? "" : h("p", { class: "empty" }, "No days logged yet."),
      ...periods.slice(0, shown).map((x) => {
        const ongoing = x.end >= today;
        return h("section", { class: "card week" },
          h("h2", {}, `${prettyDate(x.start)} to ${prettyDate(x.end)}`, ongoing ? h("span", { class: "muted small" }, " · so far") : ""),
          h("div", { class: "week-cols" },
            h("div", {}, h("h3", {}, "Mental log"), logSummary(app, x.start, x.end < today ? x.end : today)),
            h("div", {}, h("h3", {}, "Time audit"),
              h("div", { class: "audit-card" },
                timeSummary(app, x.start, x.end < today ? x.end : today),
                x.review
                  ? h("div", { class: "audit-text" }, x.review.text)
                  : h("p", { class: "muted small" }, ongoing
                      ? `Review not written yet. time_audit writes the ${p.title.toLowerCase()} review the day after ${prettyDate(x.end)}.`
                      : "No review from time_audit for these days."))),
          ));
      }),
      periods.length > shown ? h("button", { class: "quiet", onclick: () => { shown += 8; draw(); } }, "Show earlier weeks") : "",
    );
  };

  page.append(
    h("h1", {}, "Weekly reviews"),
    h("div", { class: "filters" }, seg),
    list,
  );
  draw();
}
