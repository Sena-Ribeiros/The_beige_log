import type { App } from "../main";
import { MOOD_DAY } from "../anchors";
import { calendarHeatmap, moodColor } from "../charts";
import { isRated, todayISO } from "../model";
import { mean } from "../stats";
import { h } from "../ui";

export function calendarView(page: HTMLElement, app: App, yearArg?: string) {
  const years = [...new Set([...app.log.entries.map((e) => +e.date.slice(0, 4)), +todayISO().slice(0, 4)])].sort();
  const year = yearArg ? +yearArg : years[years.length - 1];
  const chart = h("div", { class: "chart calendar" });
  const rated = app.log.entries.filter((e) => isRated(e) && e.date.startsWith(String(year))).map((e) => e.mood!);

  page.append(
    h("div", { class: "day-head" },
      h("button", { class: "icon", "aria-label": "Previous year", disabled: year <= years[0], onclick: () => app.go("calendar", String(year - 1)) }, "‹"),
      h("h1", {}, String(year)),
      h("button", { class: "icon", "aria-label": "Next year", disabled: year >= years[years.length - 1], onclick: () => app.go("calendar", String(year + 1)) }, "›"),
      h("span", { class: "muted", style: "margin-left:auto" }, rated.length ? `${rated.length} days logged, average ${mean(rated).toFixed(1)}` : "No days logged this year"),
    ),
    h("section", { class: "card" },
      chart,
      h("div", { class: "cal-legend" },
        ...MOOD_DAY.map((a) => h("span", { class: "cal-key", title: a.text }, h("i", { style: `background:${moodColor(a.value)}` }), a.label))),
      h("div", { class: "cal-legend muted" },
        h("span", { class: "cal-key" }, h("i", { class: "cal-empty-key" }), "Not logged"),
        h("span", { class: "cal-key" }, h("i", { class: "cal-event-key" }), "Life event"),
        h("span", {}, "Click a day to open it.")),
    ),
  );
  const draw = () => calendarHeatmap(chart, year, app.log.entries, app.log.events, (v) => MOOD_DAY.find((a) => a.value === Math.round(v))?.label ?? String(v), (d) => app.go("today", d));
  draw();
  let t: number | undefined;
  const onResize = () => { clearTimeout(t); t = window.setTimeout(() => (page.isConnected ? draw() : window.removeEventListener("resize", onResize)), 150); };
  window.addEventListener("resize", onResize);
}
