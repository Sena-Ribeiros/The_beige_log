import { BeigeLog, setPeople } from "./model";
import { askPeople } from "./views/people";
import { showReportDialog } from "./report";
import { LogHandle, createNew, displayPath, forgetRecent, isTauri, openPath, pickAndOpen, recentFiles, refresh, save } from "./storage";
import { demoLog } from "./demo";
import { h, showModal, toast } from "./ui";
import { todayView } from "./views/today";
import { journalView } from "./views/journal";
import { insightsView } from "./views/insights";
import { eventsView } from "./views/events";
import { checkinView } from "./views/checkin";
import { calendarView } from "./views/calendar";
import { weeksView } from "./views/weeks";
import { settingsView } from "./views/settings";
import { setExerciseCategory } from "./timeuse";
import { refreshReminders, startReminders } from "./reminders";

export interface App {
  log: BeigeLog;
  handle: LogHandle;
  persist: () => Promise<void>;
  go: (tab: Tab, arg?: string) => void;
  /** Set by a page with a form, so changes from the other device don't wipe unsaved answers. */
  pageDirty?: () => boolean;
}

export type Tab = "today" | "journal" | "weeks" | "calendar" | "insights" | "events" | "checkin" | "settings";
const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "journal", label: "Journal" },
  { id: "weeks", label: "Weeks" },
  { id: "calendar", label: "Calendar" },
  { id: "insights", label: "Insights" },
  { id: "events", label: "Life events" },
  { id: "checkin", label: "Check-in" },
];

// On a phone the four main pages sit in a bar at the bottom, and the rest under More.
const PHONE_TABS: Tab[] = ["today", "journal", "weeks", "insights"];

const root = document.getElementById("app")!;
let app: App | undefined;
let current: { tab: Tab; arg?: string } = { tab: "today" };

function open(handle: LogHandle, log: BeigeLog) {
  app = {
    log,
    handle,
    persist: async () => {
      try {
        const merged = await save(handle, log);
        refreshReminders();
        if (merged) {
          toast("Also brought in what your other device saved");
          // Let the page finish its own save steps first, then redraw with everything.
          const was = current;
          setTimeout(() => { if (app?.log === log && current === was) render(was.tab, was.arg); }, 0);
        }
      } catch (e) {
        toast("Could not save: " + (e as Error).message, "error");
        throw e;
      }
    },
    go: (tab, arg) => render(tab, arg),
  };
  setExerciseCategory(log.settings?.exerciseCategory);
  setPeople(log.settings?.people);
  refreshReminders();
  render("today"); // the Today page reads the linked time use folder, if there is one
}


async function attempt(fn: () => Promise<{ handle: LogHandle; log: BeigeLog } | null>) {
  try {
    const r = await fn();
    if (r) open(r.handle, r.log);
  } catch (e) {
    if ((e as Error).name === "AbortError") return; // user closed the picker
    toast((e as Error).message, "error");
  }
}

function welcome() {
  const recents = isTauri ? recentFiles() : [];
  root.replaceChildren(
    h("main", { class: "welcome" },
      h("div", { class: "welcome-card" },
        h("div", { class: "brand-mark", "aria-hidden": "true" }),
        h("h1", {}, "The Beige Log"),
        h("p", { class: "lede" }, "A quiet place to log your days and see how life and mood move together. Mostly, things are beige."),
        h("div", { class: "welcome-actions" },
          h("button", { class: "primary", onclick: async () => {
            await attempt(createNew);
            // A brand new log asks who it should ask about.
            if (app && !app.log.entries.length && !app.log.settings?.people) {
              const a = app;
              a.log.settings = { ...(a.log.settings ?? {}), people: { partner: null, friends: true, family: true } };
              setPeople(a.log.settings.people);
              await a.persist();
              render("today");
              askPeople(a, () => render("today"));
            }
          } }, "Create a new log"),
          h("button", { onclick: () => attempt(pickAndOpen) }, "Open a log"),
        ),
        recents.length > 0 && h("div", { class: "recents" },
          h("h2", {}, "Recent logs"),
          ...recents.map((r) => h("div", { class: "recent" },
            h("button", { class: "link", title: displayPath(r.path), onclick: () => attempt(() => openPath(r.path, r.name)) },
              h("strong", {}, r.name), h("span", { class: "muted" }, displayPath(r.path))),
            h("button", { class: "icon", "aria-label": `Remove ${r.name} from this list`, title: "Remove from list (the file is not deleted)", onclick: () => { forgetRecent(r.path); welcome(); } }, "×"),
          )),
        ),
        h("p", { class: "fine" },
          "Each log is one file that you keep wherever you like, for example in your Google Drive folder. Nothing is sent anywhere. ",
          h("button", { class: "link inline", onclick: () => open({ name: "Demo log (made-up data, not saved)", demo: true }, demoLog()) }, "Try it with made-up data"),
        ),
      ),
    ),
  );
}

/** A small calendar drawing for the phone's top bar. */
function calendarIcon(): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "22");
  svg.setAttribute("height", "22");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/>'
    + '<path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>'
    + '<circle cx="8.5" cy="14.5" r="1.2" fill="currentColor"/><circle cx="12" cy="14.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="14.5" r="1.2" fill="currentColor"/>';
  return svg;
}

/** The phone's More menu: the other pages and the log actions. */
function moreMenu(a: App, tab: Tab) {
  let close = () => {};
  const item = (label: string, on: boolean, fn: () => void) =>
    h("button", { class: on ? "more-item on" : "more-item", onclick: () => { close(); fn(); } }, label);
  close = showModal("More", "more-menu", [
    h("h2", {}, "More"),
    ...TABS.map((t) => item(t.label, t.id === tab, () => render(t.id))),
    item("Settings", tab === "settings", () => render("settings")),
    item("Export report", false, () => showReportDialog(a)),
    item("Switch log", false, () => { app = undefined; welcome(); }),
    h("p", { class: "fine" }, "Open log: ", a.handle.name),
  ]);
}

function render(tab: Tab, arg?: string) {
  if (!app) return welcome();
  const a = app;
  a.pageDirty = undefined;
  current = { tab, arg };
  const nav = h("nav", { class: "tabs" },
    ...TABS.map((t) => h("button", { class: t.id === tab ? "tab on" : "tab", onclick: () => render(t.id) }, t.label)));
  const inMore = !PHONE_TABS.includes(tab);
  const bottom = h("nav", { class: "bottom-tabs", "aria-label": "Pages" },
    ...PHONE_TABS.map((id) => h("button", { class: id === tab ? "on" : "", onclick: () => render(id) }, TABS.find((t) => t.id === id)!.label)),
    h("button", { class: inMore ? "on" : "", onclick: () => moreMenu(a, tab) }, "More"));
  const header = h("header", { class: "top" },
    h("div", { class: "brand" }, h("span", { class: "brand-dot", "aria-hidden": "true" }), "The Beige Log"),
    nav,
    h("div", { class: "file" },
      a.handle.demo ? h("span", { class: "file-name demo", title: a.handle.name }, "Demo") : "",
      h("button", { class: tab === "calendar" ? "icon cal-button on" : "icon cal-button", "aria-label": "Calendar", title: "Calendar", onclick: () => render("calendar") }, calendarIcon()),
      h("button", { class: "small", title: "A report of your log to give to a psychologist or doctor", onclick: () => showReportDialog(a) }, "Export report"),
      h("button", { class: tab === "settings" ? "small on" : "small", onclick: () => render("settings") }, "Settings"),
      h("button", { class: "small", title: `Open log: ${a.handle.path ?? a.handle.name}`, onclick: () => { app = undefined; welcome(); } }, "Switch log"),
    ),
  );
  const body = h("main", { class: "page" });
  root.replaceChildren(header, body, bottom);
  const views = { today: todayView, journal: journalView, weeks: weeksView, calendar: calendarView, insights: insightsView, events: eventsView, checkin: checkinView, settings: settingsView };
  views[tab](body, a, arg);
  window.scrollTo(0, 0);
}

// Keyboard: Ctrl+1..7 switches tabs.
window.addEventListener("keydown", (e) => {
  if (!app || !(e.ctrlKey || e.metaKey)) return;
  const i = Number(e.key) - 1;
  if (i >= 0 && i < TABS.length) { e.preventDefault(); render(TABS[i].id); }
});

// When the app comes back to the front (the phone woke up, or you switched back to the
// window), read the file again so what the other device saved shows up.
let checking = false;
async function bringInOtherDevice() {
  if (!app || checking || document.visibilityState !== "visible") return;
  const a = app;
  // Never redraw over unsaved answers (pages with forms); saving merges anyway.
  if (a.pageDirty?.() || ["checkin", "events", "settings"].includes(current.tab)) return;
  checking = true;
  try {
    if (await refresh(a.handle, a.log) && app === a && !document.querySelector(".modal-back") && !a.pageDirty?.()) {
      render(current.tab, current.arg);
      toast("Updated with what your other device saved");
    }
  } catch (e) {
    toast((e as Error).message, "error");
  } finally {
    checking = false;
  }
}
document.addEventListener("visibilitychange", bringInOtherDevice);
window.addEventListener("focus", bringInOtherDevice);

startReminders(() => app?.log);

// Reopen the most recent log on start, like Obsidian reopens the last vault.
(async () => {
  const last = isTauri ? recentFiles()[0] : undefined;
  if (last) {
    try {
      const r = await openPath(last.path, last.name);
      return open(r.handle, r.log);
    } catch {
      toast(`Couldn't reopen ${last.name}. It may have been moved.`, "error");
    }
  }
  if (new URLSearchParams(location.search).has("demo")) return open({ name: "Demo log (made-up data, not saved)", demo: true }, demoLog());
  welcome();
})();

