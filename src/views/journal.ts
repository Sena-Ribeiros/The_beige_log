import type { App } from "../main";
import { DayEntry, Habit, isLate } from "../model";
import { MOOD_DAY, anchorLabel } from "../anchors";
import { thoughtById } from "../thoughts";
import { moodColor } from "../charts";
import { lateNote, showThought } from "./today";
import { h, prettyDate } from "../ui";

export function journalView(page: HTMLElement, app: App) {
  const search = h("input", { type: "search", placeholder: "Search your journal" });
  const list = h("div", { class: "entries" });
  const habitById = new Map((app.log.settings?.habits ?? []).map((x) => [x.id, x]));

  const matches = (e: DayEntry, q: string) =>
    !q || [e.journal, e.highPoint, e.lowPoint, e.timeUse, ...e.activities, ...e.tags].some((t) => t?.toLowerCase().includes(q));

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = [...app.log.entries]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((e) => matches(e, q));
    list.replaceChildren(
      rows.length === 0 ? h("p", { class: "empty" }, app.log.entries.length ? "Nothing matches." : "No days logged yet.") : "",
      ...rows.map((e) => h("div", { class: "entry-row" }, h("button", { class: "entry", onclick: () => app.go("today", e.date) },
        h("div", { class: "entry-mood", style: e.mood !== undefined ? `background:${moodColor(e.mood)};color:${e.mood <= 2 || e.mood >= 9 ? "#fff" : "inherit"}` : "", "aria-hidden": "true" }, e.mood !== undefined ? String(e.mood) : "·"),
        h("div", { class: "entry-body" },
          h("div", { class: "entry-date" }, prettyDate(e.date, true),
            e.mood !== undefined ? h("span", { class: "entry-word" }, anchorLabel(MOOD_DAY, e.mood)) : h("span", { class: "entry-word" }, e.morningMood !== undefined ? "Morning only" : "Time use only"),
            e.morningMood !== undefined ? h("span", { class: "muted small" }, " · woke up " + anchorLabel(MOOD_DAY, e.morningMood).toLowerCase()) : null,
            isLate(e) ? h("span", { class: "badge-late" }, lateNote(e.date, e.eveningAt, "Evening") ?? "") : null),
          (e.highPoint || e.lowPoint) ? h("div", { class: "entry-hl" },
            e.highPoint ? h("span", {}, "▲ " + e.highPoint) : null,
            e.lowPoint ? h("span", {}, "▼ " + e.lowPoint) : null) : null,
          e.journal ? h("p", { class: "entry-text" }, e.journal.length > 260 ? e.journal.slice(0, 260) + "…" : e.journal) : null,
          (e.activities.length > 0 || e.tags.length > 0 || (e.habits?.length ?? 0) > 0) ? h("div", { class: "entry-tags" },
            ...(e.habits ?? []).map((id) => habitById.get(id)).filter((x): x is Habit => !!x).map((hb) => h("span", { class: `tag small habit-tag ${hb.kind}` }, "✓ " + hb.name)),
            ...[...e.activities, ...e.tags].map((t) => h("span", { class: "tag small" }, t))) : null,
        ),
      ),
      thoughtById(e.thoughtId) ? h("button", { class: "bulb", title: "Thought for the day", "aria-label": "Show the thought for the day", onclick: () => showThought(e.thoughtId) }, "💡") : null,
      )),
    );
  };
  search.addEventListener("input", draw);

  page.append(
    h("h1", {}, "Journal"),
    h("div", { class: "filters" }, search, h("span", { class: "muted" }, `${app.log.entries.length} days logged`)),
    list,
  );
  draw();
}

