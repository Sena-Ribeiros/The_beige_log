// Editing the list of habits (in Settings) and the habits section of Insights.

import type { App } from "../main";
import { DayEntry, Habit, RatedEntry, newId, todayISO } from "../model";
import { MIN_TAG_DAYS } from "../insights";
import { addDays, mean, stratifiedDiff } from "../stats";
import { confirmBox, h, toast } from "../ui";

const KINDS: { value: Habit["kind"]; label: string }[] = [
  { value: "good", label: "Positive connotation" },
  { value: "neutral", label: "Neutral connotation" },
  { value: "bad", label: "Negative connotation" },
];
const kindSelect = (label: string, value?: Habit["kind"]) =>
  h("select", { "aria-label": label }, ...KINDS.map((k) => h("option", { value: k.value, selected: k.value === value }, k.label)));

export function habitsEditor(app: App): HTMLElement {
  const box = h("div", { class: "habit-list" });
  const save = async (msg = "Saved") => { await app.persist(); toast(msg); draw(); };
  const list = () => (app.log.settings ??= {}).habits ??= [];
  const draw = () => {
    const hs = list().filter((x) => !x.deleted);
    box.replaceChildren(
      ...hs.map((hb) => {
        const kind = kindSelect(`Connotation of ${hb.name}`, hb.kind);
        kind.addEventListener("change", () => { hb.kind = kind.value as Habit["kind"]; void save(); });
        return h("div", { class: `habit-item ${hb.kind}` + (hb.archived ? " archived" : "") },
          h("div", { class: "habit-item-head" },
            h("span", { class: "habit-name" }, hb.name),
            hb.archived ? h("span", { class: "muted small" }, "not asked") : ""),
          h("div", { class: "habit-item-actions" },
            kind,
            h("button", { class: "small", onclick: () => { hb.archived = !hb.archived; void save(hb.archived ? "No longer asked" : "Asked again"); } }, hb.archived ? "Restart asking" : "Stop asking"),
            h("button", { class: "small danger", onclick: async () => {
              if (!(await confirmBox(`Delete "${hb.name}"? It won't be asked any more and leaves this list. Days you already logged keep it.`, "Delete"))) return;
              hb.deleted = true; hb.archived = true;
              await save("Habit deleted");
            } }, "Delete")),
        );
      }),
      hs.length ? "" : h("p", { class: "muted small" }, "No habits yet."),
    );
  };
  const name = h("input", { type: "text", placeholder: "e.g. Stretching in the morning", "aria-label": "New habit" });
  const kind = kindSelect("Connotation of the new habit", "good");
  const add = async () => {
    const n = name.value.trim();
    if (!n) return;
    if (list().some((x) => x.name.toLowerCase() === n.toLowerCase() && !x.deleted)) return toast("You already track that habit.", "error");
    list().push({ id: newId(), name: n, kind: kind.value as Habit["kind"] });
    name.value = "";
    await save();
  };
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") void add(); });
  draw();
  return h("div", {}, box,
    h("div", { class: "habit-add" }, name, kind, h("button", { class: "primary", onclick: add }, "Add")),
    h("p", { class: "fine" }, "Whether a habit is good or bad often depends on how often you do it, so pick the connotation that fits it for you. \"Stop asking\" greys a habit out and hides it from the Today page; \"Restart asking\" brings it back. \"Delete\" removes it from this list, but days you already logged keep it. Habits are private: they only appear in an exported report if you tick the private details box."));
}

/** Days when the habit was asked, and whether it was done. */
function asked(all: DayEntry[], id: string) {
  return all.filter((e) => e.habits !== undefined).map((e) => ({ e, done: e.habits!.includes(id) }));
}

export function habitsInsights(app: App, all: DayEntry[], entries: RatedEntry[]): HTMLElement | "" {
  const hs = app.log.settings?.habits ?? [];
  const rows = hs.map((hb) => {
    const a = asked(all, hb.id);
    if (!a.length) return "";
    const done = a.filter((x) => x.done).length;
    // Last 8 weeks as a strip of squares.
    const byDate = new Map(a.map((x) => [x.e.date, x.done]));
    const strip = h("div", { class: "habit-strip", "aria-hidden": "true" },
      ...Array.from({ length: 56 }, (_, i) => {
        const d = addDays(todayISO(), i - 55);
        const v = byDate.get(d);
        return h("span", { class: v === undefined ? "none" : v ? "yes " + hb.kind : "no", title: `${d}: ${v === undefined ? "not logged" : v ? "done" : "not done"}` });
      }));
    // Streak: good habits count days in a row done; bad habits count days since last done.
    const sorted = [...a].sort((x, y) => y.e.date.localeCompare(x.e.date));
    let streak = 0;
    for (const x of sorted) { if (x.done === (hb.kind !== "bad")) streak++; else break; }
    const streakText = hb.kind !== "bad" ? `${streak} day${streak === 1 ? "" : "s"} in a row` : `${streak} logged day${streak === 1 ? "" : "s"} without it`;
    // Mood with and without, same day and next day.
    const w = entries.filter((e) => e.habits?.includes(hb.id)), wo = entries.filter((e) => e.habits !== undefined && !e.habits.includes(hb.id));
    let effect = `Mood effect appears once there are ${MIN_TAG_DAYS} logged days with and ${MIN_TAG_DAYS} without.`;
    if (w.length >= MIN_TAG_DAYS && wo.length >= MIN_TAG_DAYS) {
      const d = stratifiedDiff(w, wo);
      const next = (list: RatedEntry[]) => list.map((e) => entries.find((x) => x.date === addDays(e.date, 1))?.mood).filter((m): m is number => m !== undefined);
      const nw = next(w), nwo = next(wo);
      if (d) effect = `Evening mood ${d.diff >= 0 ? "+" : ""}${d.diff.toFixed(1)} on days with it` +
        (nw.length >= MIN_TAG_DAYS && nwo.length >= MIN_TAG_DAYS ? `, next day ${mean(nw) - mean(nwo) >= 0 ? "+" : ""}${(mean(nw) - mean(nwo)).toFixed(1)}` : "") + ` (${w.length} days with, ${wo.length} without).`;
    }
    return h("div", { class: "habit-insight" },
      h("div", { class: "habit-head" }, h("strong", {}, hb.name), h("span", { class: "muted small" }, `${hb.kind === "good" ? "positive" : hb.kind === "bad" ? "negative" : "neutral"} connotation${hb.deleted ? ", deleted" : hb.archived ? ", not asked any more" : ""}`)),
      h("p", { class: "small" }, `${done} of ${a.length} logged days (${Math.round((done / a.length) * 100)}%). ${streakText}. ${effect}`),
      strip);
  }).filter((x) => x !== "");
  if (!rows.length) return "";
  return h("section", { class: "card" },
    h("h2", {}, "Habits"),
    h("p", { class: "muted" }, "The squares are the last 8 weeks, newest on the right. Mood differences compare weekdays with weekdays and weekends with weekends."),
    ...rows);
}
