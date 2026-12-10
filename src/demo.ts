// Made-up data for trying the app. It is generated, never saved, and never
// based on a real journal.

import { BeigeLog, DayEntry, emptyLog, todayISO } from "./model";
import { addDays } from "./stats";
import { THOUGHTS } from "./thoughts";

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function demoLog(days = 300): BeigeLog {
  const r = rng(11);
  const gauss = () => (r() + r() + r() + r() - 2) * 1.2;
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(v)));
  const log = emptyLog();
  log.settings = { habits: [
    { id: "h-stretch", name: "Stretching in the morning", kind: "good" },
    { id: "h-phone", name: "Phone in bed", kind: "bad" },
  ] };
  const end = todayISO();
  const start = addDays(end, -days + 1);
  const moveDate = addDays(start, 90);
  const tripStart = addDays(start, 170), tripEnd = addDays(start, 178);
  const jobDate = addDays(start, 215);
  let carry = 0;
  let prevAlcohol = false;

  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const rough = i > days - 30; // the last weeks get stickier and more changeable, to show the gentle flag
    if (r() < (rough ? 0.08 : 0.12)) { prevAlcohol = false; continue; } // skipped days, like real life
    const dow = new Date(date + "T12:00:00").getDay();
    const weekend = dow === 0 || dow === 6;
    const onTrip = date >= tripStart && date <= tripEnd;
    const sleep = Math.round((7 + gauss() * 0.8 + (weekend ? 0.5 : 0)) * 4) / 4;
    const workload = onTrip ? 1 : clamp(weekend ? 2 + gauss() * 0.5 : 3.3 + gauss() * 0.7 + (date >= jobDate ? 0.4 : 0), 1, 5);
    const rushed = clamp(workload * 0.7 + 0.6 + gauss() * 0.6, 1, 5);
    const stress = clamp(workload * 0.5 + rushed * 0.2 + 0.6 + gauss() * 0.6, 1, 5);
    const exercise = r() < (weekend ? 0.55 : 0.3) ? Math.round(30 + r() * 60) : 0;
    const friendsH = r() < (weekend ? 0.6 : 0.25) ? 1 + r() * 4 : 0;
    const familyH = r() < (weekend ? 0.3 : 0.08) ? 1 + r() * 3 : 0;
    const gfH = onTrip ? 10 : r() < 0.8 ? 0.5 + r() * (weekend ? 7 : 3) : 0;
    const present = clamp(3 + gauss() * 0.8 - (stress - 3) * 0.3 + (exercise ? 0.4 : 0), 1, 5);
    const alcohol = friendsH > 0 && r() < 0.35;
    const sick = r() < 0.04;
    const morning = clamp(5.5 + (sleep - 7) * 0.8 + carry * (rough ? 0.6 : 0.3) + gauss() * 0.9 - (prevAlcohol ? 0.8 : 0), 1, 10);
    let mood = 4.4 + morning * 0.25 + (sleep - 7) * 0.4 - (stress - 3) * 0.45 + (exercise ? 0.6 : 0) + (friendsH ? 0.5 : 0)
      + (present - 3) * 0.4 - (prevAlcohol ? 0.6 : 0) + (date >= moveDate ? 0.6 : 0) + (onTrip ? 0.9 : 0) - (sick ? 2 : 0)
      + carry * (rough ? 0.55 : 0.25) + gauss() * (rough ? 1.6 : 0.8);
    mood = clamp(mood, 1, 10);
    carry = mood - 6;
    const total = 24;
    const pct = (h: number) => Math.round((h / total) * 100);
    const work = onTrip ? 0 : weekend ? r() * 2 : 6 + workload;
    const timeUse = `${date} | day ${total}h | Sleep ${pct(sleep)}%, PhD ${pct(work)}%` + (exercise ? `, Physical Hobby ${pct(exercise / 60)}%` : "") + `, Artistic Hobby ${pct(2 + r() * 3)}%, Logistics ${pct(1 + r())}% | ` +
      (gfH || friendsH || familyH ? "with " + [gfH ? `gf ${pct(gfH)}%` : "", friendsH ? `friends ${pct(friendsH)}%` : "", familyH ? `family ${pct(familyH)}%` : ""].filter(Boolean).join(", ") : "with none") + ` | unlogged ${clamp(r() * 8, 0, 10)}%` +
      (i >= days - 60 ? ` | screen: phone ${(2 + stress * 0.6 + r() * 2).toFixed(1)}h, laptop ${(0.5 + r() * 2).toFixed(1)}h, YouTube ${(0.5 + r() * 1.5).toFixed(1)}h, Instagram ${(0.3 + r()).toFixed(1)}h, unlocks ${Math.round(50 + r() * 60)}` : "");
    const late = r() < 0.06 ? 2 + Math.floor(r() * 3) : r() < 0.2 ? 1 : 0;
    const at = (d: number, hour: number) => new Date(`${addDays(date, d)}T${String(hour).padStart(2, "0")}:15:00`).toISOString();
    const e: DayEntry = {
      date,
      morningMood: r() < 0.85 ? morning : undefined,
      sleepQuality: clamp(3 + (sleep - 7) * 0.6 + gauss() * 0.6, 1, 5),
      rested: i < days - 100 ? undefined : clamp(3 + (sleep - 7) * 0.8 + gauss() * 0.6, 1, 5),
      wakeEase: clamp(3 + (sleep - 7) * 0.7 + gauss() * 0.7, 1, 5),
      wakeHow: i < days - 100 ? undefined : sleep >= 7.8 ? (r() < 0.6 ? 1 : 2) : sleep < 6.3 ? (r() < 0.5 ? 4 : 6) : 2 + Math.floor(r() * 2),
      habits: i < days - 120 ? undefined : [r() < (weekend ? 0.3 : 0.6) && "h-stretch", r() < 0.35 && "h-phone"].filter(Boolean) as string[],
      thoughtId: THOUGHTS[Math.floor(r() * THOUGHTS.length)].id,
      mood,
      energy: clamp(2.6 + (sleep - 7) * 0.5 + (exercise ? 0.4 : 0) + gauss() * 0.6, 1, 5),
      stress, present, rushed, workload,
      partner: clamp(4 + gauss() * 0.6 - (stress > 4 ? 0.7 : 0), 1, 5),
      partnerTime: gfH === 0 ? 0 : gfH < 1 ? 1 : gfH < 3 ? 2 : gfH < 6 ? 3 : 4,
      friends: clamp((friendsH ? 4 : 3) + gauss() * 0.5, 1, 5),
      friendsTime: friendsH === 0 ? 0 : friendsH < 1 ? 1 : friendsH < 3 ? 2 : 3,
      family: clamp((familyH ? 4 : 3.4) + gauss() * 0.5, 1, 5),
      familyTime: familyH === 0 ? 0 : familyH < 1 ? 1 : familyH < 3 ? 2 : 3,
      activities: [exercise && (r() < 0.6 ? "climbing" : "gym"), r() < 0.3 && "reading", r() < 0.15 && "guitar"].filter(Boolean) as string[],
      tags: [alcohol && "alcohol", onTrip && "travel", sick && "sick", !weekend && workload >= 5 && "deadline"].filter(Boolean) as string[],
      highPoint: mood >= 7 ? ["Long walk by the river", "Great climbing session", "Dinner with friends", "A paper finally clicked"][Math.floor(r() * 4)] : undefined,
      lowPoint: mood <= 4 ? ["Couldn't focus at all", "Argument over nothing", "Felt tired all day", "Experiment failed again"][Math.floor(r() * 4)] : undefined,
      timeUse: i < days - 1 ? timeUse : undefined,
      timeUseAnalysis: i < days - 1 && i > days - 15 ? "Made-up analysis for the demo. A typical day: most waking time went to the PhD, with a short block of hobby time in the evening." : undefined,
      morningAt: at(0, 8),
      eveningAt: at(late, 22),
      updatedAt: at(late, 22),
    };
    if (date === moveDate) e.journal = "We moved to a new flat today. Boxes everywhere, but it already feels lighter here.";
    else if (i === 250) e.journal = "Started a new course in ceramics tonight. Nervous but excited.";
    else if (r() < 0.12) e.journal = "Made-up journal text for the demo. Nothing here is real.";
    log.entries.push(e);
    prevAlcohol = alcohol;
  }
  log.events.push(
    { id: "demo1", date: moveDate, title: "Moved to the new flat", category: "Home and moves", size: 3, feel: "good" },
    { id: "demo2", date: tripStart, endDate: tripEnd, title: "Summer trip", category: "Other", size: 1, feel: "good" },
    { id: "demo3", date: jobDate, title: "Started the new project", category: "Work and studies", size: 2, feel: "mixed" },
  );
  log.checkins.push(
    { date: addDays(start, 40), swls: [4, 4, 5, 4, 3], phq9: [1, 1, 1, 2, 0, 1, 1, 0, 0], gad7: [1, 2, 1, 1, 0, 1, 0] },
    { date: addDays(start, 100), swls: [5, 5, 5, 5, 4], phq9: [0, 1, 1, 1, 0, 0, 1, 0, 0], gad7: [1, 1, 1, 0, 0, 1, 0] },
    { date: addDays(start, 160), swls: [5, 5, 6, 5, 4], phq9: [0, 0, 1, 1, 0, 0, 0, 0, 0], gad7: [1, 1, 0, 0, 0, 1, 0] },
    { date: addDays(start, 230), swls: [4, 5, 5, 5, 4], phq9: [1, 1, 1, 1, 1, 0, 1, 0, 0], gad7: [2, 1, 2, 1, 0, 1, 1] },
  );
  const lastMonday = (() => { let d = addDays(end, -7); while (new Date(d + "T12:00:00").getDay() !== 1) d = addDays(d, -1); return d; })();
  const now = new Date().toISOString();
  log.reviews = [];
  for (const back of [0, 7]) {
    const mon = addDays(lastMonday, -back);
    log.reviews.push(
      { start: mon, end: addDays(mon, 1), title: "Start of the week", text: "Made-up review for the demo.\n\nMonday and Tuesday went mostly to the PhD, about 14 hours, with a climbing session on Tuesday evening.", updatedAt: now },
      { start: mon, end: addDays(mon, 4), title: "Work week", text: "Made-up review for the demo.\n\nAbout 31 hours of PhD work across five days. Wednesday was the longest day; Friday had the most free time.", updatedAt: now },
      { start: mon, end: addDays(mon, 6), title: "Full week", text: "Made-up review for the demo.\n\nAbout 38 hours went to the PhD over the week, a little more than usual, and evenings were short. Sleep held at around 7 hours.", updatedAt: now },
    );
  }
  return log;
}
