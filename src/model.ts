// The shape of a .beigelog file. The file is plain JSON so it stays readable
// in any text editor and can be opened from anywhere, like an Obsidian vault.

import { parseTimeUse, screenHours, socialHours } from "./timeuse";

export const FILE_FORMAT = "the-beige-log";
export const FILE_VERSION = 2;

/**
 * One day in the journal. A day has a morning part (how you woke up, last
 * night's sleep) and an evening part (how the day went). Every field is
 * optional, so a day can hold only one of the two parts.
 */
export interface DayEntry {
  date: string; // YYYY-MM-DD

  // Morning
  morningMood?: number; // 1 to 10, how you woke up feeling
  sleepQuality?: number; // 1 to 5
  rested?: number; // Consensus Sleep Diary "how rested or refreshed", 1 (not at all) to 5 (very well-rested)
  wakeEase?: number; // how hard it was to get up, 1 (very hard) to 5 (very easy)
  wakeHow?: number; // how they woke up, see WAKE_HOW (1 on time on their own ... 6 overslept)
  habits?: string[]; // ids of the habits done that day; undefined when habits weren't asked
  thoughtId?: string; // the thought of the day that was shown

  // Evening
  mood?: number; // 1 to 10, overall mood of the day
  energy?: number; // 1 to 5
  stress?: number; // 1 to 5
  present?: number; // 1 to 5, how present you were (Killingsworth and Gilbert)
  rushed?: number; // 1 to 5, how rushed you felt (Whillans)
  workload?: number; // 1 to 5
  partner?: number; // relationship with the partner, 1 to 5
  partnerTime?: number; // time with the partner, index into TIME_TOGETHER
  friends?: number; // relationships with friends, 1 to 5
  friendsTime?: number; // time with friends, index into TIME_TOGETHER
  family?: number; // relationships with family, 1 to 5
  familyTime?: number; // time with family, index into TIME_TOGETHER
  activities: string[];
  tags: string[];
  highPoint?: string;
  lowPoint?: string;
  journal?: string;

  // From the time use audit skill, run at the end of the day
  timeUse?: string; // the one-line summary
  hours?: Partial<Record<TimeArea, number>>; // hours per area of life, chosen by hand or filled from the time use line
  timeUseAnalysis?: string; // the skill's analysis of the day, kept here so it survives if the Drive file is deleted

  // When each part was first written, and the last edit
  morningAt?: string;
  eveningAt?: string;
  updatedAt: string;
}

/**
 * The areas of life the day's hours are sorted into. These hours are what every analysis
 * uses. They are chosen by hand on the Today page, or filled in from an imported time use
 * line, whose own areas are sorted into these by their names (see areaOf).
 */
export const TIME_AREAS = ["Sleep", "Exercise", "Hobbies", "Logistics", "Work", "Other projects", "Other"] as const;
export type TimeArea = (typeof TIME_AREAS)[number];

/** Which of the areas above a time use line's area belongs to, by its name. */
export function areaOf(name: string): TimeArea {
  const n = name.toLowerCase();
  if (/sleep|nap/.test(n)) return "Sleep";
  if (/exercise|physical|sport|gym|workout|training|fitness|run|swim|climb|yoga/.test(n)) return "Exercise";
  if (/hobb|leisure|fun|art|music|read|learning/.test(n)) return "Hobbies";
  if (/logistic|chore|errand|house|home|cook|clean|commute|admin|shopping/.test(n)) return "Logistics";
  if (/project/.test(n)) return "Other projects";
  if (/work|job|phd|study|studies|school|class|office|career/.test(n)) return "Work";
  return "Other";
}

/** A time use line's areas summed into the app's areas, in hours (one decimal). */
export function hoursFromLine(line: string | undefined): Partial<Record<TimeArea, number>> | undefined {
  const t = parseTimeUse(line);
  if (!t || !Object.keys(t.categories).length) return undefined;
  const out: Partial<Record<TimeArea, number>> = {};
  for (const [k, v] of Object.entries(t.categories)) out[areaOf(k)] = (out[areaOf(k)] ?? 0) + v;
  for (const a of TIME_AREAS) out[a] = Math.round((out[a] ?? 0) * 10) / 10;
  return out;
}

/** Hours in one area on a day: the chosen hours, or for older days those of the time use line. */
export function areaHours(e: DayEntry, area: TimeArea): number | undefined {
  const own = e.hours;
  if (own && Object.keys(own).length) return own[area] ?? 0;
  return hoursFromLine(e.timeUse)?.[area];
}

/** Choices for time spent together, with the hours each one stands for. */
export const TIME_TOGETHER = [
  { label: "None", hours: 0 },
  { label: "Under an hour", hours: 0.5 },
  { label: "1 to 3 hours", hours: 2 },
  { label: "3 to 6 hours", hours: 4.5 },
  { label: "Most of the day", hours: 8 },
  { label: "Only online", hours: 0, online: true }, // messages, calls or video calls, not in person
];
/** The order the time choices are shown in: none, online, then in person from least to most. */
export const TIME_TOGETHER_ORDER = [0, 5, 1, 2, 3, 4];

/** A big change in life. Events split the timeline into life stages. */
export interface LifeEvent {
  id: string;
  date: string; // YYYY-MM-DD
  endDate?: string; // optional, for things that end (a trip, an illness)
  title: string;
  category: EventCategory;
  size?: number; // 1 to 4, how big it felt (see EVENT_SIZES)
  feel?: "good" | "mixed" | "hard";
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

/** How big an event felt, with change units in the spirit of Holmes and Rahe (1967). */
export const EVENT_SIZES = [
  { value: 1, label: "Small", text: "Noticeable, but life went on much as before." },
  { value: 2, label: "Moderate", text: "It changed parts of my routine or how I felt for a while." },
  { value: 3, label: "Big", text: "It changed my daily life in a clear way." },
  { value: 4, label: "Life-changing", text: "It turned things upside down." },
];

export const EVENT_FEELS = [
  { value: "good", label: "Mostly good" },
  { value: "mixed", label: "Mixed" },
  { value: "hard", label: "Mostly hard" },
] as const;

/** The monthly check-in, made of three standard questionnaires. */
export interface CheckIn {
  date: string; // YYYY-MM-DD
  swls?: number[]; // Satisfaction With Life Scale, 5 items, 1 to 7
  phq9?: number[]; // PHQ-9, 9 items, 0 to 3
  gad7?: number[]; // GAD-7, 7 items, 0 to 3
  phq9Difficulty?: number; // PHQ-9 last question (not scored), 0 to 3
  gad7Difficulty?: number; // GAD-7 last question (not scored), 0 to 3
  note?: string;
}

export interface BeigeLog {
  format: typeof FILE_FORMAT;
  version: number;
  createdAt: string;
  entries: DayEntry[];
  events: LifeEvent[];
  checkins: CheckIn[];
  reviews?: TimeUseReview[];
  settings?: LogSettings;
}

/** A start of week, work week or full week review written by the time use audit skill. */
export interface TimeUseReview {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
  title: string;
  text: string;
  updatedAt: string;
}

export interface LogSettings {
  exerciseCategory?: string; // the time use category that counts as exercise
  people?: PeopleSettings; // who the person logs time with; changeable in Settings
  habits?: Habit[]; // habits the person chose to track
}

/** A habit the person tracks: something to do more of (good) or less of (bad). */
export interface Habit {
  id: string;
  name: string;
  kind: "good" | "bad" | "neutral"; // positive, negative or neutral connotation
  archived?: boolean; // no longer asked, but shown in Settings so it can be asked again
  deleted?: boolean; // removed from Settings and never asked; kept only so past days still show its name
}

export const activeHabits = (log: BeigeLog) => (log.settings?.habits ?? []).filter((x) => !x.archived && !x.deleted);

/** Who the log asks about. Someone without a partner, or who has no family nearby, can switch those parts off. */
export interface PeopleSettings {
  partner: string | null; // the word for the partner ("girlfriend", "boyfriend", "partner", ...), or null for none
  friends: boolean;
  family: boolean;
}

export const PARTNER_WORDS = ["girlfriend", "boyfriend", "partner", "wife", "husband"];
export const DEFAULT_PEOPLE: PeopleSettings = { partner: "girlfriend", friends: true, family: true };
let people: PeopleSettings = DEFAULT_PEOPLE;
/** Called when a log is opened or its settings change. Logs from before this setting ask about everyone. */
export function setPeople(p: PeopleSettings | undefined) { people = p ?? DEFAULT_PEOPLE; }
export const currentPeople = () => people;
export const partnerWord = () => people.partner ?? "partner";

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

/** Reads a file's text and checks that it is a Beige Log. Upgrades older files. */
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
    entries: (log.entries ?? []).map(upgradeEntry),
    events: log.events ?? [],
    checkins: log.checkins ?? [],
    reviews: log.reviews ?? [],
    settings: log.settings ?? {},
  };
}

function upgradeEntry(e: DayEntry & { sawFriends?: boolean; moodVsUsual?: number }): DayEntry {
  const { sawFriends, moodVsUsual: _dropped, ...rest } = e;
  const out: DayEntry = { ...rest, activities: e.activities ?? [], tags: e.tags ?? [] };
  // Version 1 had a yes or no for seeing friends.
  if (out.friendsTime === undefined && sawFriends !== undefined) out.friendsTime = sawFriends ? 2 : 0;
  if (!out.eveningAt && out.mood !== undefined) out.eveningAt = e.updatedAt;
  return out;
}

/** Serialises with stable ordering so the file stays tidy and small. */
export function serialiseLog(log: BeigeLog): string {
  const sorted: BeigeLog = {
    ...log,
    entries: [...log.entries].sort((a, b) => a.date.localeCompare(b.date)),
    events: [...log.events].sort((a, b) => a.date.localeCompare(b.date)),
    checkins: [...log.checkins].sort((a, b) => a.date.localeCompare(b.date)),
    reviews: [...(log.reviews ?? [])].sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start)),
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

/** An entry with an evening mood, which is what most analyses need. */
export type RatedEntry = DayEntry & { mood: number };
export const isRated = (e: DayEntry): e is RatedEntry => typeof e.mood === "number";

/** How many days after the date a part was first written (0 means the same day). */
export function daysLate(date: string, writtenAt?: string): number | undefined {
  if (!writtenAt) return undefined;
  const written = todayISO(new Date(writtenAt));
  return Math.round((Date.parse(written) - Date.parse(date)) / 86_400_000);
}

/** Evening parts written two or more days later are less reliable (Shiffman et al. 2008). */
/**
 * How late the evening part was written. A day lasts until the next day's morning part is
 * written: an evening written after midnight (after a night out, say) still counts as on time,
 * unless the next morning had already been written by then.
 */
export function eveningDaysLate(e: DayEntry, entries: DayEntry[]): number | undefined {
  const d = daysLate(e.date, e.eveningAt);
  if (d !== 1 || !e.eveningAt) return d;
  const next = entries.find((x) => x.date === addDaysISO(e.date, 1));
  return next?.morningAt && next.morningAt < e.eveningAt ? 1 : 0;
}

function addDaysISO(date: string, n: number): string {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + n);
  return todayISO(d);
}

export const isLate = (e: DayEntry) => (daysLate(e.date, e.eveningAt) ?? 0) >= 2;

/**
 * Hours with someone: from the time use line when it lists who you were with
 * (someone missing from a line that lists others counts as 0), otherwise the rough choice.
 */
function hoursWith(e: DayEntry, key: string, choice: number | undefined): number | undefined {
  const t = parseTimeUse(e.timeUse);
  if (t?.with[key] !== undefined) return t.with[key];
  if (t && (t.withNone || Object.keys(t.with).length)) return 0;
  return choice === undefined ? undefined : TIME_TOGETHER[choice]?.hours;
}

export const partnerHours = (e: DayEntry) => {
  const t = parseTimeUse(e.timeUse);
  const key = ["gf", "bf", "partner"].find((k) => t?.with[k] !== undefined) ?? "gf";
  return hoursWith(e, key, e.partnerTime);
};
export const friendsHours = (e: DayEntry) => hoursWith(e, "friends", e.friendsTime);
export const familyHours = (e: DayEntry) => hoursWith(e, "family", e.familyTime);

/**
 * Hours slept the night before this day. The time audit's day starts at the Sleep
 * event, so the Sleep share of this day's time use line is last night's sleep.
 */
export function sleepHoursOf(e: DayEntry): number | undefined {
  return areaHours(e, "Sleep");
}

/** Minutes of exercise, from the Exercise hours. */
export function exerciseMinutes(e: DayEntry): number | undefined {
  const h = areaHours(e, "Exercise");
  return h === undefined ? undefined : Math.round(h * 60);
}

/** Screen time from the time use line, for finished days only (a day logged "so far" would undercount). */
const finishedScreen = (e: DayEntry) => { const t = parseTimeUse(e.timeUse); return t?.screen && !t.screen.soFar ? t : undefined; };
export const phoneHours = (e: DayEntry) => screenHours(finishedScreen(e), "phone");
export const laptopHours = (e: DayEntry) => screenHours(finishedScreen(e), "laptop");
export const videoSocialHours = (e: DayEntry) => socialHours(finishedScreen(e));
export const phoneUnlocks = (e: DayEntry) => finishedScreen(e)?.screen?.unlocks;

/** A number the statistics can work with, read from an entry. */
export interface Factor {
  key: string;
  label: string;
  get: (e: DayEntry) => number | undefined;
  higherIsBetter?: boolean;
}

const field = (key: keyof DayEntry) => (e: DayEntry) => (typeof e[key] === "number" ? (e[key] as number) : undefined);

export const FACTORS: Factor[] = [
  { key: "sleepHours", label: "Sleep hours", get: sleepHoursOf },
  { key: "sleepQuality", label: "Sleep quality", get: field("sleepQuality") },
  { key: "morningMood", label: "Mood on waking", get: field("morningMood") },
  { key: "rested", label: "Feeling rested on waking", get: field("rested") },
  { key: "wakeEase", label: "Ease of getting up", get: field("wakeEase") },
  { key: "energy", label: "Energy", get: field("energy") },
  { key: "stress", label: "Stress", get: field("stress") },
  { key: "present", label: "Being present", get: field("present") },
  { key: "rushed", label: "Feeling rushed", get: field("rushed") },
  { key: "workload", label: "Workload", get: field("workload") },
  { key: "partner", get label() { return `Relationship with ${partnerWord()}`; }, get: field("partner") },
  { key: "partnerHours", get label() { return `Time with ${partnerWord()}`; }, get: partnerHours },
  { key: "friends", label: "Relationships with friends", get: field("friends") },
  { key: "friendsHours", label: "Time with friends", get: friendsHours },
  { key: "family", label: "Relationships with family", get: field("family") },
  { key: "familyHours", label: "Time with family", get: familyHours },
  { key: "exercise", label: "Exercise minutes", get: exerciseMinutes },
  { key: "phoneHours", label: "Phone screen time", get: phoneHours },
  { key: "laptopHours", label: "Laptop screen time", get: laptopHours },
  { key: "videoSocialHours", label: "Time on video and social apps", get: videoSocialHours },
  { key: "phoneUnlocks", label: "Phone unlocks", get: phoneUnlocks },
];

/** Factors for the other areas of life (sleep and exercise are already in FACTORS), added when present. */
export function timeUseFactors(entries: DayEntry[]): Factor[] {
  const areas = TIME_AREAS.filter((a) => a !== "Sleep" && a !== "Exercise" && entries.some((e) => (areaHours(e, a) ?? 0) > 0));
  return areas.map((a) => ({ key: "tu:" + a.toLowerCase(), label: `Hours of ${a.toLowerCase()}`, get: (e: DayEntry) => areaHours(e, a) }));
}
