// Made-up data for trying the app. It is generated, never saved, and never
// based on a real journal.

import { BeigeLog, DayEntry, emptyLog, todayISO } from "./model";
import { addDays } from "./stats";

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function demoLog(days = 220): BeigeLog {
  const r = rng(7);
  const gauss = () => (r() + r() + r() + r() - 2) * 1.2;
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(v)));
  const log = emptyLog();
  const end = todayISO();
  const start = addDays(end, -days + 1);
  const moveDate = addDays(start, 70);
  const tripStart = addDays(start, 140), tripEnd = addDays(start, 149);
  let carry = 0;
  let prevAlcohol = false;

  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    if (r() < 0.12) { prevAlcohol = false; continue; } // skipped days, like real life
    const dow = new Date(date + "T12:00:00").getDay();
    const weekend = dow === 0 || dow === 6;
    const onTrip = date >= tripStart && date <= tripEnd;
    const sleep = Math.round((7 + gauss() * 0.8 + (weekend ? 0.6 : 0)) * 4) / 4;
    const workload = onTrip ? 1 : clamp(weekend ? 2 + gauss() * 0.5 : 3.4 + gauss() * 0.7, 1, 5);
    const stress = clamp(workload * 0.6 + 1 + gauss() * 0.6, 1, 5);
    const climbing = r() < (weekend ? 0.5 : 0.2);
    const sawFriends = r() < (weekend ? 0.65 : 0.25);
    const alcohol = sawFriends && r() < 0.35;
    const sick = r() < 0.04;
    const afterMove = date >= moveDate;
    let mood = 4.9 + (sleep - 7) * 0.7 - (stress - 3) * 0.5 + (climbing ? 0.8 : 0) + (sawFriends ? 0.6 : 0)
      - (prevAlcohol ? 0.9 : 0) + (afterMove ? 0.8 : 0) + (onTrip ? 1.0 : 0) - (sick ? 2 : 0) + carry * 0.3 + gauss() * 0.9;
    mood = clamp(mood, 1, 10);
    carry = mood - 6;
    const e: DayEntry = {
      date,
      mood,
      moodVsUsual: clamp((mood - 6) / 1.5, -2, 2),
      energy: clamp(2.5 + (sleep - 7) * 0.5 + gauss() * 0.6, 1, 5),
      stress,
      sleepHours: sleep,
      sleepQuality: clamp(3 + (sleep - 7) * 0.6 + gauss() * 0.6, 1, 5),
      workload,
      partner: clamp(4 + gauss() * 0.6 - (stress > 4 ? 0.7 : 0), 1, 5),
      friends: clamp((sawFriends ? 4 : 3) + gauss() * 0.5, 1, 5),
      sawFriends,
      activities: [climbing && "climbing", r() < 0.3 && "reading", r() < 0.15 && "guitar"].filter(Boolean) as string[],
      tags: [alcohol && "alcohol", onTrip && "travel", sick && "sick", !weekend && workload >= 5 && "deadline"].filter(Boolean) as string[],
      highPoint: mood >= 7 ? ["Long walk by the river", "Great climbing session", "Dinner with friends", "A paper finally clicked"][Math.floor(r() * 4)] : undefined,
      lowPoint: mood <= 4 ? ["Couldn't focus at all", "Argument over nothing", "Felt tired all day", "Experiment failed again"][Math.floor(r() * 4)] : undefined,
      updatedAt: new Date().toISOString(),
    };
    if (date === moveDate) e.journal = "We moved to a new flat today. Boxes everywhere, but it already feels lighter here.";
    else if (i === 175) e.journal = "Started a new course in ceramics tonight. Nervous but excited.";
    else if (r() < 0.15) e.journal = "Made-up journal text for the demo. Nothing here is real.";
    log.entries.push(e);
    prevAlcohol = alcohol;
  }
  log.events.push(
    { id: "demo1", date: moveDate, title: "Moved to the new flat", category: "Home and moves" },
    { id: "demo2", date: tripStart, endDate: tripEnd, title: "Summer trip", category: "Other" },
  );
  log.checkins.push({ date: addDays(start, 40), swls: [4, 4, 5, 4, 3], phq9: [1, 1, 1, 2, 0, 1, 1, 0, 0], gad7: [1, 2, 1, 1, 0, 1, 0] });
  log.checkins.push({ date: addDays(start, 100), swls: [5, 5, 5, 5, 4], phq9: [0, 1, 1, 1, 0, 0, 1, 0, 0], gad7: [1, 1, 1, 0, 0, 1, 0] });
  return log;
}
