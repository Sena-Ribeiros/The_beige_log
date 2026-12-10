// Reads the one-line summary from the time use audit skill, for example:
// 2026-12-08 | day 24.5h | Sleep 30%, Artistic Hobby 8%, Mental Hobby (learning) 4%, PhD 31%, Physical Hobby 6% | with gf 8%, friends 8% | unlogged 5%
// Category names are whatever the calendars are called. Items are separated by
// ", " and the last word of each item is the amount. Percentages are of the day
// length; plain hours ("PhD 6.5h") and minutes ("Gym 45min") also work.
// An optional last section holds screen time from ActivityWatch:
// "screen: phone 6.1h, laptop 0.7h, YouTube 1.4h, Instagram 1.1h, other social 0.2h, unlocks 83"
// or, for a day still going, "screen so far 21:30: phone 2.6h, ...".

export interface TimeUse {
  date?: string;
  dayHours: number;
  categories: Record<string, number>; // hours
  with: Record<string, number>; // hours, keys like gf, friends, family, colleagues
  withNone: boolean;
  unloggedHours?: number;
  screen?: ScreenTime;
}

export interface ScreenTime {
  hours: Record<string, number>; // phone, laptop, YouTube, Instagram, other social, ...
  unlocks?: number;
  soFar?: string; // "21:30" when the day was not finished yet
}

const cache = new Map<string, TimeUse | undefined>();

export function parseTimeUse(line: string | undefined): TimeUse | undefined {
  if (!line || !line.trim()) return undefined;
  if (cache.has(line)) return cache.get(line);
  const result = parse(line);
  cache.set(line, result);
  return result;
}

function amount(value: string, unit: string, dayHours: number): number {
  const v = parseFloat(value.replace(",", "."));
  if (unit === "%") return (v / 100) * dayHours;
  if (unit.startsWith("m")) return v / 60;
  return v;
}

const ITEM = /^(.*\S)\s+([\d.,]+)\s*(%|hours?|h|minutes?|min|m)$/i;

function parse(line: string): TimeUse | undefined {
  const out: TimeUse = { dayHours: 24, categories: {}, with: {}, withNone: false };
  const parts = line.split("|").map((p) => p.trim()).filter(Boolean);
  const dayPart = parts.find((p) => /^day\s+[\d.,]+\s*h/i.test(p));
  if (dayPart) out.dayHours = parseFloat(dayPart.replace(/^day\s+/i, "").replace(",", "."));
  let found = false;
  for (const part of parts) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(part)) { out.date = part; continue; }
    if (part === dayPart) continue;
    if (/^screen\b/i.test(part)) { out.screen = parseScreen(part); continue; }
    const isWith = /^with\b/i.test(part);
    if (isWith && /^with\s+none\b/i.test(part)) { out.withNone = true; continue; }
    for (const raw of part.replace(/^with\s+/i, "").split(/,\s+/)) {
      const m = raw.trim().match(ITEM);
      if (!m) continue;
      const name = m[1].trim();
      const hours = amount(m[2], m[3].toLowerCase(), out.dayHours);
      found = true;
      if (isWith) out.with[name.toLowerCase()] = hours;
      else if (name.toLowerCase() === "unlogged") out.unloggedHours = hours;
      else out.categories[name] = (out.categories[name] ?? 0) + hours;
    }
  }
  return found || out.date ? out : undefined;
}

function parseScreen(part: string): ScreenTime {
  const sc: ScreenTime = { hours: {} };
  const m0 = part.match(/^screen(?:\s+so\s+far(?:\s+(?:until\s+)?(\d{1,2}:\d{2}))?)?\s*:?\s*(.*)$/i);
  if (m0?.[1]) sc.soFar = m0[1];
  const body = m0?.[2] ?? "";
  for (const raw of body.split(/,\s+/)) {
    const m = raw.trim().match(/^(.*\S)\s+([\d.,]+)\s*(h|hours?|m|min|minutes?)?$/i);
    if (!m) continue;
    const name = m[1].trim(), v = parseFloat(m[2].replace(",", "."));
    if (/^unlocks?$/i.test(name)) sc.unlocks = v;
    else sc.hours[name] = m[3] && m[3].toLowerCase().startsWith("m") ? v / 60 : v;
  }
  return sc;
}

/** Hours of screen time under a name (phone, laptop, YouTube...), any capitals. */
export function screenHours(t: TimeUse | undefined, name: string): number | undefined {
  if (!t?.screen) return undefined;
  const key = Object.keys(t.screen.hours).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : t.screen.hours[key];
}

/** Hours of video and social apps: everything except the phone and laptop totals and messaging. */
export function socialHours(t: TimeUse | undefined): number | undefined {
  if (!t?.screen) return undefined;
  const xs = Object.entries(t.screen.hours).filter(([k]) => !/^(phone|laptop|messaging)$/i.test(k));
  return xs.length ? xs.reduce((a, [, v]) => a + v, 0) : undefined;
}

/** Hours in a category, matching the name without caring about capitals. */
export function categoryHours(t: TimeUse, name: string): number | undefined {
  const key = Object.keys(t.categories).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : t.categories[key];
}

// Which time use category counts as exercise. Saved in the log file's settings.
let exerciseCategory: string | undefined;
export function setExerciseCategory(name: string | undefined) {
  exerciseCategory = name;
}

const EXERCISE_GUESSES = [/^exercise$/i, /physical/i, /sport/i, /gym/i, /exercise/i, /^body$/i];

/** The category used for exercise: the one chosen in the app, or a good guess from its name. */
export function exerciseCategoryFor(t: TimeUse): string | undefined {
  if (exerciseCategory) return exerciseCategory;
  for (const re of EXERCISE_GUESSES) {
    const k = Object.keys(t.categories).find((c) => re.test(c));
    if (k) return k;
  }
  return undefined;
}

/** Every category name seen in a set of time use lines, most used first. */
export function allCategories(lines: (string | undefined)[]): string[] {
  const counts = new Map<string, number>();
  for (const l of lines) {
    const t = parseTimeUse(l);
    if (t) for (const k of Object.keys(t.categories)) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

export function describeTimeUse(t: TimeUse): string {
  const fmt = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`);
  const cats = Object.entries(t.categories).map(([k, h]) => `${k} ${fmt(h)}`);
  const withs = Object.entries(t.with).map(([k, h]) => `${k === "gf" ? "girlfriend" : k === "bf" ? "boyfriend" : k} ${fmt(h)}`);
  const screen = t.screen && Object.keys(t.screen.hours).length
    ? `screen${t.screen.soFar ? ` until ${t.screen.soFar}` : ""}: ` + Object.entries(t.screen.hours).map(([k, h]) => `${k} ${fmt(h)}`).join(", ") + (t.screen.unlocks !== undefined ? `, ${t.screen.unlocks} unlocks` : "")
    : "";
  return [cats.join(", "), withs.length ? "with " + withs.join(", ") : t.withNone ? "no social time" : "", screen].filter(Boolean).join(" · ");
}
