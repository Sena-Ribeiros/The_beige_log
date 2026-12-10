import type { App } from "../main";
import { ENERGY, FAMILY, FRIENDS, RESTED, RESTED_QUESTION, WAKE_EASE, WAKE_HOW, MOOD_DAY, MOOD_MORNING, PARTNER, PRESENT, RUSHED, SLEEP_QUALITY, STRESS, WORKLOAD } from "../anchors";
import { DayEntry, TIME_TOGETHER, activeHabits, currentPeople, daysLate, partnerWord, todayISO } from "../model";
import { addDays, dateToNum } from "../stats";
import { mergeEntry } from "../merge";
import { isPhoneApp } from "../storage";
import { pickThought, thoughtById } from "../thoughts";
import { describeTimeUse, parseTimeUse } from "../timeuse";
import { choice, confirmBox, h, prettyDate, showModal, tagInput, toast } from "../ui";
import { lastRead, pickFolder, setTimeUseFolder, syncTimeUse, timeUseFolder } from "../timeusefolder";

const MORNING_KEYS: (keyof DayEntry)[] = ["morningMood", "sleepQuality", "rested", "wakeEase", "wakeHow"];
const EVENING_KEYS: (keyof DayEntry)[] = ["mood", "energy", "stress", "present", "rushed", "workload", "partner", "partnerTime", "friends", "friendsTime", "family", "familyTime", "highPoint", "lowPoint", "journal"];

function knownTags(app: App, field: "activities" | "tags"): string[] {
  const counts = new Map<string, number>();
  for (const e of app.log.entries) for (const t of e[field]) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

const hasAny = (e: DayEntry, keys: (keyof DayEntry)[]) => keys.some((k) => e[k] !== undefined && e[k] !== "");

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
  const original = existing ? JSON.stringify(existing) : undefined; // to merge with the other device on save
  let dirty = false;
  app.pageDirty = () => dirty;
  const status = h("span", { class: "muted save-status" });
  const setStatus = () => {
    status.classList.toggle("unsaved", dirty);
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

  // Evening: time together, and what the time use line says about it.
  const ppl = currentPeople();
  const pw = partnerWord();
  const timeOptions = TIME_TOGETHER.map((t, i) => ({ value: i, label: t.label }));
  // Hints under each "Time with" question, redrawn when the time use changes.
  const hints = new Map<string, HTMLElement>();
  const drawHints = () => {
    const t = parseTimeUse(draft.timeUse);
    for (const [who, el] of hints) {
      const v = t ? (who === "gf" ? t.with.gf ?? t.with.bf ?? t.with.partner : t.with[who]) : undefined;
      const listed = t && (v !== undefined || t.withNone || Object.keys(t.with).length > 0);
      el.textContent = listed ? `From your time audit: ${(v ?? 0).toFixed(1)} h. The analysis uses this number.` : "";
      el.hidden = !listed;
    }
  };
  const fromTimeUse = (who: "gf" | "friends" | "family") => {
    const el = h("p", { class: "hint block" });
    hints.set(who, el);
    return el;
  };
  // Evening: the time use audit. The skill is run in Claude at the end of the day;
  // Update time audit reads the Drive folder (asking for it the first time).
  let folder = timeUseFolder(app.handle);
  let pendingTimeUse: { date: string; line: string; analysis?: string } | undefined;
  const tuBox = h("div", {});
  const drawTimeUse = () => {
    drawHints();
    const t = parseTimeUse(draft.timeUse);
    const input = h("textarea", {
      rows: 2,
      class: "mono prompt",
      placeholder: isPhoneApp
        ? "Go to Claude and run time_audit, then paste its whole answer here. The computer app can also fill this in from the Drive folder."
        : "Go to Claude and run time_audit. When you come back, press Update time audit below, or paste its answer here.",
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
    const check = h("button", { class: "primary", onclick: async (ev: Event) => {
      const b = ev.currentTarget as HTMLButtonElement;
      b.disabled = true; b.textContent = "Updating…";
      try { await resync(); } finally { if (b.isConnected) { b.disabled = false; b.textContent = "Update time audit"; } }
    } }, "Update time audit");
    tuBox.replaceChildren(
      t ? h("p", { class: "derived" }, `${describeTimeUse(t)}.`) : "",
      draft.timeUseAnalysis ? h("details", { class: "analysis" }, h("summary", {}, "Time use analysis for this day"), h("div", { class: "analysis-text" }, draft.timeUseAnalysis)) : "",
      t ? h("details", { class: "analysis" }, h("summary", {}, "Paste a line by hand instead"), input, preview) : h("div", {}, input, preview),
      isPhoneApp ? "" : h("div", { class: "row-end" }, check),
    );
  };

  const journal = h("textarea", { rows: 8, placeholder: "Anything on your mind. Big changes you write about here can become life events." });
  journal.value = draft.journal ?? "";
  journal.addEventListener("input", () => { draft.journal = journal.value || undefined; touch(); });

  // Habits: one toggle per habit. Saving the evening with none ticked records "none done".
  const habits = activeHabits(app.log);
  const habitsCard = () => {
    const box = h("div", { class: "habits" });
    const paint = () => box.replaceChildren(...habits.map((hb) => {
      const on = draft.habits?.includes(hb.id) ?? false;
      return h("button", { type: "button", class: `habit ${hb.kind}${on ? " on" : ""}`, "aria-pressed": String(on), onclick: () => {
        const cur = new Set(draft.habits ?? []);
        if (cur.has(hb.id)) cur.delete(hb.id); else cur.add(hb.id);
        draft.habits = [...cur];
        touch(); paint();
      } }, h("span", { class: "habit-mark", "aria-hidden": "true" }, on ? "✓" : ""), hb.name);
    }));
    paint();
    return h("section", { class: "card" },
      h("div", { class: "card-head" }, h("h2", {}, "Habits"), h("button", { class: "link", onclick: () => app.go("settings") }, habits.length ? "Edit habits" : "Add habits")),
      habits.length
        ? h("div", {}, h("p", { class: "hint block" }, "Tick what you did today."), box)
        : h("p", { class: "muted" }, "Track good and bad habits, like stretching in the morning or anything you want to do more or less of. Add them in Settings."));
  };

  const saveBtn = h("button", { class: "primary", onclick: async () => {
    const now = new Date().toISOString();
    if (habits.length && draft.habits === undefined && (hasAny(draft, EVENING_KEYS) || draft.eveningAt)) draft.habits = [];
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
    // If the other device saved this day since the page opened, keep its answers too.
    const saving = i >= 0 && JSON.stringify(app.log.entries[i]) !== original ? mergeEntry(original ? JSON.parse(original) : undefined, draft, app.log.entries[i]) : draft;
    if (!nothing) { if (i >= 0) app.log.entries[i] = saving; else app.log.entries.push(saving); }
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
    if (newThought) showThought(draft.thoughtId);
  } }, "Save");

  const delBtn = existing ? h("button", { class: "danger quiet", onclick: async () => {
    if (!(await confirmBox(`Delete everything logged for ${prettyDate(date)}?`, "Delete"))) return;
    app.log.entries = app.log.entries.filter((e) => e.date !== date);
    await app.persist();
    toast("Day deleted");
    app.go("today", date);
  } }, "Delete this day") : null;

  const goTo = async (d: string) => {
    if (dirty && !(await confirmBox("You have unsaved changes. Leave this day anyway?", "Leave", "Stay"))) return false;
    app.go("today", d);
    return true;
  };
  const picker = h("input", { type: "date", value: date, max: todayISO() });
  picker.addEventListener("change", async () => { if (picker.value && !(await goTo(picker.value))) picker.value = date; });

  const thoughtLink = thoughtById(draft.thoughtId)
    ? h("button", { class: "link thought-link", "aria-label": "Thought for the day", title: "Thought for the day", onclick: () => showThought(draft.thoughtId) }, "💡", h("span", { class: "label" }, " Thought for the day"))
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
    lates.length ? h("div", { class: "late-note" }, lates.join(" · ") + ". Entries written days later are less reliable.") : "",
    due && app.log.entries.length >= 7 ? h("div", { class: "notice" },
      lastCheck ? "It has been a month since your last check-in." : "You haven't done a monthly check-in yet.",
      h("button", { class: "link inline", onclick: () => app.go("checkin") }, "Do it now"), " It takes about 5 minutes.") : "",

    h("section", { class: "card morning" },
      h("h2", {}, h("span", { class: "part-icon", "aria-hidden": "true" }, "☀"), "Morning"),
      field("How did you wake up feeling?", null, rate("morningMood", "Mood on waking", MOOD_MORNING)),
      field("Sleep quality", null, rate("sleepQuality", "Sleep quality", SLEEP_QUALITY)),
      field(RESTED_QUESTION, "Consensus Sleep Diary, Carney et al. 2012", rate("rested", "How rested", RESTED)),
      field("How did you wake up?", null, rate("wakeHow", "How you woke up", WAKE_HOW)),
      field("How hard was it to get up?", null, rate("wakeEase", "Ease of getting up", WAKE_EASE)),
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
      h("h2", {}, "What happened"),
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
    !ppl.partner && !ppl.friends && !ppl.family ? "" : h("section", { class: "card" },
      h("h2", {}, "People"),
      ...(ppl.partner ? [
        field(`With my ${pw}, things felt…`, null, rate("partner", `Relationship with ${pw}`, PARTNER)),
        field(`Time with my ${pw}`, null, h("div", {}, rate("partnerTime", `Time with ${pw}`, timeOptions), fromTimeUse("gf"))),
      ] : []),
      ...(ppl.friends ? [
        field("With friends, things felt…", null, rate("friends", "Relationships with friends", FRIENDS)),
        field("Time with friends", null, h("div", {}, rate("friendsTime", "Time with friends", timeOptions), fromTimeUse("friends"))),
      ] : []),
      ...(ppl.family ? [
        field("With my family, things felt…", null, rate("family", "Relationships with family", FAMILY)),
        field("Time with my family", null, h("div", {}, rate("familyTime", "Time with family", timeOptions), fromTimeUse("family"))),
      ] : []),
    ),
    habitsCard(),
    h("section", { class: "card" }, h("h2", {}, "Journal"), journal),
    h("div", { class: "save-bar" }, status, thoughtLink, h("div", { class: "spacer" }), delBtn, saveBtn),
  );

  // The folder is read only when you press Update, never by itself.
  let syncing = false;
  async function resync() {
    if (syncing || !page.isConnected) return;
    syncing = true;
    try {
      if (!folder) {
        let dir: string | undefined;
        try { dir = await pickFolder(); } catch (e) { toast(String(e instanceof Error ? e.message : e), "error"); return; }
        if (!dir) return;
        setTimeUseFolder(app.handle, dir);
        folder = dir;
      }
      const n = await syncTimeUse(app.log, app.handle);
      if (n) await app.persist();
      toast(lastRead?.error ? "Could not read the folder" : n ? `${n} items updated from the folder` : "Nothing new in the folder yet", lastRead?.error ? "error" : "ok");
      if (!n || !page.isConnected) return;
      if (!dirty) { app.go("today", date); return; }
      // Keep unsaved answers, and only bring in the new time use.
      const e = app.log.entries.find((x) => x.date === date);
      if (e) { draft.timeUse = e.timeUse; draft.timeUseAnalysis = e.timeUseAnalysis; }
      drawTimeUse();
    } finally { syncing = false; }
  }
  drawTimeUse();

  const onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveBtn.click(); }
  };
  window.addEventListener("keydown", onKey);
  new MutationObserver((_, obs) => { if (!page.isConnected) { window.removeEventListener("keydown", onKey); obs.disconnect(); } })
    .observe(document.body, { childList: true, subtree: true });
}

/** The thought for the day, in a pop-up window over the page. */
export function showThought(id: string | undefined) {
  const t = thoughtById(id);
  if (!t) return;
  showModal("Thought for the day", "thought", [
    h("div", { class: "thought-kicker" }, "Thought for the day"),
    h("p", { class: "thought-text" }, t.text),
    h("p", { class: "thought-source" }, t.source)]);
}
