// A report of a chosen period that the person can give to a psychologist or doctor.
// It is one self-contained HTML document: it opens in any browser, prints or saves
// as PDF, and Word opens the .doc version. Everything in it comes from the log.

import type { App } from "./main";
import { Anchor, RESTED, WAKE_EASE, WAKE_HOW, ENERGY, FAMILY, FRIENDS, MOOD_DAY, MOOD_MORNING, PARTNER, PRESENT, RUSHED, SLEEP_QUALITY, STRESS, WORKLOAD, anchorLabel } from "./anchors";
import { DayEntry, TIME_AREAS, areaHours, EVENT_FEELS, EVENT_SIZES, RatedEntry, exerciseMinutes, familyHours, friendsHours, isLate, laptopHours, phoneHours, phoneUnlocks, videoSocialHours, isRated, partnerHours, partnerWord, sleepHoursOf, todayISO } from "./model";
import { DIFFICULTY, GAD7, PHQ9, QUESTIONNAIRES, SWLS, band, score } from "./questionnaires";
import { EARLY_WARNING_TEXT, earlyWarningState, insightsFor } from "./insights";
import { addDays, dateToNum, dynamicsOf, mean, sd } from "./stats";
import { isDesktop, isPhoneApp } from "./storage";
import { h, showModal, toast } from "./ui";
import { markdownToHtml } from "./markdown";

export const REPORT_PERIODS = [
  { days: 7, label: "Last week" },
  { days: 30, label: "Last month" },
  { days: 91, label: "Last 3 months" },
  { days: 365, label: "Last 12 months" },
];

export interface ReportOptions {
  days: number;
  journal: boolean; // include private details: journal text, high and low points, habits
  word: boolean; // formatted for Word (.doc)
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fmtDate = (d: string, long = false) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", long
  ? { weekday: "short", day: "numeric", month: "short", year: "numeric" }
  : { day: "numeric", month: "short", year: "numeric" });
const n1 = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? "" : v.toFixed(1));
const avgOf = (es: DayEntry[], get: (e: DayEntry) => number | undefined) => {
  const xs = es.map(get).filter((x): x is number => typeof x === "number");
  return xs.length ? { m: mean(xs), n: xs.length, sd: xs.length > 1 ? sd(xs) : undefined } : undefined;
};

/** A plain mood chart for the report: daily mood as dots, the 7-day average as a line. */
function moodSvg(entries: RatedEntry[], start: string, end: string): string {
  const W = 680, H = 190, L = 34, R = 10, T = 10, B = 24;
  const x0 = dateToNum(start), x1 = Math.max(dateToNum(end), x0 + 1);
  const X = (d: string) => L + ((dateToNum(d) - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v: number) => T + ((10 - v) / 9) * (H - T - B);
  const grid = [1, 4, 7, 10].map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e6ddd0"/><text x="${L - 6}" y="${Y(v) + 4}" font-size="10" text-anchor="end" fill="#7a6f62">${v}</text>`).join("");
  const dots = entries.map((e) => `<circle cx="${X(e.date).toFixed(1)}" cy="${Y(e.mood).toFixed(1)}" r="2.6" fill="#b4552f" opacity="0.55"/>`).join("");
  // 7-day average, broken where there are gaps of more than 3 days.
  const segs: string[] = [];
  let cur: string[] = [];
  let prev: string | undefined;
  for (const e of entries) {
    const win = entries.filter((x) => x.date <= e.date && x.date > addDays(e.date, -7));
    if (prev && dateToNum(e.date) - dateToNum(prev) > 3) { if (cur.length > 1) segs.push(cur.join(" ")); cur = []; }
    if (win.length >= 3) cur.push(`${X(e.date).toFixed(1)},${Y(mean(win.map((x) => x.mood))).toFixed(1)}`);
    prev = e.date;
  }
  if (cur.length > 1) segs.push(cur.join(" "));
  const lines = segs.map((p) => `<polyline points="${p}" fill="none" stroke="#1f7fae" stroke-width="2"/>`).join("");
  const labels = `<text x="${L}" y="${H - 6}" font-size="10" fill="#7a6f62">${esc(fmtDate(start))}</text><text x="${W - R}" y="${H - 6}" font-size="10" text-anchor="end" fill="#7a6f62">${esc(fmtDate(end))}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily evening mood, 1 to 10">${grid}${dots}${lines}${labels}</svg>`;
}

function scaleText(name: string, list: Anchor[]): string {
  return `<tr><td>${esc(name)}</td><td>${list.map((a) => `${a.value} ${esc(a.label)}`).join(", ")}</td></tr>`;
}

export function buildReport(app: App, o: ReportOptions): string {
  const end = todayISO();
  const start = addDays(end, -(o.days - 1));
  const log = app.log;
  const inRange = (d: string) => d >= start && d <= end;
  const all = [...log.entries].filter((e) => inRange(e.date)).sort((a, b) => a.date.localeCompare(b.date));
  const rated = all.filter(isRated);
  const prevAll = log.entries.filter((e) => e.date >= addDays(start, -o.days) && e.date < start);
  const period = REPORT_PERIODS.find((p) => p.days === o.days)?.label.toLowerCase() ?? `${o.days} days`;
  const pw = partnerWord();
  const parts: string[] = [];

  parts.push(`<h1>Mood journal report</h1>
<p class="sub">${esc(fmtDate(start, true))} to ${esc(fmtDate(end, true))} (${esc(period)}). Made with The Beige Log on ${esc(fmtDate(todayISO()))}.</p>
<p class="note">This is a self-kept daily journal. Each evening the person picks the description that fits best for mood and other ratings; the app stores those choices as numbers (mood 1 to 10, the rest 1 to 5; the words for each number are listed at the end). Time use, sleep hours and time with people come from their Google Calendar through a separate summary, when they used it. Monthly questionnaires are the standard PHQ-9, GAD-7 and Satisfaction With Life Scale in their published wording.</p>`);

  // Summary.
  const mood = avgOf(rated, (e) => e.mood), prevMood = avgOf(prevAll, (e) => e.mood);
  const row = (label: string, get: (e: DayEntry) => number | undefined, list?: Anchor[], unit = "") => {
    const a = avgOf(all, get), p = avgOf(prevAll, get);
    if (!a) return "";
    const word = list ? ` (${esc(anchorLabel(list, a.m))})` : "";
    const d = p ? Math.round((a.m - p.m) * 10) / 10 : undefined;
    const change = d === undefined ? "" : d === 0 ? "0.0" : `${d > 0 ? "+" : ""}${d.toFixed(1)}`;
    return `<tr><td>${esc(label)}</td><td>${n1(a.m)}${unit}${word}</td><td>${a.sd === undefined ? "" : n1(a.sd)}</td><td>${a.n}</td><td>${change}</td></tr>`;
  };
  const moods = rated.map((e) => e.mood);
  parts.push(`<h2>Summary</h2>
<p>${all.length} of ${o.days} days have an entry (${rated.length} with an evening mood). ${moods.length ? `Good days (7 or more): ${Math.round((moods.filter((m) => m >= 7).length / moods.length) * 100)}%. Hard days (4 or less): ${Math.round((moods.filter((m) => m <= 4).length / moods.length) * 100)}%.` : ""}${mood && prevMood ? ` Average evening mood ${mood.m >= prevMood.m ? "rose" : "fell"} from ${n1(prevMood.m)} in the ${esc(period)} before to ${n1(mood.m)}.` : ""}</p>
<table><thead><tr><th>Measure</th><th>Average</th><th>SD</th><th>Days</th><th>Change from the previous ${esc(period.replace(/^last /, ""))}</th></tr></thead><tbody>
${row("Evening mood (1 to 10)", (e) => e.mood, MOOD_DAY)}
${row("Mood on waking (1 to 10)", (e) => e.morningMood, MOOD_MORNING)}
${row("Energy (1 to 5)", (e) => e.energy, ENERGY)}
${row("Stress (1 to 5)", (e) => e.stress, STRESS)}
${row("Present in the moment (1 to 5)", (e) => e.present, PRESENT)}
${row("Feeling rushed (1 to 5)", (e) => e.rushed, RUSHED)}
${row("Workload (1 to 5)", (e) => e.workload, WORKLOAD)}
${row("Sleep quality (1 to 5)", (e) => e.sleepQuality, SLEEP_QUALITY)}
${row("Feeling rested on waking (1 to 5, Consensus Sleep Diary)", (e) => e.rested, RESTED)}
${row("Ease of getting up (1 to 5)", (e) => e.wakeEase, WAKE_EASE)}
${row("Hours slept", sleepHoursOf, undefined, " h")}
${row(`Relationship with ${pw} (1 to 5)`, (e) => e.partner, PARTNER)}
${row(`Hours with ${pw}`, partnerHours, undefined, " h")}
${row("Relationships with friends (1 to 5)", (e) => e.friends, FRIENDS)}
${row("Hours with friends", friendsHours, undefined, " h")}
${row("Relationships with family (1 to 5)", (e) => e.family, FAMILY)}
${row("Hours with family", familyHours, undefined, " h")}
${row("Exercise minutes", exerciseMinutes, undefined, " min")}
${row("Phone screen time", phoneHours, undefined, " h")}
${row("Laptop screen time", laptopHours, undefined, " h")}
${row("Video and social apps", videoSocialHours, undefined, " h")}
${row("Phone unlocks", phoneUnlocks)}
</tbody></table>`);

  if (rated.length >= 2 && !o.word) parts.push(`<h2>Evening mood</h2><p class="small">Dots are single days; the line is the 7-day average.</p>${moodSvg(rated, start, end)}`);

  // Mood dynamics and the early warning flag.
  const dyn = dynamicsOf(rated);
  if (dyn) {
    parts.push(`<h2>Mood dynamics</h2><table><tbody>
<tr><td>Variability (SD of evening mood)</td><td>${n1(dyn.sd)}</td></tr>
<tr><td>Average change from one day to the next</td><td>${dyn.jump === undefined ? "needs more consecutive days" : n1(dyn.jump)}</td></tr>
<tr><td>Inertia (lag-1 autocorrelation, needs 10 pairs of consecutive days)</td><td>${dyn.inertia === undefined ? "not enough consecutive days" : dyn.inertia.toFixed(2)}</td></tr>
</tbody></table>`);
  }
  const warn = earlyWarningState(log.entries.filter(isRated).filter((e) => e.date <= end));
  if (warn.on) parts.push(`<p class="flag"><strong>Flag shown in the app:</strong> mood has been both stickier and more changeable for about ${warn.weeks} weeks. ${esc(EARLY_WARNING_TEXT)}</p>`);

  // Questionnaires.
  const cis = log.checkins.filter((c) => inRange(c.date)).sort((a, b) => a.date.localeCompare(b.date));
  const before = log.checkins.filter((c) => c.date < start).sort((a, b) => b.date.localeCompare(a.date))[0];
  const shownCis = before ? [before, ...cis] : cis;
  if (shownCis.length) {
    const sc = (q: typeof PHQ9, v?: number[]) => { const s = score(v); return s === undefined ? "" : `${s} (${esc(band(q, s))})`; };
    parts.push(`<h2>Monthly questionnaires</h2>${before ? `<p class="small">The first row is the last check-in before this period, for comparison.</p>` : ""}
<table><thead><tr><th>Date</th><th>PHQ-9 (0 to 27)</th><th>GAD-7 (0 to 21)</th><th>SWLS (5 to 35)</th><th>PHQ-9 item 9</th><th>Difficulty (PHQ-9 / GAD-7)</th></tr></thead><tbody>
${shownCis.map((c) => `<tr><td>${esc(fmtDate(c.date))}</td><td>${sc(PHQ9, c.phq9)}</td><td>${sc(GAD7, c.gad7)}</td><td>${sc(SWLS, c.swls)}</td><td>${c.phq9 ? (c.phq9[8] > 0 ? `<strong>${c.phq9[8]}</strong>` : "0") : ""}</td><td>${c.phq9Difficulty === undefined && c.gad7Difficulty === undefined ? "" : [c.phq9Difficulty, c.gad7Difficulty].map((d) => (d === undefined ? "not answered" : esc(DIFFICULTY[d].label))).join(" / ")}</td></tr>`).join("\n")}
</tbody></table>`);
    for (const q of QUESTIONNAIRES) {
      const withQ = shownCis.filter((c) => c[q.key]);
      if (!withQ.length) continue;
      parts.push(`<h3>${esc(q.title)}: answers per item</h3><p class="small">${esc(q.intro)} Answers: ${q.options.map((x) => `${x.value} ${esc(x.label)}`).join(", ")}.</p>
<table><thead><tr><th>Item</th>${withQ.map((c) => `<th>${esc(fmtDate(c.date))}</th>`).join("")}</tr></thead><tbody>
${q.items.map((it, i) => `<tr><td>${i + 1}. ${esc(it)}</td>${withQ.map((c) => `<td>${c[q.key]![i]}</td>`).join("")}</tr>`).join("\n")}
</tbody></table>`);
    }
  }

  // What the app noticed in this period.
  const found = insightsFor(log, rated, all, false);
  if (found.length) {
    parts.push(`<h2>Patterns the app found in this period</h2><p class="small">Associations in this person's own data, each with the number of days behind it. Correlations need at least 30 days, so short periods show few or none.</p><ul>${found.slice(0, 20).map((i) => `<li><strong>${esc(i.title)}.</strong> ${esc(i.detail)} <span class="muted">(${i.days} days)</span></li>`).join("")}</ul>`);
  }

  // How they woke up.
  const wakeCounts = WAKE_HOW.map((w) => [w.label, all.filter((e) => e.wakeHow === w.value).length] as const).filter(([, n]) => n > 0);
  if (wakeCounts.length) parts.push(`<h2>Waking up</h2><p>How the person woke up, in days: ${wakeCounts.map(([l, n]) => `${esc(l)} ${n}`).join(", ")}.</p>`);

  // Habits, only with private details.
  const habitList = log.settings?.habits ?? [];
  if (o.journal && habitList.length) {
    const hrows = habitList.map((hb) => {
      const asked = all.filter((e) => e.habits !== undefined);
      if (!asked.length) return "";
      const done = asked.filter((e) => e.habits!.includes(hb.id)).length;
      return `<tr><td>${esc(hb.name)}</td><td>${hb.kind === "good" ? "Positive" : hb.kind === "bad" ? "Negative" : "Neutral"}</td><td>${done} of ${asked.length} days</td></tr>`;
    }).join("");
    if (hrows) parts.push(`<h2>Habits</h2><table><thead><tr><th>Habit</th><th>Connotation</th><th>Done</th></tr></thead><tbody>${hrows}</tbody></table>`);
  }

  // Life events.
  const evs = log.events.filter((e) => (e.endDate ?? e.date) >= addDays(start, -365) && e.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  if (evs.length) {
    parts.push(`<h2>Life events</h2><p class="small">Events in this period and in the 12 months before it.</p><table><thead><tr><th>Date</th><th>Event</th><th>Area</th><th>How big</th><th>How it felt</th></tr></thead><tbody>
${evs.map((e) => `<tr${inRange(e.date) ? ' class="in"' : ""}><td>${esc(fmtDate(e.date))}${e.endDate ? ` to ${esc(fmtDate(e.endDate))}` : ""}</td><td>${esc(e.title)}</td><td>${esc(e.category ?? "")}</td><td>${esc(EVENT_SIZES.find((s) => s.value === e.size)?.label ?? "")}</td><td>${esc(EVENT_FEELS.find((f) => f.value === e.feel)?.label ?? "")}</td></tr>`).join("\n")}
</tbody></table>`);
  }

  // Time use.
  const totals = new Map<string, { h: number; days: number }>();
  let tuDays = 0;
  for (const e of all) {
    if (areaHours(e, "Sleep") === undefined && !e.hours) continue;
    tuDays++;
    for (const a of TIME_AREAS) {
      const v = areaHours(e, a) ?? 0;
      const cur = totals.get(a) ?? { h: 0, days: 0 };
      cur.h += v; cur.days++;
      totals.set(a, cur);
    }
  }
  if (tuDays) {
    parts.push(`<h2>Time use</h2><p class="small">From the hours logged per area of life on ${tuDays} days. Hours per day on average over those days.</p><table><thead><tr><th>Area</th><th>Hours per day</th></tr></thead><tbody>
${[...totals.entries()].sort((a, b) => b[1].h - a[1].h).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${n1(v.h / tuDays)}</td></tr>`).join("\n")}
</tbody></table>`);
    const reviews = (log.reviews ?? []).filter((r) => r.start >= start && r.end <= end && /full/i.test(r.title));
    if (reviews.length && o.journal) parts.push(`<h3>Weekly time reviews</h3>${reviews.map((r) => `<p><strong>${esc(fmtDate(r.start))} to ${esc(fmtDate(r.end))}.</strong></p><div class="md">${markdownToHtml(r.text)}</div>`).join("")}`);
  }

  // Day by day.
  const tag = (e: DayEntry) => [...e.activities, ...e.tags].join(", ");
  parts.push(`<h2>Day by day</h2><p class="small">Ratings as stored (words for each number at the end). "Late" marks evenings written two or more days after the day.</p>
<table class="days"><thead><tr><th>Date</th><th>Woke</th><th>Mood</th><th>Energy</th><th>Stress</th><th>Present</th><th>Rushed</th><th>Work</th><th>Sleep h</th><th>Sleep q</th><th>People h</th><th>Tags</th>${o.journal ? "<th>Notes</th>" : ""}</tr></thead><tbody>
${all.map((e) => {
    const ppl = [partnerHours(e), friendsHours(e), familyHours(e)];
    const pplText = ppl.every((x) => x === undefined) ? "" : ppl.reduce<number>((a, x) => a + (x ?? 0), 0).toFixed(1);
    const notes = o.journal ? [e.highPoint && `High: ${e.highPoint}`, e.lowPoint && `Low: ${e.lowPoint}`, e.journal].filter(Boolean).join(" | ") : "";
    const v = (x?: number) => (x === undefined ? "" : String(x));
    return `<tr><td>${esc(fmtDate(e.date, true))}${isLate(e) ? ' <span class="late">late</span>' : ""}</td><td>${v(e.morningMood)}</td><td><strong>${v(e.mood)}</strong></td><td>${v(e.energy)}</td><td>${v(e.stress)}</td><td>${v(e.present)}</td><td>${v(e.rushed)}</td><td>${v(e.workload)}</td><td>${n1(sleepHoursOf(e))}</td><td>${v(e.sleepQuality)}</td><td>${pplText}</td><td>${esc(tag(e))}</td>${o.journal ? `<td>${esc(notes)}</td>` : ""}</tr>`;
  }).join("\n")}
</tbody></table>`);

  parts.push(`<h2>What the numbers mean</h2><table><tbody>
${scaleText("Evening mood", MOOD_DAY)}${scaleText("Mood on waking", MOOD_MORNING)}${scaleText("Energy", ENERGY)}${scaleText("Stress", STRESS)}${scaleText("Present", PRESENT)}${scaleText("Rushed", RUSHED)}${scaleText("Workload", WORKLOAD)}${scaleText("Sleep quality", SLEEP_QUALITY)}${scaleText("Feeling rested (Consensus Sleep Diary item 10)", RESTED)}${scaleText("Ease of getting up", WAKE_EASE)}
</tbody></table>
<p class="small">References: PHQ-9, Kroenke, Spitzer and Williams 2001. GAD-7, Spitzer et al. 2006. Satisfaction With Life Scale, Diener et al. 1985. Consensus Sleep Diary, Carney et al. 2012. Mood inertia and variability, Houben et al. 2015.</p>`);

  const css = `body{font-family:"Segoe UI",Calibri,Arial,sans-serif;color:#2f2a24;max-width:880px;margin:32px auto;padding:0 24px;line-height:1.45;font-size:13.5px}
h1{font-family:Georgia,serif;font-weight:500;font-size:26px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid #e6ddd0;padding-bottom:4px}h3{font-size:14px;margin:18px 0 6px}
.sub{color:#7a6f62;margin:0 0 12px}.note{background:#f6f0e6;padding:10px 14px;border-radius:8px}.small{color:#7a6f62;font-size:12px}.muted{color:#7a6f62}
table{border-collapse:collapse;width:100%;margin:6px 0 10px}th,td{border:1px solid #e6ddd0;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f6f0e6;font-weight:600}
table.days{font-size:11.5px}tr.in td{background:#fbf7f0}.late{font-size:10px;color:#8a5a00}.flag{background:#e9eef0;padding:10px 14px;border-radius:8px}
.pre{white-space:pre-wrap;background:#f6f0e6;padding:8px 12px;border-radius:6px}
.md{background:#f6f0e6;padding:8px 12px;border-radius:6px}.md p,.md ul,.md ol{margin:0 0 6px}
@media print{body{margin:0;max-width:none}h2{break-after:avoid}tr{break-inside:avoid}}`;
  const head = o.word
    ? `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Mood journal report</title><style>${css}</style></head>`
    : `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Mood journal report</title><style>${css}</style></head>`;
  return `${head}<body>${parts.join("\n")}</body></html>`;
}

async function saveReport(html: string, word: boolean, days: number) {
  const name = `mood-report-${todayISO()}-${days}d.${word ? "doc" : "html"}`;
  if (isPhoneApp) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<boolean>("android_save_report", { name, contents: html });
  }
  if (isDesktop) {
    const [{ invoke }, dialog] = await Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/plugin-dialog")]);
    const path = await dialog.save({ defaultPath: name, title: "Save the report", filters: [word ? { name: "Word document", extensions: ["doc"] } : { name: "Web page", extensions: ["html"] }] });
    if (!path) return false;
    await invoke("write_report", { path, contents: html });
    return true;
  }
  const a = h("a", { href: URL.createObjectURL(new Blob([html], { type: word ? "application/msword" : "text/html" })), download: name });
  document.body.append(a); a.click(); a.remove();
  return true;
}

function printReport(html: string) {
  const frame = h("iframe", { style: "position:fixed;right:0;bottom:0;width:0;height:0;border:0", "aria-hidden": "true" });
  document.body.append(frame);
  const doc = frame.contentDocument!;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 60_000); }, 300);
}

/** The export window: pick a period and a format. */
export function showReportDialog(app: App) {
  let days = 30;
  const seg = h("div", { class: "seg" });
  const drawSeg = () => seg.replaceChildren(...REPORT_PERIODS.map((p) => h("button", { type: "button", class: p.days === days ? "on" : "", onclick: () => { days = p.days; drawSeg(); } }, p.label)));
  drawSeg();
  const journal = h("input", { type: "checkbox", id: "report-journal" });
  const opts = (word: boolean): ReportOptions => ({ days, journal: journal.checked, word });
  const run = async (word: boolean) => {
    try {
      if (await saveReport(buildReport(app, opts(word)), word, days)) toast("Report saved");
    } catch (e) { toast("Could not save the report: " + String(e instanceof Error ? e.message : e), "error"); }
  };
  showModal("Export a report", "report-modal", [
    h("h2", {}, "Export a report"),
    h("p", { class: "muted" }, "A summary of your log for a psychologist or doctor: averages and changes, a mood chart, mood dynamics, your questionnaire scores item by item, life events, time use and every day in a table."),
    h("div", { class: "field" }, h("label", {}, "Period"), seg),
    h("label", { class: "check block", for: "report-journal" }, journal, " Include private details: journal text, high and low points, habits and weekly time reviews"),
    h("p", { class: "fine" }, "Off by default because the journal is private. The report is saved only where you choose; nothing is sent anywhere."),
    h("div", { class: "row-start" },
      // The phone's web view can't print; save the web page and print it from a browser instead.
      isPhoneApp ? "" : h("button", { class: "primary", onclick: () => printReport(buildReport(app, opts(false))) }, "Print or save as PDF"),
      h("button", { onclick: () => run(true) }, "Save for Word (.doc)"),
      h("button", { onclick: () => run(false) }, "Save as web page (.html)"),
    ),
    isPhoneApp ? h("p", { class: "fine" }, "For a PDF on the phone, save the web page, open it in Chrome and choose Share, then Print, then Save as PDF.") : "",
  ]);
}
