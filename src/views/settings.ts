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
    if (!folder) { status.textContent = "No folder chosen. You can still type or paste the line by hand, or leave time use out."; return; }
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
    h("option", { value: "" }, "Find it by name (Exercise, Sport, Gym, Physical)"),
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
      h("p", { class: "muted" }, "Habits you want to keep track of, ticked each day on the Today page."),
      habitsEditor(app),
    ),
    h("section", { class: "card" },
      h("h2", {}, "People"),
      h("p", { class: "muted" }, "Who the evening questions ask about. Change it when life changes, for example after a break-up or when you start dating someone."),
      peopleForm(app, () => toast("Saved"), true),
    ),
    h("section", { class: "card" },
      h("h2", {}, "Time use tracking"),
      h("p", {}, "Optional. The Time use card on the Today page takes one line per day saying how the day's time was spent: the date, the length of the day, the share of the day in each area of life, and how much of it was with your partner, friends or family. For example:"),
      h("p", { class: "mono example-line" }, "2026-12-12 | day 24h | Sleep 33%, Work 35%, Exercise 5%, Hobbies 12%, Chores 10% | with partner 10%, friends 5%, family 0% | unlogged 5%"),
      h("p", { class: "muted" }, "Areas can have any names. Amounts can be percentages of the day, hours (6.5h) or minutes (45min). Type the line by hand, or keep it in a tracking file made by any tool you like: a plain text file (.md or .txt) per day, named YYYY-MM-DD.md, whose first line is that line and whose other lines are an optional note or analysis for the day."),
      isPhoneApp
        ? h("p", {}, "On the phone, press Import time audit on the Today page and pick the day's file (or several days' files) wherever you keep them, for example in Google Drive. The app copies what they hold into your log.")
        : h("p", {}, "On the computer, choose the folder that holds those files here (for example a folder inside your Google Drive folder), and press Import time audit on the Today page. The app reads the folder only when you press that button (or Read now here), and never changes it."),
      isPhoneApp ? "" : h("div", { class: "field" }, h("label", {}, "Folder"), h("div", { class: "path" }, folder ?? "None")),
      isPhoneApp ? "" : status,
      isPhoneApp ? "" : h("div", { class: "row-start" },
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
      !isTauri ? h("p", { class: "fine" }, "Importing files only works in the computer and phone apps.") : "",
      h("div", { class: "field exercise-field" },
        h("label", {}, "Which area counts as exercise"),
        h("p", { class: "hint block" }, "Exercise minutes come from the time use line. By default the app finds the area by its name (Exercise, Sport, Gym or Physical). Pick one here only if yours is called something else."),
        exSel),
    ),
  );
}
