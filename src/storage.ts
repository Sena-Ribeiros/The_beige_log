// Opening and saving .beigelog files.
// In the desktop app this goes through Tauri (native file dialogs and a tiny
// Rust back end). In a plain browser, used while developing, it falls back to
// the browser's file picker, or to an in-memory demo log.

import { BeigeLog, emptyLog, parseLog, serialiseLog } from "./model";

export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const RECENT_KEY = "beige-log.recent-files";
const MAX_RECENT = 8;

/** Where the current log lives. `path` is a real file path in the desktop app. */
export interface LogHandle {
  name: string;
  path?: string;
  browserHandle?: FileSystemFileHandle;
  demo?: boolean;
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
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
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
export async function openPath(path: string): Promise<{ handle: LogHandle; log: BeigeLog }> {
  const { invoke } = await tauri();
  const text = await invoke<string>("read_log", { path });
  const log = parseLog(text);
  const handle = { name: baseName(path), path };
  remember(handle);
  return { handle, log };
}

/** Asks where to create a new log, writes an empty one there and opens it. */
export async function createNew(): Promise<{ handle: LogHandle; log: BeigeLog } | null> {
  const log = emptyLog();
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

/** Saves the whole log. The desktop app keeps a .bak copy of the previous save. */
export async function save(handle: LogHandle, log: BeigeLog): Promise<void> {
  if (handle.demo) return;
  const contents = serialiseLog(log);
  if (handle.path) {
    const { invoke } = await tauri();
    await invoke("write_log", { path: handle.path, contents });
    return;
  }
  if (handle.browserHandle) {
    const w = await (handle.browserHandle as any).createWritable();
    await w.write(contents);
    await w.close();
  }
}
