// Standard questionnaires for the optional monthly check-in.
// PHQ-9 and GAD-7 (Kroenke, Spitzer, Williams and colleagues) are free to use
// without permission. The Satisfaction With Life Scale (Diener, Emmons, Larsen
// and Griffin, 1985) is free to use with credit. These scores are for your own
// reflection; they are not a diagnosis.

export interface Questionnaire {
  key: "swls" | "phq9" | "gad7";
  title: string;
  intro: string;
  items: string[];
  options: { value: number; label: string }[];
  bands: { max: number; label: string }[];
  source: string;
}

const frequency = [
  { value: 0, label: "Not at all" },
  { value: 1, label: "Several days" },
  { value: 2, label: "More than half the days" },
  { value: 3, label: "Nearly every day" },
];

export const SWLS: Questionnaire = {
  key: "swls",
  title: "Life satisfaction",
  intro: "How much do you agree with each statement right now?",
  items: [
    "In most ways my life is close to my ideal.",
    "The conditions of my life are excellent.",
    "I am satisfied with my life.",
    "So far I have gotten the important things I want in life.",
    "If I could live my life over, I would change almost nothing.",
  ],
  options: [
    { value: 1, label: "Strongly disagree" },
    { value: 2, label: "Disagree" },
    { value: 3, label: "Slightly disagree" },
    { value: 4, label: "Neither" },
    { value: 5, label: "Slightly agree" },
    { value: 6, label: "Agree" },
    { value: 7, label: "Strongly agree" },
  ],
  bands: [
    { max: 9, label: "Extremely dissatisfied" },
    { max: 14, label: "Dissatisfied" },
    { max: 19, label: "Slightly dissatisfied" },
    { max: 20, label: "Neutral" },
    { max: 25, label: "Slightly satisfied" },
    { max: 30, label: "Satisfied" },
    { max: 35, label: "Extremely satisfied" },
  ],
  source: "Satisfaction With Life Scale, Diener et al. 1985",
};

export const PHQ9: Questionnaire = {
  key: "phq9",
  title: "Low mood (PHQ-9)",
  intro: "Over the last 2 weeks, how often have you been bothered by the following?",
  items: [
    "Little interest or pleasure in doing things",
    "Feeling down, depressed, or hopeless",
    "Trouble falling or staying asleep, or sleeping too much",
    "Feeling tired or having little energy",
    "Poor appetite or overeating",
    "Feeling bad about yourself, or that you are a failure or have let yourself or your family down",
    "Trouble concentrating on things, such as reading or watching television",
    "Moving or speaking so slowly that other people could have noticed, or the opposite: being so fidgety or restless that you have been moving around a lot more than usual",
    "Thoughts that you would be better off dead, or of hurting yourself in some way",
  ],
  options: frequency,
  bands: [
    { max: 4, label: "Minimal" },
    { max: 9, label: "Mild" },
    { max: 14, label: "Moderate" },
    { max: 19, label: "Moderately severe" },
    { max: 27, label: "Severe" },
  ],
  source: "Patient Health Questionnaire, Kroenke, Spitzer and Williams 2001",
};

export const GAD7: Questionnaire = {
  key: "gad7",
  title: "Anxiety (GAD-7)",
  intro: "Over the last 2 weeks, how often have you been bothered by the following?",
  items: [
    "Feeling nervous, anxious, or on edge",
    "Not being able to stop or control worrying",
    "Worrying too much about different things",
    "Trouble relaxing",
    "Being so restless that it is hard to sit still",
    "Becoming easily annoyed or irritable",
    "Feeling afraid, as if something awful might happen",
  ],
  options: frequency,
  bands: [
    { max: 4, label: "Minimal" },
    { max: 9, label: "Mild" },
    { max: 14, label: "Moderate" },
    { max: 21, label: "Severe" },
  ],
  source: "Generalized Anxiety Disorder 7, Spitzer et al. 2006",
};

export const QUESTIONNAIRES = [SWLS, PHQ9, GAD7];

export function score(answers: number[] | undefined): number | undefined {
  if (!answers || answers.length === 0 || answers.some((a) => a === undefined || a === null)) return undefined;
  return answers.reduce((s, a) => s + a, 0);
}

export function band(q: Questionnaire, total: number): string {
  return (q.bands.find((b) => total <= b.max) ?? q.bands[q.bands.length - 1]).label;
}
