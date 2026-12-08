import type { App } from "../main";
import { ENERGY, MOOD_DAY, anchorLabel } from "../anchors";
import { DayEntry, RatedEntry, isLate, isRated, sleepHoursOf, todayISO } from "../model";
import { Bar, barChart, moodTimeline, quadrantChart } from "../charts";
import { EARLY_WARNING_TEXT, MIN_CORR_DAYS, MIN_TAG_DAYS, allFactors, earlyWarningState, factorPairs, insightsFor, thoughtEffectTable } from "../insights";
import { Dynamics, addDays, dynamicsOf, inStage, mean, pearson, periodsOf, sortedEntries, stagesOf, stratifiedDiff } from "../stats";
import { h, prettyDate } from "../ui";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const moodWord = (v: number) => anchorLabel(MOOD_DAY, v);

export function insightsView(page: HTMLElement, app: App) {
  const allSorted = sortedEntries(app.log);
  const stages = stagesOf(app.log);

  if (allSorted.filter(isRated).length < 3) {
    page.append(h("h1", {}, "Insights"), h("p", { class: "empty" }, "Log a few evenings first. Charts appear after 3 days, and the app starts pointing out patterns after about 30."));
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
  const skipLate = h("input", { type: "checkbox", id: "skip-late" });
  const lateCount = allSorted.filter(isLate).length;

  const body = h("div");
  page.append(
    h("h1", {}, "Insights"),
    h("div", { class: "filters" }, range, stageSel,
      h("label", { class: "check", for: "show-stages" }, showStages, " Show life stages"),
      lateCount ? h("label", { class: "check", for: "skip-late" }, skipLate, ` Leave out ${lateCount} entries written 2+ days later`) : null),
    body,
  );

  const draw = () => {
    let all: DayEntry[] = allSorted;
    if (range.value !== "all") {
      const from = addDays(todayISO(), -Number(range.value));
      all = all.filter((e) => e.date >= from);
    }
    const st = stageSel.value === "" ? undefined : stages[Number(stageSel.value)];
    if (st) all = all.filter((e) => inStage(e.date, st));
    if (skipLate.checked) all = all.filter((e) => !isLate(e));
    const entries = all.filter(isRated);
    const filtered = all.length !== allSorted.length;
    body.replaceChildren();
    if (entries.length < 3) {
      body.append(h("p", { class: "empty" }, "Not enough days in this selection."));
      return;
    }

    // Gentle flag first, when it applies.
    const warn = earlyWarningState(entries);
    if (warn.on) body.append(h("div", { class: "notice care" }, h("strong", {}, "Your mood has been both stickier and more changeable lately. "), EARLY_WARNING_TEXT));

    // Summary tiles.
    const moods = entries.map((e) => e.mood);
    const span = Math.round((Date.parse(entries[entries.length - 1].date) - Date.parse(entries[0].date)) / 86_400_000) + 1;
    body.append(h("div", { class: "tiles" },
      tile("Typical day", moodWord(Math.round(mean(moods))), `average ${mean(moods).toFixed(1)} of 10`),
      tile("Days logged", String(entries.length), `${Math.round((entries.length / span) * 100)}% of days since ${prettyDate(entries[0].date)}`),
      tile("Good days", `${Math.round((moods.filter((m) => m >= 7).length / moods.length) * 100)}%`, "good or better"),
      tile("Hard days", `${Math.round((moods.filter((m) => m <= 4).length / moods.length) * 100)}%`, "low or worse"),
      tile("Current streak", String(streak(allSorted)), "days in a row"),
    ));

    // Mood over time.
    const tl = h("div", { class: "chart" });
    body.append(h("section", { class: "card" }, h("h2", {}, "Mood over time"), tl));
    moodTimeline(tl, entries, st ? [] : stages, periodsOf(app.log), { showStages: showStages.checked && !st, label: moodWord });

    // What the app noticed.
    const found = insightsFor(app.log, entries, all, !filtered);
    body.append(h("section", { class: "card" },
      h("h2", {}, "What the app noticed"),
      found.length === 0
        ? h("p", { class: "empty" }, entries.length < MIN_CORR_DAYS ? `Patterns need about ${MIN_CORR_DAYS} logged days. You have ${entries.length} in this selection.` : "No clear patterns in this selection yet. That is useful to know too.")
        : h("ul", { class: "insights" }, ...found.slice(0, 14).map((i) => h("li", { class: "insight " + i.tone },
            h("span", { class: "insight-icon", "aria-hidden": "true" }, i.tone === "up" ? "▲" : i.tone === "down" ? "▼" : i.tone === "care" ? "♡" : "●"),
            h("div", {}, h("strong", {}, i.title), h("p", {}, i.detail),
              h("span", { class: "insight-meta" }, h("span", { class: "insight-group" }, i.group), h("span", { class: "days-chip" }, `based on ${i.days} days`)))))),
      h("p", { class: "fine" }, `Patterns need at least ${MIN_CORR_DAYS} days for correlations and ${MIN_TAG_DAYS} days with and without a tag. They are associations in your own data, not proof of cause, except for sleep, where trials show cause and effect.`),
    ));

    // What moves with mood, same day or next day.
    const lagSel = h("div", { class: "seg" });
    const corrBox = h("div", { class: "chart" });
    const waiting = h("p", { class: "fine" });
    let lag = 0;
    const drawCorr = () => {
      const bars: Bar[] = [];
      const short: string[] = [];
      for (const f of allFactors(all)) {
        if (lag === 1 && ["sleepHours", "sleepQuality", "morningMood"].includes(f.key)) continue;
        const { x, y } = factorPairs(entries, all, f, lag);
        if (x.length === 0) continue;
        if (x.length < MIN_CORR_DAYS) { short.push(`${f.label} (${x.length} of ${MIN_CORR_DAYS})`); continue; }
        const r = pearson(x, y);
        if (r !== undefined) bars.push({ label: f.label, value: r, note: `${x.length} days. ${lag ? "Factor one day, mood the next." : "Same day."}` });
      }
      bars.sort((a, b) => b.value - a.value);
      barChart(corrBox, bars, { min: -1, max: 1, diverging: true, format: (v) => (v >= 0 ? "+" : "") + v.toFixed(2), ariaLabel: "Correlation of each factor with mood" });
      waiting.textContent = short.length ? `Waiting for more days: ${short.join(", ")}.` : "";
      lagSel.querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", i === lag));
    };
    lagSel.append(
      h("button", { type: "button", onclick: () => { lag = 0; drawCorr(); } }, "Same day"),
      h("button", { type: "button", onclick: () => { lag = 1; drawCorr(); } }, "Next day"),
    );
    body.append(h("section", { class: "card" },
      h("div", { class: "card-head" }, h("h2", {}, "What moves with your mood"), lagSel),
      h("p", { class: "muted" }, "Correlation with mood, from -1 to +1. Bars to the right go with better days, bars to the left with worse ones. \"Next day\" compares each factor with mood on the following day."),
      corrBox, waiting));
    drawCorr();

    // Morning to evening.
    const both = entries.filter((e) => typeof e.morningMood === "number");
    if (both.length >= 5) {
      const ch = both.map((e) => e.mood - e.morningMood!);
      const pct = (n: number) => `${Math.round((n / both.length) * 100)}%`;
      body.append(h("section", { class: "card" },
        h("h2", {}, "From morning to evening"),
        h("div", { class: "tiles inner" },
          tile("Got better", pct(ch.filter((c) => c >= 1).length), "evening above morning"),
          tile("Stayed the same", pct(ch.filter((c) => c === 0).length), "same word both times"),
          tile("Got worse", pct(ch.filter((c) => c <= -1).length), "evening below morning"),
          tile("Average change", (mean(ch) >= 0 ? "+" : "") + mean(ch).toFixed(1), `steps, over ${both.length} days`),
        ),
      ));
    }

    // Mood and energy.
    const qc = h("div", { class: "chart" });
    body.append(h("section", { class: "card" },
      h("h2", {}, "Mood and energy"),
      h("p", { class: "muted" }, "Pleasant or unpleasant on one axis, energised or tired on the other (Russell 1980). Low mood with high energy feels tense; low mood with low energy feels depleted."),
      qc));
    quadrantChart(qc, entries, (v) => anchorLabel(ENERGY, v), moodWord);

    // Mood dynamics.
    body.append(dynamicsCard(entries, stages, !!st));

    // Activities and tags.
    const tc = h("div", { class: "chart" });
    body.append(h("section", { class: "card" },
      h("h2", {}, "Activities and tags"),
      h("p", { class: "muted" }, `How much better or worse days with each tag are, compared within weekdays and within weekends so that weekend-only things are not over-credited. Only tags with at least ${MIN_TAG_DAYS} days.`),
      tc));
    barChart(tc, tagEffects(entries), { min: -3, max: 3, diverging: true, format: (v) => (v >= 0 ? "+" : "") + v.toFixed(1), ariaLabel: "Mood difference by tag" });

    // Life stages.
    if (!st && stages.length > 1) {
      const sb = stages.map((s): Bar | undefined => {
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

    // Thoughts of the day.
    const te = thoughtEffectTable(all).filter((r) => r.daysWith > 0);
    if (te.length) {
      body.append(h("section", { class: "card" },
        h("h2", {}, "Thoughts of the day"),
        h("p", { class: "muted" }, `Days with a thought on each topic, compared with days with a thought on another topic. Numbers appear once a topic has ${MIN_TAG_DAYS} days.`),
        h("table", { class: "table" },
          h("thead", {}, h("tr", {}, ...["Topic", "Days", "Looks at", "With this topic", "With others", "Mood with / without"].map((c) => h("th", {}, c)))),
          h("tbody", {}, ...te.map((r) => {
            const enough = r.daysWith >= MIN_TAG_DAYS && r.daysWithout >= MIN_TAG_DAYS;
            const f = (v?: number) => (v === undefined || !enough ? "…" : v.toFixed(1));
            return h("tr", {}, h("td", {}, r.topic), h("td", {}, String(r.daysWith)), h("td", {}, r.outcome ?? "Mood only"),
              h("td", {}, r.outcome ? f(r.withMean) : ""), h("td", {}, r.outcome ? f(r.withoutMean) : ""), h("td", {}, `${f(r.moodWith)} / ${f(r.moodWithout)}`));
          })),
        ),
      ));
    }

    // The numbers behind the charts.
    body.append(h("details", { class: "card" },
      h("summary", {}, h("h2", {}, "See the numbers")),
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ...["Date", "Morning", "Mood", "Energy", "Stress", "Present", "Rushed", "Sleep h", "Work", "Written"].map((c) => h("th", {}, c)))),
        h("tbody", {}, ...[...entries].reverse().slice(0, 120).map((e) => h("tr", {},
          h("td", {}, e.date),
          ...[e.morningMood, e.mood, e.energy, e.stress, e.present, e.rushed, sleepHoursOf(e), e.workload].map((v) => h("td", {}, v === undefined ? "" : String(v))),
          h("td", {}, isLate(e) ? "later" : ""))))),
    ));
  };

  range.addEventListener("change", draw);
  stageSel.addEventListener("change", draw);
  showStages.addEventListener("change", draw);
  skipLate.addEventListener("change", draw);
  draw();
  let t: number | undefined;
  const onResize = () => { clearTimeout(t); t = window.setTimeout(() => (page.isConnected ? draw() : window.removeEventListener("resize", onResize)), 150); };
  window.addEventListener("resize", onResize);
}

function dynamicsCard(entries: RatedEntry[], stages: ReturnType<typeof stagesOf>, singleStage: boolean): HTMLElement {
  const seg = h("div", { class: "seg" });
  const tableBox = h("div");
  let mode: "month" | "stage" = "month";
  const draw = () => {
    const groups: { label: string; d?: Dynamics }[] = [];
    if (mode === "month") {
      const months = [...new Set(entries.map((e) => e.date.slice(0, 7)))].sort().reverse();
      for (const m of months) {
        groups.push({ label: new Date(m + "-15T12:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" }), d: dynamicsOf(entries.filter((e) => e.date.startsWith(m))) });
      }
    } else {
      for (const s of stages) groups.push({ label: s.label, d: dynamicsOf(entries.filter((e) => inStage(e.date, s))) });
    }
    const n = (v: number | undefined, digits = 1) => (v === undefined ? "…" : v.toFixed(digits));
    tableBox.replaceChildren(h("table", { class: "table" },
      h("thead", {}, h("tr", {}, ...["", "Days", "Average", "Variability", "Average jump", "Inertia"].map((c) => h("th", {}, c)))),
      h("tbody", {}, ...groups.map((g) => h("tr", {},
        h("td", {}, g.label),
        h("td", {}, String(g.d?.n ?? 0)),
        h("td", {}, g.d ? `${g.d.mean.toFixed(1)}, ${moodWord(Math.round(g.d.mean)).toLowerCase()}` : "…"),
        h("td", {}, g.d && g.d.n >= 10 ? n(g.d.sd) : "…"),
        h("td", {}, n(g.d?.jump)),
        h("td", {}, n(g.d?.inertia, 2)),
      ))),
    ));
    seg.querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", (i === 0) === (mode === "month")));
  };
  seg.append(
    h("button", { type: "button", onclick: () => { mode = "month"; draw(); } }, "By month"),
    h("button", { type: "button", onclick: () => { mode = "stage"; draw(); }, disabled: singleStage || stages.length < 2 }, "By life stage"),
  );
  draw();
  return h("section", { class: "card" },
    h("div", { class: "card-head" }, h("h2", {}, "Mood dynamics"), seg),
    h("p", { class: "muted" },
      "Variability is how spread out your days are. Average jump is how much mood changes from one day to the next. Inertia, from -1 to 1, is how much a day's mood carries over into the next: higher means stickier. Across 79 studies, lower wellbeing went with more of all three (Houben et al. 2015). Inertia needs 10 pairs of consecutive days, so it shows … until then."),
    tableBox,
    h("p", { class: "fine" }, "These numbers describe your own ups and downs. They are not a diagnosis."),
  );
}

function tile(label: string, value: string, sub: string) {
  return h("div", { class: "tile" }, h("div", { class: "tile-label" }, label), h("div", { class: "tile-value" }, value), h("div", { class: "tile-sub" }, sub));
}

function streak(entries: DayEntry[]): number {
  const dates = new Set(entries.filter((e) => e.morningAt || e.eveningAt).map((e) => e.date));
  let d = dates.has(todayISO()) ? todayISO() : addDays(todayISO(), -1);
  let n = 0;
  while (dates.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

function tagEffects(entries: RatedEntry[]): Bar[] {
  const tags = new Set<string>();
  for (const e of entries) for (const t of [...e.activities, ...e.tags]) tags.add(t);
  const out: Bar[] = [];
  for (const t of tags) {
    const has = (e: DayEntry) => e.activities.includes(t) || e.tags.includes(t);
    const w = entries.filter(has), wo = entries.filter((e) => !has(e));
    if (w.length < MIN_TAG_DAYS || wo.length < MIN_TAG_DAYS) continue;
    const d = stratifiedDiff(w, wo);
    if (!d) continue;
    out.push({ label: `${t} (${w.length} days)`, value: d.diff, note: `Without adjusting for weekends: ${(d.raw >= 0 ? "+" : "") + d.raw.toFixed(1)}. ${w.length} days with, ${wo.length} without.` });
  }
  return out.sort((a, b) => b.value - a.value).slice(0, 14);
}
