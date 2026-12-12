// Who the log asks about: a partner (and what to call them), friends and family.
// Asked when a log is created, and changeable in Settings when life changes.

import type { App } from "../main";
import { DEFAULT_PEOPLE, EventCategory, PARTNER_WORDS, PeopleSettings, newId, setPeople, todayISO } from "../model";
import { confirmBox, h, showModal, toast } from "../ui";

/** Describes a change in who the log asks about, as a life event title, or undefined if nothing big changed. */
function changeTitle(before: PeopleSettings, after: PeopleSettings): { title: string; category: EventCategory } | undefined {
  if (before.partner !== after.partner) {
    if (!before.partner) return { title: `Started a relationship (${after.partner})`, category: "Relationships" };
    if (!after.partner) return { title: `Relationship ended (${before.partner})`, category: "Relationships" };
    return { title: `Relationship changed: from ${before.partner} to ${after.partner}`, category: "Relationships" };
  }
  if (before.friends !== after.friends) return after.friends ? { title: "Friends back in my daily life", category: "Relationships" } : { title: "No friends to log time with", category: "Relationships" };
  if (before.family !== after.family) return after.family ? { title: "Family back in my daily life", category: "Family" } : { title: "No family to log time with", category: "Family" };
  return undefined;
}

/**
 * The form, saving each change to the log as it is made. With `offerEvents`, a change
 * (a break-up, a new partner, girlfriend to wife, losing touch with friends or family)
 * offers to add itself to Life events, since these are usually big changes in life.
 */
export function peopleForm(app: App, after?: () => void, offerEvents = false): HTMLElement {
  const cur: PeopleSettings = { ...(app.log.settings?.people ?? DEFAULT_PEOPLE) };
  const save = async (before: PeopleSettings) => {
    app.log.settings = { ...(app.log.settings ?? {}), people: { ...cur } };
    setPeople(cur);
    const change = offerEvents ? changeTitle(before, cur) : undefined;
    if (change && await confirmBox(`This sounds like a big change in life. Add “${change.title}” to Life events, dated today? You can edit it there.`, "Add to Life events", "No")) {
      app.log.events.push({ id: newId(), date: todayISO(), title: change.title, category: change.category });
      toast("Added to Life events");
    }
    await app.persist();
    after?.();
  };
  const partnerWord = h("select", { "aria-label": "Word for your partner" },
    ...PARTNER_WORDS.map((w) => h("option", { value: w, selected: cur.partner === w }, `My ${w}`)));
  const wordRow = h("div", { class: "partner-word" }, partnerWord);
  const partnerBox = h("input", { type: "checkbox", id: "people-partner" });
  partnerBox.checked = !!cur.partner;
  wordRow.hidden = !cur.partner;
  partnerBox.addEventListener("change", () => {
    const before = { ...cur };
    cur.partner = partnerBox.checked ? partnerWord.value || PARTNER_WORDS[0] : null;
    wordRow.hidden = !partnerBox.checked;
    void save(before);
  });
  partnerWord.addEventListener("change", () => { const before = { ...cur }; cur.partner = partnerWord.value; void save(before); });
  const box = (key: "friends" | "family", text: string) => {
    const i = h("input", { type: "checkbox", id: "people-" + key });
    i.checked = cur[key];
    i.addEventListener("change", () => { const before = { ...cur }; cur[key] = i.checked; void save(before); });
    return h("label", { class: "check block", for: "people-" + key }, i, " " + text);
  };
  return h("div", { class: "people-form" },
    h("p", { class: "field-label" }, "Ask about time with and feelings about:"),
    h("label", { class: "check block", for: "people-partner" }, partnerBox, " Partner"),
    wordRow,
    box("friends", "Friends"),
    box("family", "Family"),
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
