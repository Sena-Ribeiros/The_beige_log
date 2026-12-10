// Words and example sentences for every rating, so you pick the description
// that fits instead of a number. Numbers are only stored behind the scenes.

export interface Anchor {
  value: number;
  label: string;
  text: string;
}

const make = (rows: [string, string][], start = 1): Anchor[] => rows.map(([label, text], i) => ({ value: start + i, label, text }));

export const MOOD_DAY = make([
  ["Awful", "One of the worst days I can remember. Everything felt heavy."],
  ["Very bad", "A really hard day. Getting through it took effort."],
  ["Bad", "Mostly a bad day, with little that felt good."],
  ["Low", "More down than up. Things felt flat or heavy."],
  ["Meh", "Not bad, not good. Slightly on the grey side."],
  ["Okay", "An ordinary, decent day. Nothing much to complain about."],
  ["Good", "A good day. I felt fine and had some nice moments."],
  ["Very good", "A really good day. I felt light and engaged."],
  ["Great", "A great day I would happily live again."],
  ["Wonderful", "One of the best days in a long time."],
]);

export const MOOD_MORNING = make([
  ["Awful", "I woke up feeling terrible and dreading the day."],
  ["Very bad", "Heavy and low; getting out of bed was hard."],
  ["Bad", "In a bad mood from the start."],
  ["Low", "A bit down or flat on waking."],
  ["Meh", "Neutral, slightly on the grey side."],
  ["Okay", "Fine. A normal start to the day."],
  ["Good", "In a good mood and ready for the day."],
  ["Very good", "Light and positive from the moment I woke up."],
  ["Great", "Really happy and looking forward to the day."],
  ["Wonderful", "I woke up feeling wonderful."],
]);

export const ENERGY = make([
  ["Drained", "I could barely get going."],
  ["Low", "Sluggish; everything took extra effort."],
  ["Steady", "Normal energy for everyday things."],
  ["Lively", "Energetic; I wanted to do things."],
  ["Buzzing", "Full of energy, almost restless."],
]);

export const STRESS = make([
  ["Calm", "Relaxed; nothing was weighing on me."],
  ["Mild", "A few things on my mind, but easy to handle."],
  ["Tense", "Noticeably stressed; it came back several times."],
  ["High", "Stress shaped most of my day."],
  ["Overwhelmed", "I felt overwhelmed and couldn't switch off."],
]);

export const PRESENT = make([
  ["Elsewhere", "My mind was somewhere else almost all day."],
  ["Mostly elsewhere", "I was often lost in thoughts or worries."],
  ["Mixed", "About half the time I was really in what I was doing."],
  ["Mostly present", "I was mostly focused on what I was doing."],
  ["Fully present", "I was absorbed in the moment for most of the day."],
]);

export const RUSHED = make([
  ["Not at all", "I had time to spare."],
  ["A little", "A few rushed moments, but mostly fine."],
  ["Somewhat", "I was often watching the clock."],
  ["Very", "Rushing from one thing to the next."],
  ["Completely", "No time to breathe all day."],
]);

export const WORKLOAD = make([
  ["Very light", "Almost no work, or a day off."],
  ["Light", "Some work, with plenty of slack."],
  ["Normal", "A regular working day."],
  ["Heavy", "A long or intense day with little slack."],
  ["Very heavy", "Crushing load; deadline mode."],
]);

/**
 * Consensus Sleep Diary, morning version, item 10 (Carney et al. 2012, Sleep 35:287).
 * Question and answers in their published wording, so no example sentences.
 */
export const RESTED_QUESTION = "How rested or refreshed did you feel when you woke-up for the day?";
export const RESTED: Anchor[] = ["Not at all rested", "Slightly rested", "Somewhat rested", "Well-rested", "Very well-rested"].map((label, i) => ({ value: i + 1, label, text: "" }));

export const WAKE_EASE = make([
  ["Very hard", "I could barely get out of bed; it took a big effort."],
  ["Hard", "Getting up took real effort."],
  ["Some effort", "A bit slow, but manageable."],
  ["Easy", "I got up without much trouble."],
  ["Very easy", "I was awake and ready to go."],
]);

/**
 * How the person woke up. Not a scale: each answer is its own kind of morning.
 * "Too early" and "Overslept" mean waking on one's own, without the alarm; snoozing a lot is its own answer.
 */
export const WAKE_HOW: Anchor[] = [
  // Values are what is stored in the log; the list order is how they are shown.
  { value: 1, label: "On my own, on time", text: "No alarm needed; I woke up around when I wanted." },
  { value: 5, label: "On my own, too early", text: "Without the alarm, earlier than I wanted, and I couldn't fall back asleep." },
  { value: 6, label: "On my own, overslept", text: "Without the alarm, later than I wanted (no alarm set, or it didn't ring)." },
  { value: 2, label: "Alarm, up at once", text: "I got up when the alarm rang." },
  { value: 3, label: "Alarm, snoozed a little", text: "One or two snoozes, then up." },
  { value: 4, label: "Alarm, snoozed a lot", text: "Several snoozes, or a long time lying in bed." },
];

export const SLEEP_QUALITY = make([
  ["Terrible", "I barely slept, or kept waking up all night."],
  ["Poor", "Restless, broken sleep."],
  ["Okay", "Fine, but not great."],
  ["Good", "I slept well, with few interruptions."],
  ["Great", "Deep, unbroken sleep."],
]);

export const PARTNER = make([
  ["Strained", "We argued, or felt distant and tense."],
  ["A bit off", "Slightly disconnected or out of sync."],
  ["Fine", "Normal; nothing special either way."],
  ["Warm", "We felt close and got along well."],
  ["Very close", "Really connected; a lovely day together."],
]);

export const FAMILY = make([
  ["Strained", "Tension, conflict or worry with my family."],
  ["Distant", "Little real contact with my family."],
  ["Fine", "Normal contact; nothing special."],
  ["Close", "Some nice moments with my family."],
  ["Very close", "I felt close to my family and supported."],
]);

export const FRIENDS = make([
  ["Lonely", "I felt isolated or let down by friends."],
  ["Distant", "Little real connection with friends."],
  ["Fine", "Normal contact; nothing special."],
  ["Connected", "Some nice moments with friends."],
  ["Very connected", "I felt close to my friends and supported."],
]);

export function anchorLabel(list: Anchor[], v: number | undefined): string {
  if (v === undefined) return "";
  return list.find((a) => a.value === Math.round(v))?.label ?? String(v);
}
