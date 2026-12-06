import type { App } from "../main";
import { DayEntry } from "../model";
import { inStage, stagesOf } from "../stats";
import { h, prettyDate } from "../ui";

export function journalView(page: HTMLElement, app: App) {
  const stages = stagesOf(app.log);
  const search = h("input", { type: "search", placeholder: "Search your journal" });
  const stageSel = h("select", {},
    h("option", { value: "" }, "All life stages"),
    ...stages.map((s, i) => h("option", { value: i }, s.label)));
  const list = h("div", { class: "entries" });

  const matches = (e: DayEntry, q: string) =>
    !q || [e.journal, e.highPoint, e.lowPoint, e.timeUse, ...e.activities, ...e.tags].some((t) => t?.toLowerCase().includes(q));

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const st = stageSel.value === "" ? undefined : stages[Number(stageSel.value)];
    const rows = [...app.log.entries]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((e) => matches(e, q) && (!st || inStage(e.date, st)));
    list.replaceChildren(
      rows.length === 0 ? h("p", { class: "empty" }, app.log.entries.length ? "Nothing matches." : "No days logged yet.") : "",
      ...rows.map((e) => h("button", { class: "entry", onclick: () => app.go("today", e.date) },
        h("div", { class: "entry-mood", "data-m": e.mood, "aria-label": `Mood ${e.mood} out of 10` }, String(e.mood)),
        h("div", { class: "entry-body" },
          h("div", { class: "entry-date" }, prettyDate(e.date, true)),
          (e.highPoint || e.lowPoint) && h("div", { class: "entry-hl" },
            e.highPoint && h("span", {}, "▲ " + e.highPoint),
            e.lowPoint && h("span", {}, "▼ " + e.lowPoint)),
          e.journal && h("p", { class: "entry-text" }, e.journal.length > 260 ? e.journal.slice(0, 260) + "…" : e.journal),
          (e.activities.length > 0 || e.tags.length > 0) && h("div", { class: "entry-tags" }, ...[...e.activities, ...e.tags].map((t) => h("span", { class: "tag small" }, t))),
        ),
      )),
    );
  };
  search.addEventListener("input", draw);
  stageSel.addEventListener("change", draw);

  page.append(
    h("h1", {}, "Journal"),
    h("div", { class: "filters" }, search, stageSel, h("span", { class: "muted" }, `${app.log.entries.length} days logged`)),
    list,
  );
  draw();
}
