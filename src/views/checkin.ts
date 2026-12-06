import type { App } from "../main";
import { CheckIn, todayISO } from "../model";
import { GAD7, PHQ9, QUESTIONNAIRES, Questionnaire, SWLS, band, score } from "../questionnaires";
import { h, prettyDate, toast } from "../ui";

export function checkinView(page: HTMLElement, app: App) {
  const answers: Record<string, (number | undefined)[]> = {
    swls: new Array(5).fill(undefined),
    phq9: new Array(9).fill(undefined),
    gad7: new Array(7).fill(undefined),
  };
  const date = h("input", { type: "date", value: todayISO(), max: todayISO() });
  const note = h("textarea", { rows: 2, placeholder: "Optional: how has this month been?" });
  const safety = h("div", { class: "notice warm", hidden: true },
    h("strong", {}, "You mentioned thoughts of being better off dead or of hurting yourself. "),
    "You don't have to carry that alone. Please talk to someone you trust, or reach out to a doctor or a crisis line today. In Spain you can call 024, in Portugal SNS 24 on 808 24 24 24, and anywhere in the EU 112 in an emergency.");

  const block = (q: Questionnaire) => {
    const total = h("span", { class: "score" }, "");
    const update = () => {
      const s = score(answers[q.key] as number[]);
      total.textContent = s === undefined ? `${answers[q.key].filter((a) => a !== undefined).length} of ${q.items.length} answered` : `Score ${s}: ${band(q, s)}`;
      if (q.key === "phq9") safety.hidden = !((answers.phq9[8] ?? 0) > 0);
    };
    const items = q.items.map((text, i) => h("div", { class: "q-item" },
      h("p", {}, `${i + 1}. ${text}`),
      h("div", { class: "q-options", role: "radiogroup", "aria-label": text },
        ...q.options.map((o) => {
          const b = h("button", { type: "button", "data-v": o.value, onclick: () => {
            answers[q.key][i] = o.value;
            b.parentElement!.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
            update();
          } }, o.label);
          return b;
        })),
    ));
    update();
    return h("details", { class: "card q", open: q.key === "swls" },
      h("summary", {}, h("h2", {}, q.title), total),
      h("p", { class: "muted" }, q.intro),
      ...items,
      h("p", { class: "fine" }, q.source + ". For your own reflection, not a diagnosis."),
    );
  };

  const submit = async () => {
    const entry: CheckIn = { date: date.value || todayISO(), note: note.value.trim() || undefined };
    let any = false;
    for (const q of QUESTIONNAIRES) {
      const a = answers[q.key];
      if (a.every((x) => x !== undefined)) { entry[q.key] = a as number[]; any = true; }
      else if (a.some((x) => x !== undefined)) return toast(`Please finish "${q.title}" or leave it fully blank.`, "error");
    }
    if (!any) return toast("Answer at least one of the three questionnaires.", "error");
    app.log.checkins = app.log.checkins.filter((c) => c.date !== entry.date).concat(entry);
    await app.persist();
    toast("Check-in saved");
    app.go("checkin");
  };

  const history = [...app.log.checkins].sort((a, b) => b.date.localeCompare(a.date));
  const cell = (q: Questionnaire, c: CheckIn) => {
    const s = score(c[q.key]);
    return h("td", {}, s === undefined ? "" : h("span", {}, String(s), h("span", { class: "muted" }, " " + band(q, s))));
  };

  page.append(
    h("h1", {}, "Monthly check-in"),
    h("p", { class: "lede" }, "Three short, well studied questionnaires. Doing them once a month gives your daily scores a steady reference point. Each one is optional."),
    h("div", { class: "field inline" }, h("label", {}, "Date"), date),
    block(SWLS), block(PHQ9), safety, block(GAD7),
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
}
