// Daily reminders for the morning and evening parts.
// The hours are chosen in Settings and kept per device (the phone and the computer
// can have different ones, or none).
// On the phone, Android shows them at the chosen time every day, even when the app
// is closed. On the computer, Windows shows them while the app is open (it can be
// minimised), and only if that part of today hasn't been written yet.

import { BeigeLog, todayISO } from "./model";
import { isPhoneApp, isTauri } from "./storage";

export type Part = "morning" | "evening";
export interface ReminderTimes { morning?: string; evening?: string } // "HH:MM", or missing for none

const KEY = "beige-log.reminders";
const IDS: Record<Part, number> = { morning: 101, evening: 102 };
const TEXT: Record<Part, { title: string; body: string }> = {
  morning: { title: "Good morning", body: "How did you wake up? The morning part of The Beige Log takes a minute." },
  evening: { title: "How was your day?", body: "Time for the evening part of The Beige Log." },
};

export function reminderTimes(): ReminderTimes {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
}

const notif = () => import("@tauri-apps/plugin-notification");

/** Asks for permission to show notifications if needed. Returns false if refused. */
async function allowed(): Promise<boolean> {
  const n = await notif();
  if (await n.isPermissionGranted()) return true;
  return (await n.requestPermission()) === "granted";
}

/** Saves the hours and sets the reminders up again. Returns false if notifications are not allowed. */
export async function setReminderTimes(t: ReminderTimes): Promise<boolean> {
  localStorage.setItem(KEY, JSON.stringify(t));
  if (!isTauri) return true;
  if (isPhoneApp) return schedulePhone();
  if ((t.morning || t.evening) && !(await allowed())) return false;
  return true;
}

/** Android: one notification per part, repeating every day, set up again each time the app starts. */
async function schedulePhone(): Promise<boolean> {
  const { invoke } = await import("@tauri-apps/api/core");
  const t = reminderTimes();
  const reminders = (["morning", "evening"] as Part[]).filter((p) => t[p]).map((p) => {
    const [hour, minute] = t[p]!.split(":").map(Number);
    return { id: IDS[p], ...TEXT[p], hour, minute };
  });
  return invoke<boolean>("android_set_reminders", { cancel: [IDS.morning, IDS.evening], reminders });
}

/** Shows a notification now, to check that they can appear on this device. */
export async function testNotification(): Promise<boolean> {
  if (isPhoneApp) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<boolean>("android_test_notification");
  }
  if (!(await allowed())) return false;
  (await notif()).sendNotification({ title: "The Beige Log", body: "Reminders work on this computer." });
  return true;
}

const hasPart = (log: BeigeLog, part: Part) => {
  const e = log.entries.find((x) => x.date === todayISO());
  return part === "morning" ? !!e?.morningAt : !!e?.eveningAt;
};

let timer: number | undefined;

/** Starts the reminders for this device. `getLog` gives the open log, if any. */
export function startReminders(getLog: () => BeigeLog | undefined) {
  if (!isTauri) return;
  if (isPhoneApp) { void schedulePhone().catch(() => {}); return; } // set again on every start
  // Computer: check twice a minute while the app is open.
  if (timer) return;
  const check = async () => {
    const t = reminderTimes();
    const now = new Date();
    const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    for (const part of ["morning", "evening"] as Part[]) {
      const at = t[part];
      const firedKey = `${KEY}.fired.${part}`;
      if (!at || hm < at || localStorage.getItem(firedKey) === todayISO()) continue;
      // Only within three hours of the chosen time, so opening the app late at night doesn't remind about the morning.
      const [h, m] = at.split(":").map(Number);
      if (now.getHours() * 60 + now.getMinutes() - (h * 60 + m) > 180) continue;
      localStorage.setItem(firedKey, todayISO());
      const log = getLog();
      if (log && hasPart(log, part)) continue;
      try {
        const n = await notif();
        if (await n.isPermissionGranted()) n.sendNotification(TEXT[part]);
      } catch { /* notifications unavailable */ }
    }
  };
  timer = window.setInterval(check, 30_000);
  void check();
}
