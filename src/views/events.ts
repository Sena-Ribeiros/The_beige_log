import type { App } from "../main";
import { EVENT_CATEGORIES, EventCategory, LifeEvent, newId, todayISO } from "../model";
import { dismiss, suggestEvents } from "../suggestions";
import { h, prettyDate, toast } from "../ui";

export function eventsView(page: HTMLElement, app: App) {
  const formSlot = h("div");
  const list = h("div", { class: "events" });
  const suggest = h("div");

  const form = (ev?: Partial<LifeEvent>) => {
    const editing = !!ev?.id;
    const date = h("input", { type: "date", value: ev?.date ?? todayISO(), required: true });
    const hasEnd = h("input", { type: "checkbox", id: "has-end" });
    hasEnd.checked = !!ev?.endDate;
    const end = h("input", { type: "date", value: ev?.endDate ?? "", hidden: !ev?.endDate });
    hasEnd.addEventListener("change", () => { end.hidden = !hasEnd.checked; if (hasEnd.checked && !end.value) end.value = date.value; });
    const title = h("input", { type: "text", value: ev?.title ?? "", placeholder: "Started my PhD, moved to Lisbon…", required: true });
    const cat = h("select", {}, ...EVENT_CATEGORIES.map((c) => h("option", { value: c, selected: c === (ev?.category ?? "Other") }, c)));
    const notes = h("textarea", { rows: 2, placeholder: "Optional notes" });
    notes.value = ev?.notes ?? "";

    const submit = async (e: Event) => {
      e.preventDefault();
      if (!title.value.trim() || !date.value) return toast("An event needs a date and a title.", "error");
      if (hasEnd.checked && end.value && end.value < date.value) return toast("The end date is before the start date.", "error");
      const item: LifeEvent = {
        id: ev?.id ?? newId(),
        date: date.value,
        endDate: hasEnd.checked && end.value ? end.value : undefined,
        title: title.value.trim(),
        category: cat.value as EventCategory,
        notes: notes.value.trim() || undefined,
      };
      app.log.events = app.log.events.filter((x) => x.id !== item.id).concat(item);
      await app.persist();
      toast(editing ? "Event updated" : "Event added");
      app.go("events");
    };

    formSlot.replaceChildren(h("form", { class: "card", onsubmit: submit },
      h("h2", {}, editing ? "Edit event" : "Add a life event"),
      h("div", { class: "two" },
        h("div", { class: "field" }, h("label", {}, "Date"), date),
        h("div", { class: "field" }, h("label", {}, "Category"), cat),
      ),
      h("div", { class: "field" }, h("label", {}, "What happened"), title),
      h("div", { class: "field" },
        h("label", { class: "check" }, hasEnd, " It has an end date (a trip, an illness, a project)"),
        end,
        h("p", { class: "hint block" }, "Events without an end date start a new life stage. Events with an end date are shown as a period instead."),
      ),
      h("div", { class: "field" }, h("label", {}, "Notes"), notes),
      h("div", { class: "row-end" },
        editing && h("button", { type: "button", onclick: () => form() }, "Cancel"),
        h("button", { class: "primary", type: "submit" }, editing ? "Save event" : "Add event"),
      ),
    ));
  };

  const draw = () => {
    const events = [...app.log.events].sort((a, b) => b.date.localeCompare(a.date));
    list.replaceChildren(
      events.length === 0 ? h("p", { class: "empty" }, "No life events yet. Add the big changes, like a new job, a move or a breakup, to split your charts into life stages.") : "",
      ...events.map((e) => h("div", { class: "event" },
        h("div", { class: "event-date" }, prettyDate(e.date), e.endDate && h("span", { class: "muted" }, " to " + prettyDate(e.endDate))),
        h("div", { class: "event-body" },
          h("strong", {}, e.title),
          h("span", { class: "tag small" }, e.endDate ? "Period" : "New stage"),
          h("span", { class: "muted" }, " " + e.category),
          e.notes && h("p", { class: "muted" }, e.notes)),
        h("div", { class: "event-actions" },
          h("button", { class: "small", onclick: () => { form(e); window.scrollTo(0, 0); } }, "Edit"),
          h("button", { class: "small danger quiet", onclick: async () => {
            if (!window.confirm(`Delete "${e.title}"?`)) return;
            app.log.events = app.log.events.filter((x) => x.id !== e.id);
            await app.persist();
            draw();
          } }, "Delete"),
        ),
      )),
    );

    const sug = suggestEvents(app.log).slice(0, 8);
    suggest.replaceChildren(sug.length === 0 ? "" : h("section", { class: "card soft" },
      h("h2", {}, "Possible events from your journal"),
      h("p", { class: "muted" }, "These sentences sound like big changes. Add the ones that matter."),
      ...sug.map((s) => h("div", { class: "suggestion" },
        h("div", {}, h("div", { class: "muted" }, prettyDate(s.date) + " · " + s.category), h("q", {}, s.sentence)),
        h("div", { class: "event-actions" },
          h("button", { class: "small", onclick: () => { form({ date: s.date, title: s.sentence.slice(0, 60), category: s.category }); window.scrollTo(0, 0); } }, "Use"),
          h("button", { class: "small quiet", onclick: () => { dismiss(s.key); draw(); } }, "Dismiss"),
        ),
      )),
    ));
  };

  page.append(h("h1", {}, "Life events"), formSlot, suggest, h("h2", { class: "section-title" }, "Timeline"), list);
  form();
  draw();
}
