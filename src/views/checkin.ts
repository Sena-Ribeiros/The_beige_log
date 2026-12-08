import type { App } from "../main";
import { CheckIn, todayISO } from "../model";
import { DIFFICULTY, DIFFICULTY_QUESTION, GAD7, PHQ9, QUESTIONNAIRES, Questionnaire, SWLS, band, score } from "../questionnaires";
import { lineChart } from "../charts";
import { dateToNum } from "../stats";
import { h, prettyDate, toast } from "../ui";
import { showReportDialog } from "../report";

/** Crisis resources. Shown at once whenever PHQ-9 item 9 is above "not at all". */
export function crisisBox(): HTMLElement {
  return h("div", { class: "crisis", role: "alert" },
    h("strong", {}, "You mentioned thoughts of being better off dead or of hurting yourself."),
    h("p", {}, "You don't have to carry this alone. Please reach out today to someone you trust, or to one of these free lines:"),
    h("ul", {},
      h("li", {}, h("strong", {}, "Spain: 024"), ", suicide prevention line, free and open 24 hours."),
      h("li", {}, h("strong", {}, "Portugal: 1411"), ", national suicide prevention and psychological support line, open 24 hours."),
      h("li", {}, h("strong", {}, "Emergency anywhere in Europe: 112"), "."),
    ),
    h("p", {}, "If you are in danger right now, call 112."),
  );
}

export function checkinView(page: HTMLElement, app: App) {
  const answers: Record<string, (number | undefined)[]> = {
    swls: new Array(5).fill(undefined),
    phq9: new Array(9).fill(undefined),
    gad7: new Array(7).fill(undefined),
  };
  const difficulty: Record<string, number | undefined> = {};
  const date = h("input", { type: "date", value: todayISO(), max: todayISO() });
  const note = h("textarea", { rows: 2, placeholder: "Optional: how has this month been?" });
  const safety = h("div", { hidden: true }, crisisBox());

  const block = (q: Questionnaire) => {
    const total = h("span", { class: "score" }, "");
    const update = () => {
      const s = score(answers[q.key] as number[]);
      total.textContent = s === undefined ? `${answers[q.key].filter((a) => a !== undefined).length} of ${q.items.length} answered` : `Score ${s}: ${band(q, s)}`;
    };
    const items = q.items.flatMap((text, i) => {
      const item = h("div", { class: "q-item" },
        h("p", {}, `${i + 1}. ${text}`),
        h("div", { class: "q-options", role: "radiogroup", "aria-label": text },
          ...q.options.map((o) => {
            const b = h("button", { type: "button", onclick: () => {
              answers[q.key][i] = o.value;
              b.parentElement!.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
              update();
              if (q.key === "phq9" && i === 8) {
                safety.hidden = !(o.value > 0);
                if (o.value > 0) safety.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }
            } }, o.label);
            return b;
          })),
      );
      return q.key === "phq9" && i === 8 ? [item, safety] : [item];
    });
    update();
    const diff = q.difficulty ? h("div", { class: "q-item" },
      h("p", {}, DIFFICULTY_QUESTION),
      h("div", { class: "q-options", role: "radiogroup", "aria-label": DIFFICULTY_QUESTION },
        ...DIFFICULTY.map((o) => {
          const b = h("button", { type: "button", onclick: () => {
            difficulty[q.key] = o.value;
            b.parentElement!.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
          } }, o.label);
          return b;
        }))) : "";
    return h("details", { class: "card q", open: true },
      h("summary", {}, h("h2", {}, q.title), total),
      h("p", { class: "muted" }, q.intro),
      ...items,
      diff,
      h("p", { class: "fine" }, q.source + ". A validated screening questionnaire, in its published wording. A diagnosis needs a professional."),
    );
  };

  const submit = async () => {
    const entry: CheckIn = { date: date.value || todayISO(), note: note.value.trim() || undefined };
    let any = false;
    for (const q of QUESTIONNAIRES) {
      const a = answers[q.key];
      if (a.every((x) => x !== undefined)) {
        entry[q.key] = a as number[]; any = true;
        if (q.key === "phq9") entry.phq9Difficulty = difficulty.phq9;
        if (q.key === "gad7") entry.gad7Difficulty = difficulty.gad7;
      }
      else if (a.some((x) => x !== undefined)) return toast(`Please finish "${q.title}" or leave it fully blank.`, "error");
    }
    if (!any) return toast("Answer at least one of the three questionnaires.", "error");
    app.log.checkins = app.log.checkins.filter((c) => c.date !== entry.date).concat(entry);
    await app.persist();
    toast("Check-in saved");
    app.go("checkin");
  };

  const history = [...app.log.checkins].sort((a, b) => b.date.localeCompare(a.date));
  const latest = history[0];
  const cell = (q: Questionnaire, c: CheckIn) => {
    const s = score(c[q.key]);
    return h("td", {}, s === undefined ? "" : h("span", {}, String(s), h("span", { class: "muted" }, " " + band(q, s))));
  };

  // Scores over time, one small chart per questionnaire because the scales differ.
  const charts = h("div", { class: "multiples" });
  const chartDefs: { q: Questionnaire; min: number; max: number; refs: { y: number; label: string }[] }[] = [
    { q: SWLS, min: 5, max: 35, refs: [{ y: 20, label: "neutral" }] },
    { q: PHQ9, min: 0, max: 27, refs: [{ y: 10, label: "moderate" }] },
    { q: GAD7, min: 0, max: 21, refs: [{ y: 10, label: "moderate" }] },
  ];

  page.append(
    h("h1", {}, "Monthly check-in"),
    latest?.phq9 && latest.phq9[8] > 0 ? h("div", {}, h("p", { class: "muted" }, `In your last check-in (${prettyDate(latest.date)}) you mentioned thoughts of self-harm.`), crisisBox()) : "",
    h("p", { class: "lede" }, "Three short, well studied questionnaires, in their published wording. Doing them once a month gives your daily scores a steady reference point. Each one is optional."),
    h("div", { class: "row-start" }, h("button", { onclick: () => showReportDialog(app) }, "Export a report for a psychologist")),
    history.length > 1 ? h("section", { class: "card" }, h("h2", {}, "Your scores over time"), charts) : "",
    h("div", { class: "field inline" }, h("label", {}, "Date"), date),
    block(SWLS), block(PHQ9), block(GAD7),
    h("section", { class: "card" }, h("h2", {}, "Notes"), note),
    h("div", { class: "save-bar" }, h("div", { class: "spacer" }), h("button", { class: "primary", onclick: submit }, "Save check-in")),
    history.length > 0 ? h("section", { class: "card" },
      h("h2", {}, "Past check-ins"),
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Life satisfaction (5 to 35)"), h("th", {}, "Low mood (0 to 27)"), h("th", {}, "Anxiety (0 to 21)"))),
        h("tbody", {}, ...history.map((c) => h("tr", {}, h("td", {}, prettyDate(c.date)), cell(SWLS, c), cell(PHQ9, c), cell(GAD7, c)))),
      ),
    ) : "",
  );

  if (history.length > 1) {
    const asc = [...history].reverse();
    for (const d of chartDefs) {
      const box = h("div", { class: "chart" });
      charts.append(h("div", {}, h("h3", {}, d.q.title), box));
      const pts = asc.flatMap((c) => {
        const s = score(c[d.q.key]);
        return s === undefined ? [] : [{ x: dateToNum(c.date), y: s, tip: `<strong>${prettyDate(c.date)}</strong><br>${s}: ${band(d.q, s)}` }];
      });
      requestAnimationFrame(() => lineChart(box, pts, { yMin: d.min, yMax: d.max, xIsDate: true, refs: d.refs, ariaLabel: d.q.title + " over time", dots: true, height: 150, yTicks: [d.min, d.max] }));
    }
  }
}
