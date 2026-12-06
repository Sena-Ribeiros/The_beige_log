// The shape of a .beigelog file. The file is plain JSON so it stays readable
// in any text editor and can be opened from anywhere, like an Obsidian vault.

export const FILE_FORMAT = "the-beige-log";
export const FILE_VERSION = 1;

/** One day in the journal. Only `date` and `mood` are required. */
export interface DayEntry {
  date: string; // YYYY-MM-DD
  mood: number; // 1 to 10, overall mood of the day
  moodVsUsual?: number; // -2 (much worse than usual) to +2 (much better)
  energy?: number; // 1 to 5
  stress?: number; // 1 to 5
  sleepHours?: number; // hours slept the night before
  sleepQuality?: number; // 1 to 5
  workload?: number; // 1 to 5
  partner?: number; // relationship with girlfriend, 1 to 5
  friends?: number; // relationships with friends, 1 to 5
  sawFriends?: boolean;
  activities: string[]; // hobbies and activities, reusable tags
  tags: string[]; // anything else that might matter (sick, travel, deadline)
  highPoint?: string;
  lowPoint?: string;
  timeUse?: string; // pasted from the time use audit skill, e.g. "work 6.5h, social 2h"
  journal?: string;
  updatedAt: string; // ISO timestamp
}

/** A big change in life. Events split the timeline into life stages. */
export interface LifeEvent {
  id: string;
  date: string; // YYYY-MM-DD
  endDate?: string; // optional, for things that end (a trip, an illness)
  title: string;
  category: EventCategory;
  notes?: string;
}

export const EVENT_CATEGORIES = [
  "Work and studies",
  "Relationships",
  "Home and moves",
  "Health",
  "Family",
  "Money",
  "Other",
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

/** The optional monthly check-in, made of three standard questionnaires. */
export interface CheckIn {
  date: string; // YYYY-MM-DD
  swls?: number[]; // Satisfaction With Life Scale, 5 items, 1 to 7
  phq9?: number[]; // PHQ-9, 9 items, 0 to 3
  gad7?: number[]; // GAD-7, 7 items, 0 to 3
  note?: string;
}

export interface BeigeLog {
  format: typeof FILE_FORMAT;
  version: number;
  createdAt: string;
  entries: DayEntry[];
  events: LifeEvent[];
  checkins: CheckIn[];
}

export function emptyLog(): BeigeLog {
  return {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    createdAt: new Date().toISOString(),
    entries: [],
    events: [],
    checkins: [],
  };
}

/** Reads a file's text and checks that it is a Beige Log. Fills in missing lists. */
export function parseLog(text: string): BeigeLog {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON, so it can't be a Beige Log.");
  }
  if (!raw || typeof raw !== "object" || (raw as { format?: string }).format !== FILE_FORMAT) {
    throw new Error("This file doesn't look like a Beige Log.");
  }
  const log = raw as Partial<BeigeLog>;
  if ((log.version ?? 1) > FILE_VERSION) {
    throw new Error("This log was made by a newer version of The Beige Log. Please update the app.");
  }
  return {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    createdAt: log.createdAt ?? new Date().toISOString(),
    entries: (log.entries ?? []).map((e) => ({ ...e, activities: e.activities ?? [], tags: e.tags ?? [] })),
    events: log.events ?? [],
    checkins: log.checkins ?? [],
  };
}

/** Serialises with stable ordering so the file diffs nicely and stays small. */
export function serialiseLog(log: BeigeLog): string {
  const sorted: BeigeLog = {
    ...log,
    entries: [...log.entries].sort((a, b) => a.date.localeCompare(b.date)),
    events: [...log.events].sort((a, b) => a.date.localeCompare(b.date)),
    checkins: [...log.checkins].sort((a, b) => a.date.localeCompare(b.date)),
  };
  return JSON.stringify(sorted, null, 1);
}

export function todayISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/** Numeric fields that the statistics and insights work with. */
export const NUMERIC_FACTORS = [
  { key: "sleepHours", label: "Sleep hours" },
  { key: "sleepQuality", label: "Sleep quality" },
  { key: "energy", label: "Energy" },
  { key: "stress", label: "Stress" },
  { key: "workload", label: "Workload" },
  { key: "partner", label: "Relationship with girlfriend" },
  { key: "friends", label: "Relationships with friends" },
] as const;
export type FactorKey = (typeof NUMERIC_FACTORS)[number]["key"];
