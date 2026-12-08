// Who the log asks about: a partner (and what to call them), friends and family.
// Asked when a log is created, and changeable in Settings when life changes.

import type { App } from "../main";
import { DEFAULT_PEOPLE, PARTNER_WORDS, PeopleSettings, setPeople } from "../model";
import { h, showModal } from "../ui";

/** The form, saving each change to the log as it is made. */
export function peopleForm(app: App, after?: () => void): HTMLElement {
  const cur: PeopleSettings = { ...(app.log.settings?.people ?? DEFAULT_PEOPLE) };
  const save = async () => {
    app.log.settings = { ...(app.log.settings ?? {}), people: { ...cur } };
    setPeople(cur);
    await app.persist();
    after?.();
  };
  const partner = h("select", { "aria-label": "Partner" },
    h("option", { value: "" }, "No partner right now"),
    ...PARTNER_WORDS.map((w) => h("option", { value: w, selected: cur.partner === w }, `Yes, my ${w}`)));
  if (!cur.partner) partner.value = "";
  partner.addEventListener("change", () => { cur.partner = partner.value || null; void save(); });
  const box = (key: "friends" | "family", text: string) => {
    const i = h("input", { type: "checkbox", id: "people-" + key });
    i.checked = cur[key];
    i.addEventListener("change", () => { cur[key] = i.checked; void save(); });
    return h("label", { class: "check block", for: "people-" + key }, i, " " + text);
  };
  return h("div", { class: "people-form" },
    h("div", { class: "field" }, h("label", {}, "Do you have a partner you want to log time with?"), partner),
    box("friends", "Ask about friends"),
    box("family", "Ask about family"),
    h("p", { class: "fine" }, "Turning something off only hides its questions from now on. Days you already logged keep their answers and stay in the analyses."),
  );
}

/** Shown once when a new log is created. */
export function askPeople(app: App, after: () => void) {
  showModal("Who should the log ask about?", "setup", [
    h("h2", {}, "Who should the log ask about?"),
    h("p", { class: "muted" }, "Each evening the log can ask how things felt with the people close to you and how much time you spent together. Pick what fits your life now; you can change it any time in Settings."),
    peopleForm(app, after),
  ], "Done");
}
