import type { App } from "../main";
import { ENERGY, FRIENDS, MOOD_DAY, MOOD_MORNING, PARTNER, PRESENT, RUSHED, SLEEP_QUALITY, STRESS, WORKLOAD } from "../anchors";
import { DayEntry, TIME_TOGETHER, TimeUseReview, daysLate, exerciseMinutes, todayISO } from "../model";
import { addDays, dateToNum } from "../stats";
import { pickThought, thoughtById } from "../thoughts";
import { describeTimeUse, exerciseCategoryFor, parseTimeUse } from "../timeuse";
import { choice, h, prettyDate, tagInput, toast } from "../ui";
import { lastRead, syncTimeUse, timeUseFolder } from "../timeusefolder";

const MORNING_KEYS: (keyof DayEntry)[] = ["morningMood", "sleepHours", "sleepQuality"];
const EVENING_KEYS: (keyof DayEntry)[] = ["mood", "energy", "stress", "present", "rushed", "workload", "partner", "partnerTime", "friends", "friendsTime", "highPoint", "lowPoint", "journal"];

function knownTags(app: App, field: "activities" | "tags"): string[] {
  const counts = new Map<string, number>();
  for (const e of app.log.entries) for (const t of e[field]) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

const hasAny = (e: DayEntry, keys: (keyof DayEntry)[]) => keys.some((k) => e[k] !== undefined && e[k] !== "");

/** Reviews shown on a day's page: those ending that day or the day before (they are written the day after). */
export function reviewsFor(app: App, date: string): TimeUseReview[] {
  const prev = addDays(date, -1);
  return (app.log.reviews ?? []).filter((r) => r.end === date || r.end === prev);
}

export function lateNote(date: string, writtenAt: string | undefined, part: string): string | undefined {
  const d = daysLate(date, writtenAt);
  if (d === undefined || d < 1) return undefined;
  if (d === 1) return `${part} written the next day`;
  return `${part} written ${d} days later`;
}

export function todayView(page: HTMLElement, app: App, dateArg?: string) {
  const date = dateArg ?? todayISO();
  const existing = app.log.entries.find((e) => e.date === date);
  const draft: DayEntry = existing ? structuredClone(existing) : { date, activities: [], tags: [], updatedAt: "" };
  let dirty = false;
  const status = h("span", { class: "muted" });
  const setStatus = () => {
    status.textContent = dirty ? "Unsaved changes" : existing ? `Last saved ${new Date(existing.updatedAt).toLocaleString()}` : "Not logged yet";
  };
  const touch = () => { dirty = true; setStatus(); };
  setStatus();

  const rate = (key: keyof DayEntry, name: string, options: { value: number; label: string; text?: string }[]) =>
    choice({ name, options, value: draft[key] as number | undefined, onChange: (v) => { (draft as any)[key] = v; touch(); } });

  const field = (label: string, hint: string | null, control: Node) =>
    h("div", { class: "field" }, h("label", {}, label, hint && h("span", { class: "hint" }, hint)), control);

  const text = (key: "highPoint" | "lowPoint", placeholder: string) => {
    const i = h("input", { type: "text", value: draft[key] ?? "", placeholder });
    i.addEventListener("input", () => { draft[key] = i.value.trim() || undefined; touch(); });
    return i;
  };

  // Morning: sleep hours.
  const sleep = h("input", { type: "number", min: 0, max: 16, step: 0.25, value: draft.sleepHours ?? "", placeholder: "7.5", class: "short" });
  sleep.addEventListener("input", () => { draft.sleepHours = sleep.value === "" ? undefined : Number(sleep.value); touch(); });

  // Evening: time together, and what the time use line says about it.
  const timeOptions = TIME_TOGETHER.map((t, i) => ({ value: i, label: t.label }));
  const tu = parseTimeUse(draft.timeUse);
  const fromTimeUse = (who: "gf" | "friends") =>
    tu && (tu.with[who] !== undefined || tu.withNone)
      ? h("p", { class: "hint block" }, `From your time use line: ${(tu.with[who] ?? 0).toFixed(1)} h. The analysis uses this number.`)
      : null;
  const ex = exerciseMinutes(draft);
  const exerciseLine = h("p", { class: "derived" },
    ex !== undefined
      ? `Exercise: ${ex} minutes, from your time use line${tu && exerciseCategoryFor(tu) ? ` (${exerciseCategoryFor(tu)})` : ""}.`
      : "Exercise minutes are filled in from your time use line once you run time_audit.");

  // Evening: the time use audit. The skill is run in Claude at the end of the day;
  // with a Drive folder linked, the line and analysis arrive by themselves.
  const folder = timeUseFolder(app.handle);
  let pendingTimeUse: { date: string; line: string; analysis?: string } | undefined;
  const tuBox = h("div", {});
  const drawTimeUse = () => {
    const t = parseTimeUse(draft.timeUse);
    const input = h("textarea", {
      rows: 2,
      class: "mono prompt",
      placeholder: folder
        ? "Go to Claude and run time_audit. When you come back here, the line and analysis fill in by themselves."
        : "Go to Claude and run time_audit, then paste what it gives you here (the first line, or the whole answer).",
    });
    const preview = h("p", { class: "hint block" });
    input.addEventListener("input", () => {
      const lines = input.value.replace(/^\uFEFF/, "").split(/\r?\n/);
      const first = lines.findIndex((l) => l.trim() !== "");
      if (first < 0) { pendingTimeUse = undefined; preview.textContent = ""; return; }
      const line = lines[first].trim().replace(/^`+|`+$/g, "");
      const p = parseTimeUse(line);
      if (!p) { pendingTimeUse = undefined; preview.textContent = "The first line doesn't look like a time use summary."; return; }
      const analysis = lines.slice(first + 1).join("\n").trim() || undefined;
      const target = p.date ?? date;
      pendingTimeUse = { date: target, line, analysis };
      preview.textContent = `Will be saved to ${target === date ? "this day" : prettyDate(target)}: ${describeTimeUse(p)}${analysis ? ", with the analysis" : ""}.`;
      touch();
    });
    const check = folder ? h("button", { class: "quiet", onclick: () => resync(true) }, "Check the folder now") : null;
    tuBox.replaceChildren(
      t ? h("p", { class: "derived" }, `${describeTimeUse(t)}.`) : "",
      draft.timeUseAnalysis ? h("details", { class: "analysis" }, h("summary", {}, "Time use analysis for this day"), h("div", { class: "analysis-text" }, draft.timeUseAnalysis)) : "",
      t ? h("details", { class: "analysis" }, h("summary", {}, "Replace with a new line"), input, preview) : h("div", {}, input, preview),
      check ? h("div", { class: "row-end" }, check) : "",
      ...reviewsFor(app, date).map((r) => h("details", { class: "analysis review", open: true },
        h("summary", {}, `${r.title} review, ${prettyDate(r.start)} to ${prettyDate(r.end)}`),
        h("div", { class: "analysis-text" }, r.text))),
    );
  };

  const journal = h("textarea", { rows: 8, placeholder: "Anything on your mind. Big changes you write about here can become life events." });
  journal.value = draft.journal ?? "";
  journal.addEventListener("input", () => { draft.journal = journal.value || undefined; touch(); });

  const saveBtn = h("button", { class: "primary", onclick: async () => {
    const now = new Date().toISOString();
    if (hasAny(draft, MORNING_KEYS) && !draft.morningAt) draft.morningAt = now;
    if ((hasAny(draft, EVENING_KEYS) || draft.activities.length || draft.tags.length) && !draft.eveningAt) draft.eveningAt = now;
    let newThought = false;
    if (date === todayISO() && !draft.thoughtId && (draft.morningAt || draft.eveningAt)) {
      draft.thoughtId = pickThought(app.log).id;
      newThought = true;
    }
    if (pendingTimeUse?.date === date) {
      draft.timeUse = pendingTimeUse.line;
      if (pendingTimeUse.analysis) draft.timeUseAnalysis = pendingTimeUse.analysis;
      pendingTimeUse = undefined;
    }
    const nothing = !draft.morningAt && !draft.eveningAt && !draft.timeUse;
    if (nothing && !pendingTimeUse) return toast("Fill in at least one thing before saving.", "error");
    draft.updatedAt = now;
    const i = app.log.entries.findIndex((e) => e.date === date);
    if (!nothing) { if (i >= 0) app.log.entries[i] = draft; else app.log.entries.push(draft); }
    if (pendingTimeUse) {
      const p = pendingTimeUse;
      const t = app.log.entries.find((e) => e.date === p.date);
      if (t) { t.timeUse = p.line; if (p.analysis) t.timeUseAnalysis = p.analysis; t.updatedAt = now; }
      else app.log.entries.push({ date: p.date, timeUse: p.line, timeUseAnalysis: p.analysis, activities: [], tags: [], updatedAt: now });
    }
    await app.persist();
    dirty = false;
    toast(app.handle.demo ? "Saved in the demo (not written to disk)" : "Saved");
    app.go("today", date);
    if (newThought) setTimeout(() => document.querySelector(".thought")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  } }, "Save");

  const delBtn = existing ? h("button", { class: "danger quiet", onclick: async () => {
    if (!window.confirm(`Delete everything logged for ${prettyDate(date)}?`)) return;
    app.log.entries = app.log.entries.filter((e) => e.date !== date);
    await app.persist();
    toast("Day deleted");
    app.go("today", date);
  } }, "Delete this day") : null;

  const goTo = (d: string) => {
    if (dirty && !window.confirm("You have unsaved changes. Leave this day anyway?")) return false;
    app.go("today", d);
    return true;
  };
  const picker = h("input", { type: "date", value: date, max: todayISO() });
  picker.addEventListener("change", () => { if (picker.value && !goTo(picker.value)) picker.value = date; });

  const thought = thoughtById(draft.thoughtId);
  const thoughtCard = thought
    ? h("section", { class: "thought" },
        h("div", { class: "thought-kicker" }, "Thought for the day"),
        h("p", { class: "thought-text" }, thought.text),
        h("p", { class: "thought-source" }, thought.source))
    : date === todayISO()
      ? h("p", { class: "thought-pending" }, "Save your morning check-in to see today's thought.")
      : null;

  const lastCheck = [...app.log.checkins].sort((a, b) => b.date.localeCompare(a.date))[0];
  const due = !lastCheck || dateToNum(todayISO()) - dateToNum(lastCheck.date) >= 30;
  const lates = [lateNote(date, existing?.morningAt, "Morning"), lateNote(date, existing?.eveningAt, "Evening")].filter(Boolean) as string[];

  page.append(
    h("div", { class: "day-head" },
      h("button", { class: "icon", "aria-label": "Previous day", onclick: () => goTo(addDays(date, -1)) }, "‹"),
      h("div", {}, h("h1", {}, date === todayISO() ? "Today" : prettyDate(date, true)), date === todayISO() ? h("p", { class: "muted" }, prettyDate(date, true)) : null),
      h("button", { class: "icon", "aria-label": "Next day", disabled: date >= todayISO(), onclick: () => goTo(addDays(date, 1)) }, "›"),
      picker,
    ),
    lates.length ? h("div", { class: "late-note" }, lates.join(" · ") + ". Entries written days later are less reliable, so the Insights page can leave them out.") : "",
    due && app.log.entries.length >= 7 ? h("div", { class: "notice" },
      lastCheck ? "It has been a month since your last check-in." : "You haven't done a monthly check-in yet.",
      h("button", { class: "link inline", onclick: () => app.go("checkin") }, "Do it now"), " It takes about 5 minutes.") : "",

    h("section", { class: "card morning" },
      h("h2", {}, h("span", { class: "part-icon", "aria-hidden": "true" }, "☀"), "Morning"),
      field("How did you wake up feeling?", null, rate("morningMood", "Mood on waking", MOOD_MORNING)),
      h("div", { class: "two" },
        field("Hours slept last night", null, sleep),
        field("Sleep quality", null, rate("sleepQuality", "Sleep quality", SLEEP_QUALITY)),
      ),
      thoughtCard,
    ),

    h("section", { class: "card" },
      h("h2", {}, h("span", { class: "part-icon", "aria-hidden": "true" }, "☾"), "Evening: how the day went"),
      field("Overall, how was today?", null, rate("mood", "Overall mood", MOOD_DAY)),
      field("Energy", null, rate("energy", "Energy", ENERGY)),
      field("Stress", null, rate("stress", "Stress", STRESS)),
      field("How present was I?", "in what I was doing, rather than lost in thought", rate("present", "Presence", PRESENT)),
      field("Did I feel rushed or short of time?", null, rate("rushed", "Feeling rushed", RUSHED)),
      field("Workload", null, rate("workload", "Workload", WORKLOAD)),
    ),
    h("section", { class: "card" },
      h("h2", {}, "People"),
      field("With my girlfriend, things felt…", null, rate("partner", "Relationship with girlfriend", PARTNER)),
      field("Time with my girlfriend", null, h("div", {}, rate("partnerTime", "Time with girlfriend", timeOptions), fromTimeUse("gf"))),
      field("With friends, things felt…", null, rate("friends", "Relationships with friends", FRIENDS)),
      field("Time with friends", null, h("div", {}, rate("friendsTime", "Time with friends", timeOptions), fromTimeUse("friends"))),
    ),
    h("section", { class: "card" },
      h("h2", {}, "What happened"),
      exerciseLine,
      field("Hobbies and activities", "press Enter after each", tagInput({ value: draft.activities, known: knownTags(app, "activities"), placeholder: "climbing, guitar, reading", onChange: (v) => { draft.activities = v; touch(); } })),
      field("High point", null, text("highPoint", "The best moment of the day")),
      field("Low point", null, text("lowPoint", "The hardest moment of the day")),
      field("Other tags", "anything that might matter", tagInput({ value: draft.tags, known: knownTags(app, "tags"), placeholder: "sick, travel, deadline, alcohol", onChange: (v) => { draft.tags = v; touch(); } })),
    ),
    h("section", { class: "card" },
      h("h2", {}, "Time use"),
      h("p", { class: "hint block" }, "From the time_audit skill in Claude, run at the end of the day while you fill this in."),
      tuBox,
    ),
    h("section", { class: "card" }, h("h2", {}, "Journal"), journal),
    h("div", { class: "save-bar" }, status, h("div", { class: "spacer" }), delBtn, saveBtn),
  );

  // Pick up new files from the linked time use folder now, and again whenever
  // the window gets focus (for example after running time_audit in Claude).
  let syncing = false;
  async function resync(manual = false) {
    if (!folder || syncing || !page.isConnected) return;
    syncing = true;
    try {
      const n = await syncTimeUse(app.log, app.handle);
      if (n) await app.persist();
      if (manual) toast(lastRead?.error ? "Could not read the folder" : n ? `${n} items updated from the folder` : "Nothing new in the folder yet", lastRead?.error ? "error" : "ok");
      if (!n || !page.isConnected) return;
      if (!dirty) { app.go("today", date); return; }
      // Keep unsaved answers, and only bring in the new time use.
      const e = app.log.entries.find((x) => x.date === date);
      if (e) { draft.timeUse = e.timeUse; draft.timeUseAnalysis = e.timeUseAnalysis; }
      drawTimeUse();
    } finally { syncing = false; }
  }
  drawTimeUse();
  void resync();
  const onFocus = () => void resync();
  const onVisible = () => { if (document.visibilityState === "visible") void resync(); };
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisible);

  const onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveBtn.click(); }
  };
  window.addEventListener("keydown", onKey);
  new MutationObserver((_, obs) => { if (!page.isConnected) { window.removeEventListener("keydown", onKey); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onVisible); obs.disconnect(); } })
    .observe(document.body, { childList: true, subtree: true });
}
