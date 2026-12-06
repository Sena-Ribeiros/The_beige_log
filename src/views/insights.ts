import type { App } from "../main";
import { DayEntry, NUMERIC_FACTORS, todayISO } from "../model";
import { Bar, barChart, moodTimeline } from "../charts";
import { insightsFor } from "../insights";
import { addDays, inStage, mean, pearson, periodsOf, sortedEntries, stagesOf } from "../stats";
import { h, prettyDate } from "../ui";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function insightsView(page: HTMLElement, app: App) {
  const all = sortedEntries(app.log);
  const stages = stagesOf(app.log);

  if (all.length < 3) {
    page.append(h("h1", {}, "Insights"), h("p", { class: "empty" }, "Log a few days first. Charts appear after 3 days, and the app starts finding patterns after about two weeks."));
    return;
  }

  const range = h("select", { "aria-label": "Time range" },
    h("option", { value: "all" }, "All time"),
    h("option", { value: "365" }, "Last 12 months"),
    h("option", { value: "90" }, "Last 3 months"),
    h("option", { value: "30" }, "Last 30 days"));
  const stageSel = h("select", { "aria-label": "Life stage" },
    h("option", { value: "" }, "All life stages"),
    ...stages.map((s, i) => h("option", { value: i }, s.label)));
  const showStages = h("input", { type: "checkbox", id: "show-stages" });
  showStages.checked = stages.length > 1;

  const body = h("div");
  page.append(
    h("h1", {}, "Insights"),
    h("div", { class: "filters" }, range, stageSel, h("label", { class: "check", for: "show-stages" }, showStages, " Show life stages")),
    body,
  );

  const draw = () => {
    let entries = all;
    if (range.value !== "all") {
      const from = addDays(todayISO(), -Number(range.value));
      entries = entries.filter((e) => e.date >= from);
    }
    const st = stageSel.value === "" ? undefined : stages[Number(stageSel.value)];
    if (st) entries = entries.filter((e) => inStage(e.date, st));
    const filtered = entries.length !== all.length;
    body.replaceChildren();
    if (entries.length < 3) {
      body.append(h("p", { class: "empty" }, "Not enough days in this selection."));
      return;
    }

    // Stat tiles.
    const moods = entries.map((e) => e.mood);
    const span = Math.round((Date.parse(entries[entries.length - 1].date) - Date.parse(entries[0].date)) / 86_400_000) + 1;
    body.append(h("div", { class: "tiles" },
      tile("Average mood", mean(moods).toFixed(1), "out of 10"),
      tile("Days logged", String(entries.length), `${Math.round((entries.length / span) * 100)}% of days since ${prettyDate(entries[0].date)}`),
      tile("Good days", `${Math.round((moods.filter((m) => m >= 7).length / moods.length) * 100)}%`, "mood 7 or more"),
      tile("Hard days", `${Math.round((moods.filter((m) => m <= 4).length / moods.length) * 100)}%`, "mood 4 or less"),
      tile("Current streak", String(streak(all)), "days in a row"),
    ));

    // Timeline.
    const tl = h("div", { class: "chart" });
    body.append(h("section", { class: "card" }, h("h2", {}, "Mood over time"), tl));
    moodTimeline(tl, entries, st ? [] : stages, periodsOf(app.log), { showStages: showStages.checked && !st });

    // Automatic insights.
    const found = insightsFor(app.log, filtered ? entries : undefined);
    body.append(h("section", { class: "card" },
      h("h2", {}, "What the app noticed"),
      found.length === 0
        ? h("p", { class: "empty" }, entries.length < 14 ? "Patterns show up after about two weeks of logging." : "No clear patterns in this selection yet. That is useful to know too.")
        : h("ul", { class: "insights" }, ...found.slice(0, 12).map((i) => h("li", { class: "insight " + i.tone },
            h("span", { class: "insight-icon", "aria-hidden": "true" }, i.tone === "up" ? "▲" : i.tone === "down" ? "▼" : "●"),
            h("div", {}, h("strong", {}, i.title), h("p", {}, i.detail), h("span", { class: "insight-group" }, i.group))))),
      h("p", { class: "fine" }, "These are patterns in your own data, not proof of cause and effect. They get more reliable the more days you log."),
    ));

    // What moves with mood.
    const corr: Bar[] = [];
    for (const f of NUMERIC_FACTORS) {
      const pts = entries.filter((e) => typeof e[f.key] === "number");
      if (pts.length < 10) continue;
      const r = pearson(pts.map((e) => e[f.key] as number), pts.map((e) => e.mood));
      if (r !== undefined) corr.push({ label: f.label, value: r, note: `${pts.length} days. Positive means higher ${f.label.toLowerCase()} goes with better mood.` });
    }
    corr.sort((a, b) => b.value - a.value);
    const cc = h("div", { class: "chart" });
    body.append(h("section", { class: "card" },
      h("h2", {}, "What moves with your mood"),
      h("p", { class: "muted" }, "Correlation with daily mood, from -1 to +1. Bars to the right go with better days, bars to the left with worse ones."),
      cc));
    barChart(cc, corr, { min: -1, max: 1, diverging: true, format: (v) => (v >= 0 ? "+" : "") + v.toFixed(2), ariaLabel: "Correlation of each factor with mood" });

    // Activities and tags.
    const tagBars = tagEffects(entries);
    if (tagBars.length) {
      const tc = h("div", { class: "chart" });
      body.append(h("section", { class: "card" },
        h("h2", {}, "Activities and tags"),
        h("p", { class: "muted" }, "How much higher or lower your mood is on days with each tag, compared with days without it. Only tags used on 3 or more days."),
        tc));
      const lim = Math.max(2, ...tagBars.map((b) => Math.abs(b.value)));
      barChart(tc, tagBars, { min: -lim, max: lim, diverging: true, format: (v) => (v >= 0 ? "+" : "") + v.toFixed(1), ariaLabel: "Mood difference by tag" });
    }

    // Life stages.
    if (!st && stages.length > 1) {
      const sb: Bar[] = stages.map((s): Bar | undefined => {
        const ms = entries.filter((e) => inStage(e.date, s)).map((e) => e.mood);
        return ms.length ? { label: s.label, value: mean(ms), note: `${ms.length} days logged` } : undefined;
      }).filter((b): b is Bar => !!b);
      const sc = h("div", { class: "chart" });
      body.append(h("section", { class: "card" }, h("h2", {}, "Average mood by life stage"), sc));
      barChart(sc, sb, { min: 1, max: 10, ariaLabel: "Average mood by life stage" });
    }

    // Weekdays.
    const wd: Bar[] = WEEKDAYS.map((label, i) => {
      const ms = entries.filter((e) => (new Date(e.date + "T12:00:00").getDay() + 6) % 7 === i).map((e) => e.mood);
      return { label, value: ms.length ? mean(ms) : 0, note: `${ms.length} days` };
    });
    const wc = h("div", { class: "chart" });
    body.append(h("section", { class: "card" }, h("h2", {}, "Average mood by day of the week"), wc));
    barChart(wc, wd, { min: 1, max: 10, ariaLabel: "Average mood by weekday" });

    // The numbers behind the charts.
    body.append(h("details", { class: "card" },
      h("summary", {}, h("h2", {}, "See the numbers")),
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ...["Date", "Mood", "Vs usual", "Energy", "Stress", "Sleep h", "Sleep q", "Work", "Girlfriend", "Friends"].map((c) => h("th", {}, c)))),
        h("tbody", {}, ...[...entries].reverse().slice(0, 120).map((e) => h("tr", {},
          h("td", {}, e.date), ...([e.mood, e.moodVsUsual, e.energy, e.stress, e.sleepHours, e.sleepQuality, e.workload, e.partner, e.friends].map((v) => h("td", {}, v === undefined ? "" : String(v)))))))),
    ));
  };

  range.addEventListener("change", draw);
  stageSel.addEventListener("change", draw);
  showStages.addEventListener("change", draw);
  draw();
  let t: number | undefined;
  const onResize = () => { clearTimeout(t); t = window.setTimeout(() => page.isConnected ? draw() : window.removeEventListener("resize", onResize), 150); };
  window.addEventListener("resize", onResize);
}

function tile(label: string, value: string, sub: string) {
  return h("div", { class: "tile" }, h("div", { class: "tile-label" }, label), h("div", { class: "tile-value" }, value), h("div", { class: "tile-sub" }, sub));
}

function streak(entries: DayEntry[]): number {
  const dates = new Set(entries.map((e) => e.date));
  let d = dates.has(todayISO()) ? todayISO() : addDays(todayISO(), -1);
  let n = 0;
  while (dates.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

function tagEffects(entries: DayEntry[]): Bar[] {
  const tags = new Set<string>();
  for (const e of entries) for (const t of [...e.activities, ...e.tags]) tags.add(t);
  const out: Bar[] = [];
  for (const t of tags) {
    const has = (e: DayEntry) => e.activities.includes(t) || e.tags.includes(t);
    const w = entries.filter(has).map((e) => e.mood);
    const wo = entries.filter((e) => !has(e)).map((e) => e.mood);
    if (w.length < 3 || wo.length < 3) continue;
    out.push({ label: t, value: mean(w) - mean(wo), note: `${w.length} days with, average ${mean(w).toFixed(1)}; ${wo.length} without, average ${mean(wo).toFixed(1)}` });
  }
  return out.sort((a, b) => b.value - a.value).slice(0, 14);
}
