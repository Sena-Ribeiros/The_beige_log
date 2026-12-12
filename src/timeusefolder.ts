// Optional link to the time use audit skill through Google Drive.
// The skill writes one file per day (YYYY-MM-DD.md) into a folder in Drive,
// which Google Drive for desktop keeps on this computer. Line 1 of each file is
// the paste line; the rest is the day's analysis. The app reads the folder and
// fills in each day's time use, so nothing needs to be pasted by hand.
// Without a folder, the app works exactly as before.

import { BeigeLog, hoursFromLine } from "./model";
import { LogHandle, isDesktop, isPhoneApp } from "./storage";
import { parseTimeUse } from "./timeuse";

export interface TimeUseFile {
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
  lastRead = undefined;
}

export async function pickFolder(): Promise<string | undefined> {
  if (!isDesktop) throw new Error("Reading a folder needs the desktop app.");
  const { open } = await import("@tauri-apps/plugin-dialog");
  const dir = await open({ directory: true, multiple: false, title: "Choose the time use folder" });
  return typeof dir === "string" ? dir : undefined;
}

export let lastRead: { at: Date; files: number; days: number; reviews: number; changed: number; error?: string } | undefined;

interface Review {
  start: string;
  end: string;
  title: string;
  text: string;
  corrected: { date: string; line: string }[];
  modified: number;
}

/**
 * Reads the folder and copies everything into the log: each day's line and analysis,
 * and each review. Nothing is removed from the log when a file disappears, so deleting
 * old files from Drive keeps everything in the app. Returns how many items changed.
 */
export async function syncTimeUse(log: BeigeLog, handle: LogHandle): Promise<number> {
  const dir = timeUseFolder(handle);
  if (!dir || !isDesktop) return 0;
  let files: TimeUseFile[];
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    files = await invoke<TimeUseFile[]>("read_time_use_folder", { dir });
  } catch (e) {
    lastRead = { at: new Date(), files: 0, days: 0, reviews: 0, changed: 0, error: String(e) };
    return 0;
  }
  return applyFiles(log, files);
}

/**
 * Phone: the system picker opens and you pick one or more time use files (for example
 * the day's file in the Drive folder). Nothing is copied yet: pass the files to applyFiles.
 * Returns the files and the days they are about, or undefined if cancelled.
 */
export async function pickTimeUseFiles(): Promise<{ files: TimeUseFile[]; dates: string[] } | undefined> {
  if (!isPhoneApp) return undefined;
  const { invoke } = await import("@tauri-apps/api/core");
  const files = await invoke<TimeUseFile[]>("android_pick_time_use_files");
  if (!files.length) return undefined;
  // The days the picked files are about (their first lines), so the app can offer the day before.
  const dates = files.map((f) => {
    const first = cleanLines(f.text).find((l) => l.trim() !== "");
    return first ? parseTimeUse(unquote(first))?.date : undefined;
  }).filter((d): d is string => !!d).sort();
  return { files, dates };
}

/** Copies what the files hold into the log. For each day the newest file wins. */
export function applyFiles(log: BeigeLog, files: TimeUseFile[]): number {
  const { days, reviews } = parseFolder(files);
  let changed = 0;
  const now = new Date().toISOString();
  const entryFor = (date: string) => {
    let e = log.entries.find((x) => x.date === date);
    if (!e) {
      e = { date, activities: [], tags: [], updatedAt: now };
      log.entries.push(e);
    }
    return e;
  };
  for (const d of days.values()) {
    const e = entryFor(d.date);
    let c = false;
    if (e.timeUse !== d.line) { e.timeUse = d.line; c = true; }
    // The hour lists on the Today page follow the imported line.
    const hours = hoursFromLine(d.line);
    if (hours && JSON.stringify(e.hours) !== JSON.stringify(hours)) { e.hours = hours; c = true; }
    if (d.analysis && e.timeUseAnalysis !== d.analysis) { e.timeUseAnalysis = d.analysis; c = true; }
    if (c) { e.updatedAt = now; changed++; }
  }
  log.reviews ??= [];
  for (const r of reviews) {
    const prev = log.reviews.find((x) => x.start === r.start && x.end === r.end);
    if (prev) {
      if (prev.text !== r.text || prev.title !== r.title) {
        prev.text = r.text; prev.title = r.title; prev.updatedAt = now; changed++;
      }
    } else {
      log.reviews.push({ start: r.start, end: r.end, title: r.title, text: r.text, updatedAt: now });
      changed++;
    }
  }
  lastRead = { at: new Date(), files: files.length, days: days.size, reviews: reviews.length, changed };
  return changed;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanLines(text: string) {
  return text.replace(/^﻿/, "").split(/\r?\n/);
}

const unquote = (l: string) => l.trim().replace(/^`+|`+$/g, "").trim();

const CORRECTED = /^[#*\s]*corrected days[*:\s]*$/i;

/** The full time use lines listed under a "Corrected days" heading, until the next section. */
function correctedLines(lines: string[]): { date: string; line: string }[] {
  const out: { date: string; line: string }[] = [];
  for (const raw of lines) {
    if (/^[#*\s]*screen days[*:\s]*$/i.test(raw.trim())) break;
    const line = unquote(raw.replace(/^\s*[-*]\s+/, ""));
    const t = line ? parseTimeUse(line) : undefined;
    if (t?.date) out.push({ date: t.date, line });
  }
  return out;
}

/** Reads a review file: line 1 "review | START | END | TITLE", then markdown, then an optional "Corrected days" list of full paste lines. */
export function parseReview(f: TimeUseFile): Review | undefined {
  const lines = cleanLines(f.text);
  const first = lines.findIndex((l) => l.trim() !== "");
  if (first < 0) return undefined;
  const head = unquote(lines[first]).split("|").map((x) => x.trim());
  if (head[0]?.toLowerCase() !== "review" || !DATE.test(head[1] ?? "") || !DATE.test(head[2] ?? "")) return undefined;
  const rest = lines.slice(first + 1);
  const cut = rest.findIndex((l) => /^[#*\s]*corrected days[*:\s]*$/i.test(l.trim()));
  const body = (cut < 0 ? rest : rest.slice(0, cut)).join("\n").trim();
  const corrected: { date: string; line: string }[] = [];
  if (cut >= 0) {
    for (const raw of rest.slice(cut + 1)) {
      // A later section (for example "Screen days" with screen time lines) ends the list.
      if (/^[#*\s]*screen days[*:\s]*$/i.test(raw.trim())) break;
      const line = unquote(raw.replace(/^\s*[-*]\s+/, ""));
      const t = line ? parseTimeUse(line) : undefined;
      if (t?.date) corrected.push({ date: t.date, line });
    }
  }
  return { start: head[1], end: head[2], title: head.slice(3).join(" | ") || "Review", text: body, corrected, modified: f.modified };
}

/**
 * One line per date. Daily files and review corrections both give lines; for each date the
 * newest file wins, so a review's recheck replaces a day's line but keeps that day's analysis.
 */
export function parseFolder(files: TimeUseFile[]): { days: Map<string, FolderDay>; reviews: Review[] } {
  const out = new Map<string, FolderDay & { modified: number }>();
  const analysisAt = new Map<string, number>();
  const reviews = new Map<string, Review>();
  const offer = (date: string, line: string, file: string, modified: number) => {
    const prev = out.get(date);
    if (prev && prev.modified >= modified) return;
    out.set(date, { date, line, file, modified, analysis: prev?.analysis });
  };
  for (const f of files) {
    const r = parseReview(f);
    if (r) {
      const k = r.start + "|" + r.end;
      const prev = reviews.get(k);
      if (!prev || prev.modified < r.modified) reviews.set(k, r);
      continue;
    }
    const lines = cleanLines(f.text);
    const first = lines.findIndex((l) => l.trim() !== "");
    if (first < 0) continue;
    const line = unquote(lines[first]);
    const t = parseTimeUse(line);
    if (!t?.date) continue;
    offer(t.date, line, f.name, f.modified);
    // A daily file can end with a "Corrected days" list (like a review): for example the day
    // before, rechecked as a finished day. Those lines update their own days, so importing
    // one day's file also corrects the day before.
    const rest = lines.slice(first + 1);
    const cut = rest.findIndex((l) => CORRECTED.test(l.trim()));
    if (cut >= 0) for (const c of correctedLines(rest.slice(cut + 1))) if (c.date !== t.date) offer(c.date, c.line, f.name, f.modified);
    const analysis = (cut < 0 ? rest : rest.slice(0, cut)).join("\n").trim();
    if (analysis && (analysisAt.get(t.date) ?? -1) < f.modified) {
      analysisAt.set(t.date, f.modified);
      out.get(t.date)!.analysis = analysis;
    }
  }
  for (const r of reviews.values()) for (const c of r.corrected) offer(c.date, c.line, "review", r.modified);
  return { days: out, reviews: [...reviews.values()] };
}
