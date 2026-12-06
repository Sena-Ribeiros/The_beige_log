// Finds journal sentences that sound like a big life change, so they can be
// turned into life events with one click. This is simple pattern matching that
// runs on your computer; nothing is sent anywhere.

import { BeigeLog, EventCategory } from "./model";

interface Pattern {
  re: RegExp;
  category: EventCategory;
}

const PATTERNS: Pattern[] = [
  { re: /\b(started|starting|start) (a |my )?(new )?(job|position|phd|master'?s|degree|internship|course|postdoc)\b/i, category: "Work and studies" },
  { re: /\b(got|accepted|offered) (the |a )?(job|position|offer|grant|scholarship)\b/i, category: "Work and studies" },
  { re: /\b(quit|left|lost) (my )?(job|position|lab)\b/i, category: "Work and studies" },
  { re: /\b(defended|graduated|submitted my thesis|finished my (phd|degree|thesis))\b/i, category: "Work and studies" },
  { re: /\b(moved|moving) (in|out|to|into|house|flat|apartment)\b/i, category: "Home and moves" },
  { re: /\b(new (flat|apartment|house|room))\b/i, category: "Home and moves" },
  { re: /\b(broke up|break ?up|split up|got engaged|got married|moved in together|started dating|anniversary)\b/i, category: "Relationships" },
  { re: /\b(diagnosed|surgery|hospital|injur(ed|y)|started (therapy|medication|meds)|stopped (therapy|medication|meds))\b/i, category: "Health" },
  { re: /\b(passed away|died|funeral|was born|pregnan(t|cy))\b/i, category: "Family" },
  { re: /\b(raise|salary|debt|loan|bought a (car|house|flat))\b/i, category: "Money" },
];

export interface EventSuggestion {
  date: string;
  sentence: string;
  category: EventCategory;
  key: string; // stable id, so dismissed suggestions stay dismissed
}

const DISMISSED_KEY = "beige-log.dismissed-suggestions";

export function dismissed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function dismiss(key: string) {
  const s = dismissed();
  s.add(key);
  localStorage.setItem(DISMISSED_KEY, JSON.stringify([...s]));
}

export function suggestEvents(log: BeigeLog): EventSuggestion[] {
  const known = new Set(log.events.map((e) => e.date));
  const skip = dismissed();
  const out: EventSuggestion[] = [];
  for (const e of log.entries) {
    const text = [e.journal, e.highPoint, e.lowPoint].filter(Boolean).join(" ");
    if (!text || known.has(e.date)) continue;
    for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
      const hit = PATTERNS.find((p) => p.re.test(sentence));
      if (!hit) continue;
      const key = `${e.date}:${sentence.slice(0, 40)}`;
      if (skip.has(key)) continue;
      out.push({ date: e.date, sentence: sentence.trim(), category: hit.category, key });
      break; // one suggestion per day is enough
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
