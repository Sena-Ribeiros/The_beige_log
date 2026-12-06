import type { App } from "../main";
import { DayEntry, todayISO } from "../model";
import { addDays, dateToNum } from "../stats";
import { h, prettyDate, scale, tagInput, toast } from "../ui";

function knownTags(app: App, field: "activities" | "tags"): string[] {
  const counts = new Map<string, number>();
  for (const e of app.log.entries) for (const t of e[field]) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

export function todayView(page: HTMLElement, app: App, dateArg?: string) {
  const date = dateArg ?? todayISO();
  const existing = app.log.entries.find((e) => e.date === date);
  const draft: DayEntry = existing
    ? structuredClone(existing)
    : { date, mood: 0, activities: [], tags: [], updatedAt: "" };
  let dirty = false;
  const touch = () => { dirty = true; saveBtn.disabled = !draft.mood; status.textContent = draft.mood ? "Unsaved changes" : "Pick a mood to save"; };

  const num = (key: keyof DayEntry, min: number, max: number, low?: string, high?: string, format?: (v: number) => string) =>
    scale({
      name: String(key), min, max, value: draft[key] as number | undefined, lowLabel: low, highLabel: high, format,
      onChange: (v) => { (draft as any)[key] = v; touch(); },
    });

  const field = (label: string, hint: string | null, control: Node) =>
    h("div", { class: "field" }, h("label", {}, label, hint && h("span", { class: "hint" }, hint)), control);

  const text = (key: "highPoint" | "lowPoint" | "timeUse", placeholder: string) => {
    const i = h("input", { type: "text", value: draft[key] ?? "", placeholder });
    i.addEventListener("input", () => { draft[key] = i.value.trim() || undefined; touch(); });
    return i;
  };

  const sleep = h("input", { type: "number", min: 0, max: 16, step: 0.25, value: draft.sleepHours ?? "", placeholder: "7.5", class: "short" });
  sleep.addEventListener("input", () => { draft.sleepHours = sleep.value === "" ? undefined : Number(sleep.value); touch(); });

  const friendsYes = h("div", { class: "toggle" },
    ...([["Yes", true], ["No", false]] as const).map(([l, v]) => {
      const b = h("button", { type: "button", class: draft.sawFriends === v ? "on" : "", onclick: () => {
        draft.sawFriends = draft.sawFriends === v ? undefined : v;
        friendsYes.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b && draft.sawFriends === v));
        touch();
      } }, l);
      return b;
    }));

  const journal = h("textarea", { rows: 8, placeholder: "Anything on your mind. Big changes you write about here can become life events." });
  journal.value = draft.journal ?? "";
  journal.addEventListener("input", () => { draft.journal = journal.value || undefined; touch(); });

  const status = h("span", { class: "muted" }, existing ? `Saved ${new Date(existing.updatedAt).toLocaleString()}` : "Not logged yet");
  const saveBtn = h("button", { class: "primary", disabled: !draft.mood, onclick: async () => {
    if (!draft.mood) return;
    draft.updatedAt = new Date().toISOString();
    const i = app.log.entries.findIndex((e) => e.date === date);
    if (i >= 0) app.log.entries[i] = draft; else app.log.entries.push(draft);
    await app.persist();
    dirty = false;
    status.textContent = "Saved";
    toast(app.handle.demo ? "Saved in the demo (not written to disk)" : "Day saved");
  } }, existing ? "Save changes" : "Save day");

  const delBtn = existing && h("button", { class: "danger quiet", onclick: async () => {
    if (!window.confirm(`Delete the entry for ${prettyDate(date)}?`)) return;
    app.log.entries = app.log.entries.filter((e) => e.date !== date);
    await app.persist();
    toast("Entry deleted");
    app.go("today", date);
  } }, "Delete this day");

  const picker = h("input", { type: "date", value: date, max: todayISO() });
  picker.addEventListener("change", () => {
    if (dirty && !window.confirm("You have unsaved changes. Leave this day anyway?")) { picker.value = date; return; }
    if (picker.value) app.go("today", picker.value);
  });

  // Gentle reminder for the monthly check-in.
  const lastCheck = [...app.log.checkins].sort((a, b) => b.date.localeCompare(a.date))[0];
  const due = !lastCheck || dateToNum(todayISO()) - dateToNum(lastCheck.date) >= 30;

  page.append(
    h("div", { class: "day-head" },
      h("button", { class: "icon", "aria-label": "Previous day", onclick: () => app.go("today", addDays(date, -1)) }, "‹"),
      h("div", {}, h("h1", {}, date === todayISO() ? "Today" : prettyDate(date, true)), date === todayISO() && h("p", { class: "muted" }, prettyDate(date, true))),
      h("button", { class: "icon", "aria-label": "Next day", disabled: date >= todayISO(), onclick: () => app.go("today", addDays(date, 1)) }, "›"),
      picker,
    ),
    due && app.log.entries.length >= 7 ? h("div", { class: "notice" },
      lastCheck ? "It has been a month since your last check-in." : "You haven't done a monthly check-in yet.",
      h("button", { class: "link inline", onclick: () => app.go("checkin") }, "Do it now"), " It takes about 5 minutes.") : "",
    h("section", { class: "card" },
      h("h2", {}, "Mood"),
      field("Overall mood today", "1 is the worst, 10 the best", num("mood", 1, 10, "awful", "wonderful")),
      field("Compared with my usual", null, num("moodVsUsual", -2, 2, "much worse", "much better", (v) => (v > 0 ? "+" + v : String(v)))),
      h("div", { class: "two" },
        field("Energy", null, num("energy", 1, 5, "drained", "full")),
        field("Stress", null, num("stress", 1, 5, "calm", "overwhelmed")),
      ),
    ),
    h("section", { class: "card" },
      h("h2", {}, "Sleep and work"),
      h("div", { class: "two" },
        field("Hours slept last night", null, sleep),
        field("Sleep quality", null, num("sleepQuality", 1, 5, "terrible", "great")),
      ),
      field("Workload", null, num("workload", 1, 5, "very light", "very heavy")),
      field("Time use", "paste from your time use audit", text("timeUse", "work 6.5h, social 2h, exercise 1h")),
    ),
    h("section", { class: "card" },
      h("h2", {}, "People"),
      h("div", { class: "two" },
        field("Relationship with girlfriend", null, num("partner", 1, 5, "strained", "great")),
        field("Relationships with friends", null, num("friends", 1, 5, "distant", "great")),
      ),
      field("Did you see friends today?", null, friendsYes),
    ),
    h("section", { class: "card" },
      h("h2", {}, "What happened"),
      field("Hobbies and activities", "press Enter after each", tagInput({ value: draft.activities, known: knownTags(app, "activities"), placeholder: "climbing, guitar, reading", onChange: (v) => { draft.activities = v; touch(); } })),
      field("High point", null, text("highPoint", "The best moment of the day")),
      field("Low point", null, text("lowPoint", "The hardest moment of the day")),
      field("Other tags", "anything that might matter", tagInput({ value: draft.tags, known: knownTags(app, "tags"), placeholder: "sick, travel, deadline, alcohol", onChange: (v) => { draft.tags = v; touch(); } })),
    ),
    h("section", { class: "card" }, h("h2", {}, "Journal"), journal),
    h("div", { class: "save-bar" }, status, h("div", { class: "spacer" }), delBtn, saveBtn),
  );

  // Ctrl+S saves.
  const onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveBtn.click(); }
  };
  window.addEventListener("keydown", onKey);
  new MutationObserver((_, obs) => { if (!page.isConnected) { window.removeEventListener("keydown", onKey); obs.disconnect(); } })
    .observe(document.body, { childList: true, subtree: true });
}
