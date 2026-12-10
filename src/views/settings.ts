import type { App } from "../main";
import { peopleForm } from "./people";
import { habitsEditor } from "./habits";
import { isDesktop, isPhoneApp, isTauri } from "../storage";
import { allCategories, setExerciseCategory } from "../timeuse";
import { lastRead, pickFolder, setTimeUseFolder, syncTimeUse, timeUseFolder } from "../timeusefolder";
import { h, toast } from "../ui";
import { Part, reminderTimes, setReminderTimes, testNotification } from "../reminders";

export function settingsView(page: HTMLElement, app: App) {
  const folder = timeUseFolder(app.handle);
  const status = h("p", { class: "muted" });
  const showStatus = () => {
    if (!folder) { status.textContent = "Not linked. You can still paste the line each morning, or leave time use out."; return; }
    if (!lastRead) { status.textContent = "Not read yet."; return; }
    status.textContent = lastRead.error
      ? `Could not read the folder: ${lastRead.error}`
      : `Last read ${lastRead.at.toLocaleTimeString()}: ${lastRead.files} files, ${lastRead.days} days, ${lastRead.reviews} reviews, ${lastRead.changed} updated.`;
  };
  showStatus();

  const readNow = async () => {
    const n = await syncTimeUse(app.log, app.handle);
    if (n) await app.persist();
    showStatus();
    toast(lastRead?.error ? "Could not read the folder" : n ? `${n} items updated from the folder` : "Everything is up to date", lastRead?.error ? "error" : "ok");
  };

  // Which time use category counts as exercise.
  const cats = allCategories(app.log.entries.map((e) => e.timeUse));
  const current = app.log.settings?.exerciseCategory;
  const exSel = h("select", {},
    h("option", { value: "" }, "Guess from the name (Physical, Sport, Gym, Exercise)"),
    ...[...new Set([...(current ? [current] : []), ...cats])].map((c) => h("option", { value: c, selected: c === current }, c)));
  exSel.addEventListener("change", async () => {
    app.log.settings = { ...(app.log.settings ?? {}), exerciseCategory: exSel.value || undefined };
    setExerciseCategory(exSel.value || undefined);
    await app.persist();
    toast("Saved");
  });

  // Daily reminders, kept per device.
  const times = reminderTimes();
  const reminderRow = (part: Part, label: string, fallback: string) => {
    const on = h("input", { type: "checkbox", id: `rem-${part}`, checked: !!times[part] });
    const time = h("input", { type: "time", value: times[part] ?? fallback, disabled: !times[part], class: "short" });
    const apply = async () => {
      time.disabled = !on.checked;
      const next = { ...reminderTimes(), [part]: on.checked && time.value ? time.value : undefined };
      try {
        if (await setReminderTimes(next)) toast(on.checked ? `${label} reminder at ${time.value}` : `${label} reminder off`);
        else toast("Notifications are not allowed for The Beige Log. Turn them on in the phone's settings.", "error");
      } catch (e) { toast(String(e instanceof Error ? e.message : e), "error"); }
    };
    on.addEventListener("change", apply);
    time.addEventListener("change", apply);
    return h("div", { class: "reminder-row" }, h("label", { class: "check", for: `rem-${part}` }, on, ` ${label}`), time);
  };

  page.append(
    h("h1", {}, "Settings"),
    h("section", { class: "card" },
      h("h2", {}, "Reminders"),
      h("p", { class: "muted" }, "A notification each day to fill in the morning and the evening parts. These are set for this device only, so the phone and the computer can differ."),
      reminderRow("morning", "Morning", "08:30"),
      reminderRow("evening", "Evening", "21:30"),
      isTauri ? h("div", { class: "row-start" }, h("button", { class: "small", onclick: async () => {
        try {
          if (!(await testNotification())) toast("Notifications are not allowed for The Beige Log. Turn them on in the phone's settings.", "error");
        } catch (e) { toast(String(e instanceof Error ? e.message : e), "error"); }
      } }, "Send a test notification")) : "",
      h("p", { class: "fine" }, isPhoneApp
        ? "The phone shows them every day at that time, even when the app is closed. If none arrive, check that the phone's battery saver doesn't restrict The Beige Log (Settings, Apps, The Beige Log, Battery: Unrestricted)."
        : isTauri ? "The computer shows them while the app is open (minimised is fine), and only if that part of today isn't written yet."
        : "Reminders work in the phone and computer apps."),
    ),
    h("section", { class: "card" },
      h("h2", {}, "Habits"),
      h("p", { class: "muted" }, "Good and bad habits to tick each day on the Today page."),
      habitsEditor(app),
    ),
    h("section", { class: "card" },
      h("h2", {}, "People"),
      h("p", { class: "muted" }, "Who the evening questions ask about. Change it when life changes, for example after a break-up or when you start dating someone."),
      peopleForm(app, () => toast("Saved")),
    ),
    h("section", { class: "card" },
      h("h2", {}, "Time use from Google Drive"),
      h("p", {}, "Optional. If you use the time use audit skill, it saves one file per day in a Google Drive folder. Choose that folder here (on this computer it is inside your Google Drive folder, for example ", h("code", {}, "G:\\My Drive\\Main folder\\Work, Docs and Life\\Health\\The Beige Log\\Beige Log Time Audit"), ") and press Update time audit on the Today page after running the skill. The app then fills in each day's time use and analysis, and the weekly reviews. It only reads the folder when you press that button (or Read now here)."),
      h("p", { class: "muted" }, "The app only reads the folder and never changes it. Without a folder, everything else works the same: paste the line by hand, or skip time use."),
      h("div", { class: "field" }, h("label", {}, "Folder"), h("div", { class: "path" }, folder ?? "None")),
      status,
      h("div", { class: "row-start" },
        h("button", { onclick: async () => {
          try {
            const dir = await pickFolder();
            if (!dir) return;
            setTimeUseFolder(app.handle, dir);
            await readNow();
            app.go("settings");
          } catch (e) { toast((e as Error).message, "error"); }
        }, disabled: !isDesktop }, folder ? "Choose another folder" : "Choose folder"),
        folder ? h("button", { onclick: readNow }, "Read now") : "",
        folder ? h("button", { class: "quiet danger", onclick: () => { setTimeUseFolder(app.handle, undefined); app.go("settings"); } }, "Stop using the folder") : "",
      ),
      isPhoneApp ? h("p", { class: "fine" }, "The phone app doesn't read the folder. The computer app reads it, and the days it fills in reach the phone through the shared log. On the phone you can paste the skill's answer on the Today page.")
        : !isDesktop ? h("p", { class: "fine" }, "Reading a folder only works in the desktop app.") : "",
    ),
    h("section", { class: "card" },
      h("h2", {}, "Exercise"),
      h("p", { class: "muted" }, "Which time use category counts as exercise. The exercise minutes on each day and in the insights come from it."),
      h("div", { class: "field" }, h("label", {}, "Exercise category"), exSel),
      cats.length === 0 ? h("p", { class: "fine" }, "Categories appear here once a time use line has been saved.") : "",
    ),
  );
}
