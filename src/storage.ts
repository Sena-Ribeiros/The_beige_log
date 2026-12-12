// Opening and saving .beigelog files.
// In the desktop app this goes through Tauri (native file dialogs and a tiny
// Rust back end). On Android it goes through the system file picker, which also
// reaches Google Drive, and the log's "path" is a content address kept by the
// Rust side. In a plain browser, used while developing, it falls back to the
// browser's file picker, or to an in-memory demo log.
//
// The computer and the phone can both have the same file open, so every save
// first reads the file again and merges in what the other device wrote (merge.ts).

import { BeigeLog, emptyLog, parseLog, serialiseLog } from "./model";
import { mergeLogs, replaceContents, snapshot } from "./merge";

/** Running inside the Tauri app (computer or phone). */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** Running on an Android phone or tablet. */
export const isAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
/** Running in the computer app, with real file paths and folders. */
export const isDesktop = isTauri && !isAndroid;
/** Running in the phone app. */
export const isPhoneApp = isTauri && isAndroid;

const RECENT_KEY = "beige-log.recent-files";
const MAX_RECENT = 8;

/** Where the current log lives. `path` is a real file path in the desktop app. */
export interface LogHandle {
  name: string;
  path?: string;
  browserHandle?: FileSystemFileHandle;
  demo?: boolean;
  /** The file as this device last read or wrote it, used to merge changes from the other device. */
  base?: BeigeLog;
  /**
   * Earlier versions of the file that this device already read or wrote. Google Drive on the
   * phone can hand back an old copy of the file just after a save; such a copy must not
   * count as a change from the other device, or it would undo the save.
   */
  older?: string[];
}

function setBase(handle: LogHandle, next: BeigeLog) {
  if (handle.base) {
    const prev = serialiseLog(handle.base);
    handle.older = [prev, ...(handle.older ?? []).filter((x) => x !== prev)].slice(0, 20);
  }
  handle.base = next;
}

// Reading and saving take turns, so a read started when the app comes back to the front
// can never mix with a save that is under way.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export interface RecentFile {
  name: string;
  path: string;
  openedAt: string;
}

export function recentFiles(): RecentFile[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function remember(handle: LogHandle) {
  if (!handle.path) return;
  const list = recentFiles().filter((r) => r.path !== handle.path);
  list.unshift({ name: handle.name, path: handle.path, openedAt: new Date().toISOString() });
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
}

export function forgetRecent(path: string) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(recentFiles().filter((r) => r.path !== path)));
  if (isPhoneApp) tauri().then(({ invoke }) => invoke("android_forget_log", { path })).catch(() => {});
}

function baseName(path: string): string {
  if (isPhoneApp) return recentFiles().find((r) => r.path === path)?.name ?? "Beige Log";
  return path.split(/[\\/]/).pop() ?? path;
}

/** Where to show a log's location in lists: the full path on a computer, nothing useful on a phone. */
export function displayPath(path: string): string {
  return isPhoneApp ? "Picked with the phone's file picker" : path;
}

interface Picked { path: string; name: string }

async function readText(path: string): Promise<string> {
  const { invoke } = await tauri();
  return isPhoneApp ? invoke<string>("android_read_log", { path }) : invoke<string>("read_log", { path });
}

async function writeText(path: string, contents: string): Promise<void> {
  const { invoke } = await tauri();
  if (isPhoneApp) await invoke("android_write_log", { path, contents });
  else await invoke("write_log", { path, contents });
}

const FILTERS = [{ name: "Beige Log", extensions: ["beigelog"] }];

async function tauri() {
  const [{ invoke }, dialog] = await Promise.all([
    import("@tauri-apps/api/core"),
    import("@tauri-apps/plugin-dialog"),
  ]);
  return { invoke, dialog };
}

/** Asks the user for an existing log and opens it. Returns null if they cancel. */
export async function pickAndOpen(): Promise<{ handle: LogHandle; log: BeigeLog } | null> {
  if (isPhoneApp) {
    const { invoke } = await tauri();
    const picked = await invoke<Picked | null>("android_pick_log");
    if (!picked) return null;
    if (!picked.name.toLowerCase().endsWith(".beigelog")) {
      throw new Error(`"${picked.name}" is not a .beigelog file. Pick the log file itself, for example in Google Drive.`);
    }
    return openPath(picked.path, picked.name);
  }
  if (isDesktop) {
    const { dialog } = await tauri();
    const path = await dialog.open({ multiple: false, directory: false, filters: FILTERS, title: "Open a Beige Log" });
    if (!path || Array.isArray(path)) return null;
    return openPath(path);
  }
  if ("showOpenFilePicker" in window) {
    const [fh] = await (window as any).showOpenFilePicker({
      types: [{ description: "Beige Log", accept: { "application/json": [".beigelog"] } }],
    });
    const file = await fh.getFile();
    const log = parseLog(await file.text());
    return { handle: { name: file.name, browserHandle: fh }, log };
  }
  throw new Error("Opening files needs the desktop app, or Chrome or Edge in development.");
}

/** Opens a log from a known path (used by the recent files list). */
export async function openPath(path: string, name?: string): Promise<{ handle: LogHandle; log: BeigeLog }> {
  const log = parseLog(await readText(path));
  const handle: LogHandle = { name: name ?? baseName(path), path, base: snapshot(log) };
  remember(handle);
  return { handle, log };
}

/** Asks where to create a new log, writes an empty one there and opens it. */
export async function createNew(): Promise<{ handle: LogHandle; log: BeigeLog } | null> {
  const log = emptyLog();
  if (isPhoneApp) {
    const { invoke } = await tauri();
    const picked = await invoke<Picked | null>("android_create_log");
    if (!picked) return null;
    const handle: LogHandle = { name: picked.name, path: picked.path };
    await save(handle, log);
    remember(handle);
    return { handle, log };
  }
  if (isDesktop) {
    const { dialog } = await tauri();
    let path = await dialog.save({ filters: FILTERS, defaultPath: "my-journal.beigelog", title: "Create a new Beige Log" });
    if (!path) return null;
    if (!path.toLowerCase().endsWith(".beigelog")) path += ".beigelog";
    const handle = { name: baseName(path), path };
    await save(handle, log);
    remember(handle);
    return { handle, log };
  }
  if ("showSaveFilePicker" in window) {
    const fh = await (window as any).showSaveFilePicker({
      suggestedName: "my-journal.beigelog",
      types: [{ description: "Beige Log", accept: { "application/json": [".beigelog"] } }],
    });
    const handle = { name: fh.name, browserHandle: fh };
    await save(handle, log);
    return { handle, log };
  }
  throw new Error("Creating files needs the desktop app, or Chrome or Edge in development.");
}

/**
 * Reads the file again and merges in what another device saved since this device last
 * read or wrote it. Changes `log` in place. Returns true if anything came in.
 */
export function refresh(handle: LogHandle, log: BeigeLog): Promise<boolean> {
  return inTurn(() => refreshNow(handle, log));
}

async function refreshNow(handle: LogHandle, log: BeigeLog): Promise<boolean> {
  if (!handle.path || !handle.base) return false;
  let theirs: BeigeLog;
  try {
    theirs = parseLog(await readText(handle.path));
  } catch (e) {
    if (/newer version/.test(String((e as Error).message))) throw e;
    return false; // missing or unreadable for now (offline, being synced): keep what we have
  }
  const disk = serialiseLog(theirs);
  if (disk === serialiseLog(handle.base)) return false;
  // An old copy of what this device already had (a stale read): nothing new in it.
  if (handle.older?.includes(disk)) return false;
  const before = serialiseLog(log);
  replaceContents(log, mergeLogs(handle.base, log, theirs));
  setBase(handle, theirs);
  return serialiseLog(log) !== before;
}

/**
 * Saves the whole log. First merges in changes the other device saved to the same file.
 * The desktop app keeps a .bak copy of the previous save; the phone keeps one in its own storage.
 * Returns true if changes from the other device were merged in.
 */
export function save(handle: LogHandle, log: BeigeLog): Promise<boolean> {
  return inTurn(() => saveNow(handle, log));
}

async function saveNow(handle: LogHandle, log: BeigeLog): Promise<boolean> {
  if (handle.demo) return false;
  if (handle.path) {
    const merged = await refreshNow(handle, log);
    const contents = serialiseLog(log);
    await writeText(handle.path, contents);
    setBase(handle, parseLog(contents));
    return merged;
  }
  const contents = serialiseLog(log);
  if (handle.browserHandle) {
    const w = await (handle.browserHandle as any).createWritable();
    await w.write(contents);
    await w.close();
  }
  return false;
}
