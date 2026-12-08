// Optional link to the time use audit skill through Google Drive.
// The skill writes one file per day (YYYY-MM-DD.md) into a folder in Drive,
// which Google Drive for desktop keeps on this computer. Line 1 of each file is
// the paste line; the rest is the day's analysis. The app reads the folder and
// fills in each day's time use, so nothing needs to be pasted by hand.
// Without a folder, the app works exactly as before.

import { BeigeLog } from "./model";
import { LogHandle, isDesktop } from "./storage";
import { parseTimeUse } from "./timeuse";

interface TimeUseFile {
  name: string;
  modified: number;
  text: string;
}

export interface FolderDay {
  date: string;
  line: string;
  analysis?: string;
  file: string;
}

const key = (handle: LogHandle) => "beige-log.time-use-folder:" + (handle.path ?? handle.name);

/** The folder is remembered per log on this computer, since paths differ between computers. */
export function timeUseFolder(handle: LogHandle): string | undefined {
  return localStorage.getItem(key(handle)) ?? undefined;
}

export function setTimeUseFolder(handle: LogHandle, dir: string | undefined) {
  if (dir) localStorage.setItem(key(handle), dir);
  else localStorage.removeItem(key(handle));
  analyses.clear();
  lastRead = undefined;
}

export async function pickFolder(): Promise<string | undefined> {
  if (!isDesktop) throw new Error("Reading a folder needs the desktop app.");
  const { open } = await import("@tauri-apps/plugin-dialog");
  const dir = await open({ directory: true, multiple: false, title: "Choose the time use folder" });
  return typeof dir === "string" ? dir : undefined;
}

/** The analysis text for each date from the last read, shown on that day's page. */
export const analyses = new Map<string, string>();
export let lastRead: { at: Date; files: number; days: number; changed: number; error?: string } | undefined;

/** Reads the folder and fills each day's time use line. Returns how many days changed. */
export async function syncTimeUse(log: BeigeLog, handle: LogHandle): Promise<number> {
  const dir = timeUseFolder(handle);
  if (!dir || !isDesktop) return 0;
  let files: TimeUseFile[];
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    files = await invoke<TimeUseFile[]>("read_time_use_folder", { dir });
  } catch (e) {
    lastRead = { at: new Date(), files: 0, days: 0, changed: 0, error: String(e) };
    return 0;
  }
  const days = parseFolder(files);
  let changed = 0;
  const now = new Date().toISOString();
  analyses.clear();
  for (const d of days.values()) {
    if (d.analysis) analyses.set(d.date, d.analysis);
    const e = log.entries.find((x) => x.date === d.date);
    if (e) {
      if (e.timeUse !== d.line) { e.timeUse = d.line; e.updatedAt = now; changed++; }
    } else {
      log.entries.push({ date: d.date, timeUse: d.line, activities: [], tags: [], updatedAt: now });
      changed++;
    }
  }
  lastRead = { at: new Date(), files: files.length, days: days.size, changed };
  return changed;
}

/** One line per date: the date comes from line 1, and the newest file wins when there are copies. */
export function parseFolder(files: TimeUseFile[]): Map<string, FolderDay> {
  const out = new Map<string, FolderDay & { modified: number }>();
  for (const f of files) {
    const lines = f.text.replace(/^﻿/, "").split(/\r?\n/);
    const first = lines.findIndex((l) => l.trim() !== "");
    if (first < 0) continue;
    const line = lines[first].trim().replace(/^`+|`+$/g, "");
    const t = parseTimeUse(line);
    if (!t?.date) continue;
    const prev = out.get(t.date);
    if (prev && prev.modified >= f.modified) continue;
    const analysis = lines.slice(first + 1).join("\n").trim() || undefined;
    out.set(t.date, { date: t.date, line, analysis, file: f.name, modified: f.modified });
  }
  return out;
}
