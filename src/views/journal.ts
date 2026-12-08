import type { App } from "../main";
import { DayEntry, isLate } from "../model";
import { MOOD_DAY, anchorLabel } from "../anchors";
import { thoughtById } from "../thoughts";
import { moodColor } from "../charts";
import { lateNote } from "./today";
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
          (e.activities.length > 0 || e.tags.length > 0) ? h("div", { class: "entry-tags" }, ...[...e.activities, ...e.tags].map((t) => h("span", { class: "tag small" }, t))) : null,
          thoughtById(e.thoughtId) ? h("p", { class: "entry-thought" }, "Thought: " + thoughtById(e.thoughtId)!.text.split(". ")[0] + "…") : null,
        ),
      )),
    );
  };
  search.addEventListener("input", draw);
  stageSel.addEventListener("change", draw);

  page.append(
    h("h1", {}, "Journal"),
    h("div", { class: "filters" }, search, stageSel, h("span", { class: "muted" }, `${app.log.entries.length} days logged`)),
    reviewsCard(app),
    list,
  );
  draw();
}

/** The time use reviews from the audit skill, newest first, kept in the log. */
function reviewsCard(app: App) {
  const reviews = [...(app.log.reviews ?? [])].sort((a, b) => b.end.localeCompare(a.end) || b.start.localeCompare(a.start));
  if (!reviews.length) return "";
  return h("details", { class: "card reviews" },
    h("summary", {}, h("strong", {}, "Time use reviews"), h("span", { class: "muted" }, ` ${reviews.length} from the time_audit skill`)),
    ...reviews.map((r) => h("details", { class: "analysis review" },
      h("summary", {}, `${r.title}: ${prettyDate(r.start)} to ${prettyDate(r.end)}`),
      h("div", { class: "analysis-text" }, r.text))));
}
