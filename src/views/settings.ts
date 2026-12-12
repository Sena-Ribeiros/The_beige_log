import type { App } from "../main";
import { peopleForm } from "./people";
import { habitsEditor } from "./habits";
import { isDesktop, isPhoneApp, isTauri } from "../storage";
import { lastRead, pickFolder, setTimeUseFolder, syncTimeUse, timeUseFolder } from "../timeusefolder";
import { h, toast } from "../ui";
import { Part, reminderTimes, setReminderTimes, testNotification } from "../reminders";

export function settingsView(page: HTMLElement, app: App, arg?: string) {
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

  if (arg === "time-use") setTimeout(() => document.getElementById("time-use-settings")?.scrollIntoView({ block: "start" }), 0);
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
    h("section", { class: "card", id: "time-use-settings" },
      h("h2", {}, "Time use tracking"),
      h("p", {}, "Optional. The Time use card on the Today page keeps the day's hours in seven areas (Sleep, Exercise, Hobbies, Logistics, Work, Other projects and Other), and every analysis uses those. You can choose them by hand, or import them from your time audit: a plain text file (.md or .txt) per day, named YYYY-MM-DD.md, made by any tracking tool you like."),
      h("h3", {}, "What a file looks like"),
      h("p", { class: "muted" }, "The first line is the day's time use line. Everything after it is an optional analysis of the day, shown on the Today page (Markdown such as **bold** is shown formatted). A line looks like this:"),
      h("p", { class: "mono example-line" }, "2026-12-12 | day 24h | Sleep 8h, Work 9h, Exercise 1h, Hobbies 2h, Logistics 3h, Other 1h"),
      h("p", { class: "muted" }, "The date, the length of the day, then the time in each area, separated by commas. Amounts can be hours (6.5h), minutes (45min) or percentages of the day (30%). A line's own areas are sorted into the seven by name: names with sleep go to Sleep; exercise, physical, sport, gym, workout, run, climb or yoga to Exercise; hobby, art, music, reading or learning to Hobbies; logistics, chores, errands, home, cooking, cleaning or commute to Logistics; project to Other projects; work, job, PhD or study to Work; anything else to Other. Time with people is not part of the line: it is asked on the People card."),
      h("h3", {}, "Importing"),
      isPhoneApp
        ? h("p", {}, "On the phone, press Import time audit on the Today page and pick the day's file wherever you keep it, for example in Google Drive. The app then offers to update the day before too. Once a day has its time use, the button reads Update time audit, so you can bring in a newer file later in the day.")
        : h("p", {}, "On the computer, choose the folder that holds those files (for example a folder inside your Google Drive folder), then press Import time audit on the Today page. The app reads the folder only when you press that button (it reads Update time audit once the day has its time use) or Read now here, and never changes it. If your files move, choose the new folder here."),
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
    ),
  );
}
