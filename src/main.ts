import { BeigeLog, setPeople } from "./model";
import { askPeople } from "./views/people";
import { showReportDialog } from "./report";
import { LogHandle, createNew, forgetRecent, isDesktop, openPath, pickAndOpen, recentFiles, save } from "./storage";
import { demoLog } from "./demo";
import { h, toast } from "./ui";
import { todayView } from "./views/today";
import { journalView } from "./views/journal";
import { insightsView } from "./views/insights";
import { eventsView } from "./views/events";
import { checkinView } from "./views/checkin";
import { calendarView } from "./views/calendar";
import { weeksView } from "./views/weeks";
import { settingsView } from "./views/settings";
import { setExerciseCategory } from "./timeuse";

export interface App {
  log: BeigeLog;
  handle: LogHandle;
  persist: () => Promise<void>;
  go: (tab: Tab, arg?: string) => void;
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

const root = document.getElementById("app")!;
let app: App | undefined;

function open(handle: LogHandle, log: BeigeLog) {
  app = {
    log,
    handle,
    persist: async () => {
      try {
        await save(handle, log);
      } catch (e) {
        toast("Could not save: " + (e as Error).message, "error");
        throw e;
      }
    },
    go: (tab, arg) => render(tab, arg),
  };
  setExerciseCategory(log.settings?.exerciseCategory);
  setPeople(log.settings?.people);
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
  const recents = isDesktop ? recentFiles() : [];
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
            h("button", { class: "link", title: r.path, onclick: () => attempt(() => openPath(r.path)) },
              h("strong", {}, r.name), h("span", { class: "muted" }, r.path)),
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

function render(tab: Tab, arg?: string) {
  if (!app) return welcome();
  const a = app;
  const nav = h("nav", { class: "tabs" },
    ...TABS.map((t) => h("button", { class: t.id === tab ? "tab on" : "tab", onclick: () => render(t.id) }, t.label)));
  const header = h("header", { class: "top" },
    h("div", { class: "brand" }, h("span", { class: "brand-dot", "aria-hidden": "true" }), "The Beige Log"),
    nav,
    h("div", { class: "file" },
      a.handle.demo ? h("span", { class: "file-name demo", title: a.handle.name }, "Demo") : "",
      h("button", { class: "small", title: "A report of your log to give to a psychologist or doctor", onclick: () => showReportDialog(a) }, "Export report"),
      h("button", { class: tab === "settings" ? "small on" : "small", onclick: () => render("settings") }, "Settings"),
      h("button", { class: "small", title: `Open log: ${a.handle.path ?? a.handle.name}`, onclick: () => { app = undefined; welcome(); } }, "Switch log"),
    ),
  );
  const body = h("main", { class: "page" });
  root.replaceChildren(header, body);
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

// Reopen the most recent log on start, like Obsidian reopens the last vault.
(async () => {
  const last = isDesktop ? recentFiles()[0] : undefined;
  if (last) {
    try {
      const r = await openPath(last.path);
      return open(r.handle, r.log);
    } catch {
      toast(`Couldn't reopen ${last.name}. It may have been moved.`, "error");
    }
  }
  if (new URLSearchParams(location.search).has("demo")) return open({ name: "Demo log (made-up data, not saved)", demo: true }, demoLog());
  welcome();
})();

