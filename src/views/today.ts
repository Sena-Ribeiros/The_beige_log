import type { App } from "../main";
import { ENERGY, FAMILY, FRIENDS, RESTED, RESTED_QUESTION, WAKE_EASE, WAKE_HOW, MOOD_DAY, MOOD_MORNING, PARTNER, PRESENT, RUSHED, SLEEP_QUALITY, STRESS, WORKLOAD } from "../anchors";
import { DayEntry, TIME_AREAS, TimeArea, hoursFromLine, TIME_TOGETHER, TIME_TOGETHER_ORDER, activeHabits, currentPeople, daysLate, eveningDaysLate, partnerWord, todayISO } from "../model";
import { addDays, dateToNum } from "../stats";
import { mergeEntry } from "../merge";
import { isPhoneApp } from "../storage";
import { pickThought, thoughtById } from "../thoughts";
import { ScreenTime, describeTimeUse, parseTimeUse } from "../timeuse";
import { ChoiceElement, choice, confirmBox, h, prettyDate, showModal, tagInput, toast } from "../ui";
import { TimeUseFile, applyFiles, lastRead, pickTimeUseFiles, syncTimeUse, timeUseFolder } from "../timeusefolder";
import { markdownBlock } from "../markdown";

const MORNING_KEYS: (keyof DayEntry)[] = ["morningMood", "sleepQuality", "rested", "wakeEase", "wakeHow"];
const EVENING_KEYS: (keyof DayEntry)[] = ["mood", "energy", "stress", "present", "rushed", "workload", "partner", "partnerTime", "friends", "friendsTime", "family", "familyTime", "highPoint", "lowPoint", "journal"];

/**
 * Tags used before: all of them (for the list offered while typing), and the frequent ones
 * used on more than one day in the last 30 days (for the quick chips under the field).
 */
function knownTags(app: App, field: "activities" | "tags"): { known: string[]; frequent: string[] } {
  const counts = new Map<string, number>(), recent = new Map<string, number>();
  const since = addDays(todayISO(), -30);
  for (const e of app.log.entries) for (const t of e[field]) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
    if (e.date >= since) recent.set(t, (recent.get(t) ?? 0) + 1);
  }
  const byCount = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  return { known: byCount(counts), frequent: byCount(recent).filter((t) => recent.get(t)! >= 2) };
}

const hasAny = (e: DayEntry, keys: (keyof DayEntry)[]) => keys.some((k) => e[k] !== undefined && e[k] !== "");

/** A note when a part was written late. Pass `d` to use a ready count (the evening's own rule). */
export function lateNote(date: string, writtenAt: string | undefined, part: string, d = daysLate(date, writtenAt)): string | undefined {
  if (d === undefined || d < 1) return undefined;
  if (d === 1) return `${part} written the next day`;
  return `${part} written ${d} days later`;
}

/**
 * The day the Today page opens on. Between midnight and 6 in the morning, if today's morning
 * part isn't written and yesterday's evening isn't either, it is still yesterday.
 */
function openingDay(app: App): string {
  const today = todayISO();
  if (new Date().getHours() >= 6) return today;
  const y = addDays(today, -1);
  const t = app.log.entries.find((e) => e.date === today), ye = app.log.entries.find((e) => e.date === y);
  return !t?.morningAt && !ye?.eveningAt ? y : today;
}

export function todayView(page: HTMLElement, app: App, dateArg?: string) {
  const date = dateArg ?? openingDay(app);
  const existing = app.log.entries.find((e) => e.date === date);
  const draft: DayEntry = existing ? structuredClone(existing) : { date, activities: [], tags: [], updatedAt: "" };
  const original = existing ? JSON.stringify(existing) : undefined; // to merge with the other device on save
  // Days from before the hour lists: show the hours their time use line holds.
  if (!draft.hours && draft.timeUse) draft.hours = hoursFromLine(draft.timeUse);
  let dirty = false;
  const status = h("span", { class: "muted save-status" });
  const setStatus = () => {
    status.classList.toggle("unsaved", dirty);
    status.textContent = dirty ? "Unsaved changes" : existing ? `Last saved ${new Date(existing.updatedAt).toLocaleString()}` : "Not logged yet";
  };
  const touch = () => { dirty = true; setStatus(); };
  setStatus();

  const rate = (key: keyof DayEntry, name: string, options: { value: number; label: string; text?: string }[]): ChoiceElement =>
    choice({ name, options, value: draft[key] as number | undefined, onChange: (v) => { (draft as any)[key] = v; touch(); } });

  const field = (label: string, hint: string | null, control: Node) =>
    h("div", { class: "field" }, h("label", {}, label, hint && h("span", { class: "hint" }, hint)), control);

  const text = (key: "highPoint" | "lowPoint", placeholder: string) => {
    const i = h("input", { type: "text", value: draft[key] ?? "", placeholder });
    i.addEventListener("input", () => { draft[key] = i.value.trim() || undefined; touch(); });
    return i;
  };

  // Morning: sleep hours.

  // Evening: time together, chosen on the People card (calendars rarely hold it).
  const ppl = currentPeople();
  const pw = partnerWord();
  const timeOptions = TIME_TOGETHER_ORDER.map((i) => ({ value: i, label: TIME_TOGETHER[i].label, text: TIME_TOGETHER[i].online ? "Only through messages, calls or video calls, not in person." : undefined }));
  // Time first, then how it felt. With no time together at all, there is nothing to rate.
  const personPair = (timeKey: "partnerTime" | "friendsTime" | "familyTime", feelKey: "partner" | "friends" | "family", timeLabel: string, feelLabel: string, feelName: string, feelOptions: { value: number; label: string; text?: string }[]) => {
    let starting = true; // clearing an old answer when the page opens is not an unsaved change
    const feel = choice({ name: feelName, options: feelOptions, value: draft[feelKey], onChange: (v) => { draft[feelKey] = v; if (!starting) touch(); } });
    const lock = () => feel.setLocked(draft[timeKey] === 0);
    const time = choice({ name: timeLabel, options: timeOptions, value: draft[timeKey], onChange: (v) => { draft[timeKey] = v; touch(); lock(); } });
    lock();
    starting = false;
    return [
      field(timeLabel, null, time),
      field(feelLabel, null, feel),
    ];
  };
  // Evening: time use. Typed or pasted by hand, or imported: on the computer from the linked
  // folder (asked for the first time), on the phone by picking the day's file.
  let pendingTimeUse: { date: string; line: string; analysis?: string } | undefined;
  const tuBox = h("div", {});
  // Hours per area of life: chosen by hand, or filled in from an imported or pasted line.
  // These are what the analyses use.
  const hoursBox = h("div", { class: "hours-grid" });
  const hoursTotal = h("p", { class: "hint block hours-total" });
  const hoursChart = h("div", { class: "hours-chart", role: "img" });
  // Earthy colours that sit well with the beige theme (his wish), checked for colour-blind
  // separation in this order. Each kind keeps its colour every day.
  const SCREEN_KINDS: [RegExp, string][] = [
    [/youtube/i, "#1f7fae"], // lake blue
    [/instagram/i, "#c0622f"], // terracotta
    [/social/i, "#d4a53c"], // mustard
    [/whatsapp|messag/i, "#8d4f96"], // plum
    [/chrome|browser|comet|web/i, "#5b8c4a"], // sage green
  ];
  // For kinds the line may add later.
  const SCREEN_SPARE = ["#9a3b2a", "#2a7f78", "#7a6a3a"];
  // Screen time from the line: device totals on top, then each kind of use the line names
  // (YouTube, Instagram, ...), and whatever is left of the total as "Other".
  const screenChart = h("div", { class: "hours-chart screen-chart", role: "img" });
  const drawScreen = (sc: ScreenTime | undefined) => {
    const devices = Object.entries(sc?.hours ?? {}).filter(([k]) => /^(phone|laptop)$/i.test(k));
    const total = devices.reduce((a, [, v]) => a + v, 0);
    if (!sc || !total) { screenChart.replaceChildren(); screenChart.hidden = true; return; }
    screenChart.hidden = false;
    const fmt = (n: number) => `${Math.round(n * 10) / 10} h`;
    const kinds: [string, number, boolean][] = Object.entries(sc.hours)
      .filter(([k]) => !/^(phone|laptop)$/i.test(k)).map(([k, v]) => [k.charAt(0).toUpperCase() + k.slice(1), v, false]);
    const rest = total - kinds.reduce((a, [, v]) => a + v, 0);
    if (rest >= 0.05) kinds.push(["Other", rest, true]);
    const sub = [...devices.map(([k, v]) => `${k.charAt(0).toUpperCase() + k.slice(1)} ${fmt(v)}`), sc.unlocks !== undefined ? `${sc.unlocks} unlocks` : ""].filter(Boolean).join(" · ");
    // Colours follow the kind, never its place, so YouTube is the same colour every day.
    const used = new Set<string>();
    const colourOf = (k: string, isRest: boolean) => {
      if (isRest) return "var(--line-strong)";
      const known = SCREEN_KINDS.find(([re, c]) => re.test(k) && !used.has(c))?.[1];
      const c = known ?? SCREEN_SPARE.find((x) => !used.has(x)) ?? "var(--line-strong)";
      used.add(c);
      return c;
    };
    const parts = kinds.filter(([, v]) => v > 0).map(([k, v, isRest]) => ({ k, v, isRest, c: colourOf(k, isRest) }));
    const tip = (k: string, v: number) => `${k}: ${fmt(v)}, ${Math.round((v / total) * 100)}% of screen time`;
    screenChart.setAttribute("aria-label", `Screen time ${fmt(total)}: ` + parts.map((x) => `${x.k} ${fmt(x.v)}`).join(", "));
    screenChart.replaceChildren(
      h("div", { class: "hc-title" }, `Screen time ${fmt(total)}${sc.soFar ? `, so far until ${sc.soFar}` : ""}`),
      h("p", { class: "hint block hc-sub" }, sub),
      h("div", { class: "stack-bar" }, ...parts.map((x) => h("span", { class: "stack-seg", title: tip(x.k, x.v), style: `flex:${x.v} 1 0;background:${x.c}` }))),
      h("div", { class: "stack-legend" }, ...parts.map((x) => h("span", { class: "stack-key" + (x.isRest ? " rest" : ""), title: tip(x.k, x.v) },
        h("span", { class: "stack-dot", style: `background:${x.c}` }), `${x.k} `, h("span", { class: "hc-value" }, fmt(x.v))))));
  };
  // A bar per area, in the fixed order of the lists so days compare at a glance.
  const drawChart = (cur: Partial<Record<TimeArea, number>>, total: number) => {
    if (!total) { hoursChart.replaceChildren(); hoursChart.hidden = true; return; }
    hoursChart.hidden = false;
    const rest = Math.max(0, 24 - total);
    const rows: [string, number, boolean][] = TIME_AREAS.map((a) => [a, cur[a] ?? 0, false]);
    if (rest >= 0.5) rows.push(["Not filled in", rest, true]);
    const max = Math.max(...rows.map((r) => r[1]), 1);
    const fmt = (n: number) => `${Math.round(n * 10) / 10} h`;
    hoursChart.setAttribute("aria-label", "Hours of the day: " + rows.map(([a, n]) => `${a} ${fmt(n)}`).join(", "));
    hoursChart.replaceChildren(h("div", { class: "hc-title" }, "How the day was spent"), ...rows.map(([a, n, isRest]) => {
      const tip = `${a}: ${fmt(n)}, ${Math.round((n / 24) * 100)}% of the day`;
      return h("div", { class: "hc-row" + (isRest ? " rest" : ""), title: tip },
        h("span", { class: "hc-name" }, a),
        h("span", { class: "hc-track" }, n > 0 ? h("span", { class: "hc-bar", style: `width:${(n / max) * 100}%` }) : ""),
        h("span", { class: "hc-value" }, n > 0 ? fmt(n) : "–"));
    }));
  };
  const drawHours = () => {
    const cur = draft.hours ?? {};
    const total = TIME_AREAS.reduce((sum, a) => sum + (cur[a] ?? 0), 0);
    drawChart(cur, total);
    hoursTotal.textContent = Object.keys(cur).length ? `Total ${Math.round(total * 10) / 10} h${total > 24.5 ? ", more than a day: check the numbers" : ""}` : "";
    hoursBox.replaceChildren(...TIME_AREAS.map((a: TimeArea) => {
      const v = cur[a];
      const values = Array.from({ length: 25 }, (_, i) => i);
      if (v !== undefined && !values.includes(v)) values.push(v);
      values.sort((x, y) => x - y);
      const sel = h("select", { "aria-label": `Hours of ${a}` },
        h("option", { value: "" }, "–"),
        ...values.map((n) => h("option", { value: String(n), selected: v === n }, `${n} h`)));
      if (v === undefined) sel.value = "";
      sel.addEventListener("change", () => {
        const next = { ...(draft.hours ?? {}) };
        if (sel.value === "") delete next[a]; else next[a] = Number(sel.value);
        draft.hours = Object.keys(next).length ? next : undefined;
        touch(); drawHours();
      });
      return h("label", { class: "hours-cell" }, h("span", {}, a), sel);
    }));
  };
  const drawTimeUse = () => {
    const t = parseTimeUse(draft.timeUse);
    const input = h("textarea", {
      rows: 2,
      class: "mono prompt",
      placeholder: "Type or paste the day's time use line here.",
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
      if (target === date) { const hrs = hoursFromLine(line); if (hrs) { draft.hours = hrs; drawHours(); } }
      preview.textContent = `Will be saved to ${target === date ? "this day" : prettyDate(target)}: ${describeTimeUse(p)}${analysis ? ", with the analysis" : ""}.`;
      touch();
    });
    // Once the day has a time use line, the same button brings in a newer version of it.
    const label = draft.timeUse ? "Update time audit" : "Import time audit";
    const check = h("button", { class: "primary", onclick: async (ev: Event) => {
      const b = ev.currentTarget as HTMLButtonElement;
      b.disabled = true; b.textContent = draft.timeUse ? "Updating…" : "Importing…";
      try { await resync(); } finally { if (b.isConnected) { b.disabled = false; b.textContent = label; } }
    } }, label);
    const format = h("div", { class: "line-format" },
      h("p", { class: "hint block" }, "Paste the first line of your tracking file, and the rest of the file below it if you want its analysis kept too. A line looks like this:"),
      h("p", { class: "mono example-line" }, "2026-12-12 | day 24h | Sleep 8h, Work 9h, Exercise 1h, Hobbies 2h, Logistics 3h, Other 1h"),
      h("p", { class: "hint block" }, "The date, the length of the day, then the time in each area, separated by commas. Amounts can be hours (6.5h), minutes (45min) or percentages of the day (30%). Areas are sorted into the hour lists above by name. ",
        h("button", { class: "link inline", type: "button", onclick: () => openSettings() }, "More in Settings")));
    drawHours();
    drawScreen(t?.screen);
    tuBox.replaceChildren(
      h("div", { class: "field" }, h("label", {}, "Hours of the day", h("span", { class: "hint" }, "filled in when you import or paste a line")), hoursBox, hoursTotal),
      draft.timeUseAnalysis ? h("details", { class: "analysis" }, h("summary", {}, "Time use analysis for this day"), markdownBlock(draft.timeUseAnalysis, "analysis-text")) : "",
      h("details", { class: "analysis" }, h("summary", {}, "Paste a line by hand instead"), format, input, preview),
      h("div", { class: "row-end" }, check),
      hoursChart,
      screenChart,
    );
  };

  const journal = h("textarea", { rows: 8, placeholder: "Anything on your mind. Big changes you write about here can become life events." });
  journal.value = draft.journal ?? "";
  journal.addEventListener("input", () => { draft.journal = journal.value || undefined; touch(); });

  // Habits: one toggle per habit. Saving the evening with none ticked records "none done".
  const habits = activeHabits(app.log);
  const habitsField = () => {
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
    return h("div", { class: "field" },
      h("label", {}, "Habits", h("span", { class: "hint" }, habits.length ? "tick what you did today" : ""),
        h("button", { class: "link inline", type: "button", onclick: () => app.go("settings") }, habits.length ? "Edit" : "Add habits in Settings")),
      habits.length ? box : "");
  };

  const saveBtn = h("button", { class: "primary", onclick: async () => {
    const now = new Date().toISOString();
    if (habits.length && draft.habits === undefined && (hasAny(draft, EVENING_KEYS) || draft.eveningAt)) draft.habits = [];
    if (hasAny(draft, MORNING_KEYS) && !draft.morningAt) draft.morningAt = now;
    if ((hasAny(draft, EVENING_KEYS) || draft.activities.length || draft.tags.length) && !draft.eveningAt) draft.eveningAt = now;
    let newThought = false;
    if (date >= addDays(todayISO(), -1) && !draft.thoughtId && (draft.morningAt || draft.eveningAt)) {
      draft.thoughtId = pickThought(app.log).id;
      newThought = true;
    }
    if (pendingTimeUse?.date === date) {
      draft.timeUse = pendingTimeUse.line;
      if (pendingTimeUse.analysis) draft.timeUseAnalysis = pendingTimeUse.analysis;
      pendingTimeUse = undefined;
    }
    const nothing = !draft.morningAt && !draft.eveningAt && !draft.timeUse && !draft.hours;
    if (nothing && !pendingTimeUse) return toast("Fill in at least one thing before saving.", "error");
    draft.updatedAt = now;
    const i = app.log.entries.findIndex((e) => e.date === date);
    // If the other device saved this day since the page opened, keep its answers too.
    const saving = i >= 0 && JSON.stringify(app.log.entries[i]) !== original ? mergeEntry(original ? JSON.parse(original) : undefined, draft, app.log.entries[i]) : draft;
    if (!nothing) { if (i >= 0) app.log.entries[i] = saving; else app.log.entries.push(saving); }
    if (pendingTimeUse) {
      const p = pendingTimeUse;
      const t = app.log.entries.find((e) => e.date === p.date);
      const hrs = hoursFromLine(p.line);
      if (t) { t.timeUse = p.line; if (p.analysis) t.timeUseAnalysis = p.analysis; if (hrs) t.hours = hrs; t.updatedAt = now; }
      else app.log.entries.push({ date: p.date, timeUse: p.line, timeUseAnalysis: p.analysis, hours: hrs, activities: [], tags: [], updatedAt: now });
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
  const lates = [lateNote(date, existing?.morningAt, "Morning"),
    existing ? lateNote(date, existing.eveningAt, "Evening", eveningDaysLate(existing, app.log.entries)) : undefined].filter(Boolean) as string[];
  // After midnight, until today's morning part is written, the day before is still going:
  // offer its evening part if it isn't written yet.
  const yesterday = addDays(todayISO(), -1);
  const yEntry = app.log.entries.find((e) => e.date === yesterday);
  const stillYesterday = date === todayISO() && !existing?.morningAt && !yEntry?.eveningAt && !dirty;

  page.append(
    h("div", { class: "day-head" },
      h("button", { class: "icon", "aria-label": "Previous day", onclick: () => goTo(addDays(date, -1)) }, "‹"),
      h("div", {}, h("h1", {}, date === todayISO() ? "Today" : prettyDate(date, true)), date === todayISO() ? h("p", { class: "muted" }, prettyDate(date, true)) : null),
      h("button", { class: "icon", "aria-label": "Next day", disabled: date >= todayISO(), onclick: () => goTo(addDays(date, 1)) }, "›"),
      picker,
    ),
    stillYesterday && (yEntry !== undefined || new Date().getHours() < 12) ? h("div", { class: "notice" },
      `Still ${new Date(yesterday + "T12:00:00").toLocaleDateString(undefined, { weekday: "long" })} for you? Its evening part isn't written yet, and a day lasts until the next morning part.`,
      h("button", { class: "link inline", onclick: () => app.go("today", yesterday) }, "Write that evening")) : "",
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
      h("h2", {}, "Time use"),
      h("p", { class: "hint block" }, "How the day's hours were spent. Choose them by hand, or import your time audit and they fill in by themselves. ",
        h("button", { class: "link inline", type: "button", onclick: () => openSettings() }, "How importing works")),
      tuBox,
    ),
    !ppl.partner && !ppl.friends && !ppl.family ? "" : h("section", { class: "card" },
      h("h2", {}, "People"),
      ...(ppl.partner ? personPair("partnerTime", "partner", `Time with my ${pw}`, `With my ${pw}, things felt…`, `Relationship with ${pw}`, PARTNER) : []),
      ...(ppl.friends ? personPair("friendsTime", "friends", "Time with friends", "With friends, things felt…", "Relationships with friends", FRIENDS) : []),
      ...(ppl.family ? personPair("familyTime", "family", "Time with my family", "With my family, things felt…", "Relationships with family", FAMILY) : []),
    ),
    h("section", { class: "card" },
      h("h2", {}, "What happened"),
      field("Hobbies and activities", "press Enter after each", tagInput({ value: draft.activities, ...knownTags(app, "activities"), placeholder: "climbing, guitar, reading", onChange: (v) => { draft.activities = v; touch(); } })),
      field("High point", null, text("highPoint", "The best moment of the day")),
      field("Low point", null, text("lowPoint", "The hardest moment of the day")),
      field("Other tags", "anything that might matter", tagInput({ value: draft.tags, ...knownTags(app, "tags"), placeholder: "sick, travel, deadline, alcohol", onChange: (v) => { draft.tags = v; touch(); } })),
      habitsField(),
    ),
    h("section", { class: "card" }, h("h2", {}, "Journal"), journal),
    h("div", { class: "save-bar" }, status, thoughtLink, h("div", { class: "spacer" }), delBtn, saveBtn),
  );

  // Settings, at the time use section. Asks first if there are unsaved answers.
  async function openSettings() {
    if (dirty && !(await confirmBox("You have unsaved changes. Leave this day anyway?", "Leave", "Stay"))) return;
    app.go("settings", "time-use");
  }

  // The folder or file is read only when you press Import or Update, never by itself.
  let syncing = false;
  // While importing, the app must not reload the log when it comes back to the front (the
  // phone's file picker sends it to the back): that would redraw this page mid-import.
  app.pageDirty = () => dirty || syncing;
  /** After an import: show the day's new time use, keeping any unsaved answers. */
  const showImported = () => {
    if (!page.isConnected) return;
    if (!dirty) { app.go("today", date); return; }
    const e = app.log.entries.find((x) => x.date === date);
    if (e) { draft.timeUse = e.timeUse; draft.timeUseAnalysis = e.timeUseAnalysis; draft.hours = e.hours; }
    drawTimeUse();
  };
  async function resync() {
    if (syncing || !page.isConnected) return;
    syncing = true;
    try {
      if (isPhoneApp) {
        // Pick a day's file, then offer the day before, whose file the evening run rewrites
        // as a finished day. Both are copied in together and saved once, so the answer to
        // the second question can never undo the first file. For each day the newest file wins.
        const pick = async () => {
          try { return await pickTimeUseFiles(); } catch (e) { toast(String(e instanceof Error ? e.message : e), "error"); return undefined; }
        };
        const first = await pick();
        if (!first) return;
        const files: TimeUseFile[] = [...first.files];
        if (first.dates.length) {
          const before = addDays(first.dates[0], -1);
          if (await confirmBox(`Update ${prettyDate(before)} too? Choose the file for that day so it gets its finished numbers.`, "Choose file", "Not now")) {
            const second = await pick();
            if (second) files.push(...second.files);
          }
        }
        const n = applyFiles(app.log, files);
        if (n) await app.persist();
        toast(n ? `${n} days updated` : "Nothing new in that file");
        if (n) showImported();
        return;
      }
      if (!timeUseFolder(app.handle)) {
        // No folder linked yet: point to Settings, where it is explained and chosen.
        if (await confirmBox("No time audit folder is linked yet. In Settings you can read how importing works and choose the folder that holds your daily files. You can also paste a line by hand.", "Open Settings", "Not now")) openSettings();
        return;
      }
      const n = await syncTimeUse(app.log, app.handle);
      if (n) await app.persist();
      toast(lastRead?.error ? "Could not read the folder. Check it in Settings." : n ? `${n} items updated from the folder` : "Nothing new in the folder yet", lastRead?.error ? "error" : "ok");
      if (n) showImported();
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
