// Reads the one-line summary from the time use audit skill, for example:
// 2026-12-04 | day 24.5h | sleep 30%, phd 31%, leisure 16%, body 6% | with gf 8%, friends 8% | unlogged 5%
// Percentages are of the day length. Plain hours ("phd 6.5h", "exercise 45min") also work.

export interface TimeUse {
  date?: string;
  dayHours: number;
  categories: Record<string, number>; // hours
  with: Record<string, number>; // hours, keys like gf, friends, family, colleagues
  withNone: boolean;
  unloggedHours?: number;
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

function parse(line: string): TimeUse | undefined {
  const out: TimeUse = { dayHours: 24, categories: {}, with: {}, withNone: false };
  const parts = line.split("|").map((p) => p.trim()).filter(Boolean);
  const dayPart = parts.find((p) => /^day\s+[\d.,]+\s*h/i.test(p));
  if (dayPart) out.dayHours = parseFloat(dayPart.replace(/^day\s+/i, "").replace(",", "."));
  const item = /([a-z][a-z-]*)\s+([\d.,]+)\s*(%|hours?|h|minutes?|min|m)(?![a-z])/gi;
  let found = false;
  for (const part of parts) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(part)) { out.date = part; continue; }
    if (part === dayPart) continue;
    if (/^with\b/i.test(part)) {
      if (/^with\s+none\b/i.test(part)) out.withNone = true;
      for (const m of part.replace(/^with\s+/i, "").matchAll(item)) {
        out.with[m[1].toLowerCase()] = amount(m[2], m[3].toLowerCase(), out.dayHours);
        found = true;
      }
      continue;
    }
    for (const m of part.matchAll(item)) {
      const key = m[1].toLowerCase();
      const hours = amount(m[2], m[3].toLowerCase(), out.dayHours);
      if (key === "unlogged") out.unloggedHours = hours;
      else if (key !== "day") out.categories[key] = (out.categories[key] ?? 0) + hours;
      found = true;
    }
  }
  return found || out.date ? out : undefined;
}

export function describeTimeUse(t: TimeUse): string {
  const fmt = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`);
  const cats = Object.entries(t.categories).map(([k, h]) => `${k} ${fmt(h)}`);
  const withs = Object.entries(t.with).map(([k, h]) => `${k === "gf" ? "girlfriend" : k} ${fmt(h)}`);
  return [cats.join(", "), withs.length ? "with " + withs.join(", ") : t.withNone ? "no social time" : ""].filter(Boolean).join(" · ");
}
