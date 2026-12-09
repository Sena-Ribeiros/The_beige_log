// Thoughts of the day: short findings from mood and wellbeing research, shown
// after the morning check-in in a random order and saved with that day.
// Each one has a topic, so the app can later check whether a thought about,
// say, exercise goes with more exercise that day.

import { BeigeLog } from "./model";

export type ThoughtTopic = "presence" | "exercise" | "sleep" | "social" | "time" | "emotions" | "change" | "memory";

export interface Thought {
  id: string;
  topic: ThoughtTopic;
  text: string;
  source: string;
}

export const THOUGHTS: Thought[] = [
  {
    id: "presence-1", topic: "presence",
    text: "In a study that pinged about 2,250 people through the day, minds wandered almost half the time, and people were less happy while wandering, even to pleasant thoughts. What you do matters less than whether you are really there for it.",
    source: "Killingsworth & Gilbert (2010), Science 330:932",
  },
  {
    id: "presence-2", topic: "presence",
    text: "In the same study, mind wandering tended to come before unhappiness rather than after it. Noticing when your attention drifts, and bringing it back, is a small skill you can practise today.",
    source: "Killingsworth & Gilbert (2010), Science 330:932",
  },
  {
    id: "exercise-1", topic: "exercise",
    text: "Across 1.2 million people, those who exercised reported about 1.5 fewer days of poor mental health a month than similar people who didn't. Sessions of about 45 minutes, 3 to 5 times a week, were linked to the biggest benefit.",
    source: "Chekroud et al. (2018), Lancet Psychiatry 5:739",
  },
  {
    id: "exercise-2", topic: "exercise",
    text: "Team sports, cycling and gym workouts were among the activities most strongly linked to better mental health. More was not always better: very large amounts of exercise went with worse outcomes.",
    source: "Chekroud et al. (2018), Lancet Psychiatry 5:739",
  },
  {
    id: "sleep-snooze", topic: "sleep",
    text: "Snoozing is not as bad as its reputation. In a lab study of regular snoozers, 30 minutes of snoozing barely shortened sleep, did not make morning grogginess worse, and left people slightly sharper on tests right after waking, with no clear effect on mood or cortisol. It may not suit everyone, but if it is your habit, there is little reason to feel guilty about it.",
    source: "Sundelin, Landry & Axelsson (2023), Journal of Sleep Research, e14054",
  },
  {
    id: "sleep-1", topic: "sleep",
    text: "A review of 65 trials with over 8,600 people found that improving sleep improved mental health, including depression, anxiety and stress. The more sleep improved, the larger the benefit.",
    source: "Scott et al. (2021), Sleep Medicine Reviews 60:101556",
  },
  {
    id: "sleep-2", topic: "sleep",
    text: "Sleep is one of the few mood factors backed by experiments, not just correlations. Protecting tonight's sleep is a gift to tomorrow's mood.",
    source: "Scott et al. (2021), Sleep Medicine Reviews 60:101556",
  },
  {
    id: "sleep-3", topic: "sleep",
    text: "When 909 women reconstructed their days hour by hour, a poor night's sleep and deadline pressure lowered how good the whole day felt.",
    source: "Kahneman et al. (2004), Science 306:1776",
  },
  {
    id: "social-1", topic: "social",
    text: "Across 148 studies and about 300,000 people, those with stronger social relationships had about 50% higher odds of survival, an effect comparable to quitting smoking.",
    source: "Holt-Lunstad, Smith & Layton (2010), PLoS Medicine 7:e1000316",
  },
  {
    id: "social-2", topic: "social",
    text: "How connected people were, and how good those connections were, predicted health better than simple facts such as living alone. Who could you really connect with today?",
    source: "Holt-Lunstad, Smith & Layton (2010), PLoS Medicine 7:e1000316",
  },
  {
    id: "social-3", topic: "social",
    text: "When people rebuilt their day episode by episode, intimate time and socialising were the most pleasant parts, and commuting and working among the least.",
    source: "Kahneman et al. (2004), Science 306:1776",
  },
  {
    id: "time-1", topic: "time",
    text: "People who spent money to save time, for example paying for a chore they disliked, reported higher life satisfaction, largely because they felt less pressed for time.",
    source: "Whillans et al. (2017), PNAS 114:8523",
  },
  {
    id: "time-2", topic: "time",
    text: "In a field experiment, a purchase that saved time lifted people's mood more than a material purchase. Is there something you could take off your plate today?",
    source: "Whillans et al. (2017), PNAS 114:8523",
  },
  {
    id: "emotions-1", topic: "emotions",
    text: "Pleasant and unpleasant feelings are partly independent of each other. A day can hold both joy and worry, and one does not cancel the other.",
    source: "Watson, Clark & Tellegen (1988), J Pers Soc Psychol 54:1063",
  },
  {
    id: "emotions-2", topic: "emotions",
    text: "Feelings can be placed on two axes: how pleasant they are and how activated you feel. Low mood with high energy feels tense; low mood with low energy feels depleted, and each asks for something different.",
    source: "Russell (1980), J Pers Soc Psychol 39:1161",
  },
  {
    id: "emotions-3", topic: "emotions",
    text: "Moods that stick, carrying over strongly from one moment to the next, were more common in adolescents with depression. Noticing that a mood is lingering is the first step to letting it move.",
    source: "Kuppens, Allen & Sheeber (2010), Psychological Science 21:984",
  },
  {
    id: "emotions-4", topic: "emotions",
    text: "Across 79 studies, lower wellbeing went with moods that swing more, jump more from day to day and stay stuck for longer. Steadiness is part of feeling well, not only being up.",
    source: "Houben, Van Den Noortgate & Kuppens (2015), Psychological Bulletin 141:901",
  },
  {
    id: "change-1", topic: "change",
    text: "After big life events, most people's wellbeing drifts back towards where it was, though the speed differs a lot between events. A new stage of life shouldn't be judged by its first weeks alone.",
    source: "Luhmann et al. (2012), J Pers Soc Psychol 102:592",
  },
  {
    id: "change-2", topic: "change",
    text: "Daily mood and overall life satisfaction react differently to big changes: one can recover while the other is still adjusting.",
    source: "Luhmann et al. (2012), J Pers Soc Psychol 102:592",
  },
  {
    id: "change-3", topic: "change",
    text: "Even welcome changes ask something of us. On the classic life change scale, getting married scored 50 out of 100, and changing jobs about 36.",
    source: "Holmes & Rahe (1967), J Psychosom Res 11:213",
  },
  {
    id: "memory-1", topic: "memory",
    text: "Memory leans towards peaks, recent days and how we feel right now. Writing things down on the day gives a truer picture than looking back later.",
    source: "Shiffman, Stone & Hufford (2008), Annu Rev Clin Psychol 4:1",
  },
  {
    id: "memory-2", topic: "memory",
    text: "People tend to skip logging on bad days, so gaps carry information too. Logging even a rough day helps you see the whole picture.",
    source: "Shiffman, Stone & Hufford (2008), Annu Rev Clin Psychol 4:1",
  },
  {
    id: "memory-3", topic: "memory",
    text: "How satisfied you are with your life as a whole is a slower, more considered judgement than how today feels. A hard day doesn't have to change the bigger picture.",
    source: "Diener et al. (1985), J Pers Assess 49:71",
  },
];

export const thoughtById = (id?: string) => THOUGHTS.find((t) => t.id === id);

/** Picks a thought at random, without repeating any until all have been shown. */
export function pickThought(log: BeigeLog): Thought {
  const recent = new Set<string>();
  for (const e of [...log.entries].sort((a, b) => b.date.localeCompare(a.date))) {
    if (!e.thoughtId) continue;
    if (recent.size >= THOUGHTS.length - 1) break;
    recent.add(e.thoughtId);
  }
  const unseen = THOUGHTS.filter((t) => !recent.has(t.id));
  const pool = unseen.length ? unseen : THOUGHTS;
  return pool[Math.floor(Math.random() * pool.length)];
}
