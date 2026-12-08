import type { App } from "../main";
import { EVENT_CATEGORIES, EVENT_FEELS, EVENT_SIZES, EventCategory, LifeEvent, isRated, newId, todayISO } from "../model";
import { esc, lineChart } from "../charts";
import { addDays, changeLoad, dateToNum, recoveryCurve, sortedEntries } from "../stats";
import { dismiss, suggestEvents } from "../suggestions";
import { choice, h, prettyDate, toast } from "../ui";


export function eventsView(page: HTMLElement, app: App) {
  const formSlot = h("div");
  const list = h("div", { class: "events" });
  const suggest = h("div");
  const loadBox = h("div");
  const rated = sortedEntries(app.log).filter(isRated);

  const form = (ev?: Partial<LifeEvent>) => {
    const editing = !!ev?.id;
    let size = ev?.size;
    let feel = ev?.feel;
    const date = h("input", { type: "date", value: ev?.date ?? todayISO(), required: true });
    const hasEnd = h("input", { type: "checkbox", id: "has-end" });
    hasEnd.checked = !!ev?.endDate;
    const end = h("input", { type: "date", value: ev?.endDate ?? "", hidden: !ev?.endDate });
    hasEnd.addEventListener("change", () => { end.hidden = !hasEnd.checked; if (hasEnd.checked && !end.value) end.value = date.value; });
    const title = h("input", { type: "text", value: ev?.title ?? "", placeholder: "Started my PhD, moved to Lisbon…", required: true });
    const cat = h("select", {}, ...EVENT_CATEGORIES.map((c) => h("option", { value: c, selected: c === (ev?.category ?? "Other") }, c)));
    const notes = h("textarea", { rows: 2, placeholder: "Optional notes" });
    notes.value = ev?.notes ?? "";
    const feels = EVENT_FEELS.map((f, i) => ({ value: i, label: f.label }));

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
        size, feel,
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
      h("div", { class: "field" }, h("label", {}, "How big did it feel?"),
        choice({ name: "How big it felt", options: EVENT_SIZES, value: size, onChange: (v) => { size = v; } })),
      h("div", { class: "field" }, h("label", {}, "How did it feel overall?"),
        choice({ name: "How it felt", options: feels, value: feel ? EVENT_FEELS.findIndex((f) => f.value === feel) : undefined, onChange: (v) => { feel = v === undefined ? undefined : EVENT_FEELS[v].value; } })),
      h("div", { class: "field" },
        h("label", { class: "check" }, hasEnd, " It has an end date (a trip, an illness, a project)"),
        end,
        h("p", { class: "hint block" }, "Events without an end date start a new life stage. Events with an end date are shown as a period instead."),
      ),
      h("div", { class: "field" }, h("label", {}, "Notes"), notes),
      h("div", { class: "row-end" },
        editing ? h("button", { type: "button", onclick: () => form() }, "Cancel") : null,
        h("button", { class: "primary", type: "submit" }, editing ? "Save event" : "Add event"),
      ),
    ));
  };

  const draw = () => {
    const events = [...app.log.events].sort((a, b) => b.date.localeCompare(a.date));

    // How many life events fell in the 12 months before each point. Many changes close
    // together, even welcome ones, tend to go with more stress (Holmes & Rahe 1967).
    loadBox.replaceChildren();
    if (events.length) {
      const first = [rated[0]?.date, events[events.length - 1].date].filter((d): d is string => !!d).sort()[0];
      const series = changeLoad(app.log.events, () => 1, first, todayISO());
      const inYear = (d: string) => app.log.events.filter((e) => e.date <= d && e.date > addDays(d, -365));
      const describe = (es: LifeEvent[]) => {
        if (!es.length) return "no life events";
        const bySize = EVENT_SIZES.map((s) => [s.label.toLowerCase(), es.filter((e) => (e.size ?? 2) === s.value).length] as const).filter(([, n]) => n > 0);
        return `${es.length} life event${es.length > 1 ? "s" : ""} (${bySize.map(([l, n]) => `${n} ${l}`).join(", ")})`;
      };
      const recent = inYear(todayISO());
      const big = recent.filter((e) => (e.size ?? 2) >= 3).length;
      const top = Math.max(4, ...series.map((p) => p.load));
      const box = h("div", { class: "chart" });
      loadBox.append(h("section", { class: "card" },
        h("h2", {}, "How much has changed in the past year"),
        h("p", {}, h("strong", {}, `In the last 12 months: ${describe(recent)}.`),
          big >= 2 ? " That is a lot of change in one year. Even good changes take energy to adjust to, so a harder time now and then would be understandable." : ""),
        h("p", { class: "muted" }, "The line counts the life events in the 12 months before each point. Many changes close together, even welcome ones, tend to bring more stress (Holmes & Rahe 1967). Hover over the line to see which events count."),
        box));
      requestAnimationFrame(() => lineChart(box, series.map((p) => ({
        x: dateToNum(p.date), y: p.load,
        tip: `<strong>${prettyDate(p.date)}</strong><br>${describe(inYear(p.date))} in the year before` + inYear(p.date).map((e) => `<br>· ${esc(e.title)}`).join(""),
      })), { yMin: 0, yMax: top, xIsDate: true, ariaLabel: "Life events in the past 12 months over time", area: true, height: 180, yTicks: [0, top] }));
    }

    list.replaceChildren(
      events.length === 0 ? h("p", { class: "empty" }, "No life events yet. Add the big changes, like a new job, a move or a breakup, to split your charts into life stages.") : "",
      ...events.map((e) => {
        const size = EVENT_SIZES.find((s) => s.value === e.size);
        const feel = EVENT_FEELS.find((f) => f.value === e.feel);
        const rec = recoveryCurve(rated, e.date);
        const recBox = h("div", { class: "chart recovery" });
        const details = rec ? h("details", { class: "recovery-wrap" },
          h("summary", {}, "Mood in the 12 weeks after"),
          h("p", { class: "fine" }, `Weekly average compared with the 30 days before (${rec.baseline.toFixed(1)}, from ${rec.baseDays} days). Above zero means better than before. Gaps are weeks with fewer than 3 logged days. People usually adapt to change over months, at different speeds for different events (Luhmann et al. 2012).`),
          recBox) : null;
        if (rec && details) {
          details.addEventListener("toggle", () => lineChart(recBox, rec.points.map((p) => ({
            x: p.week, y: p.diff,
            tip: p.diff === null ? undefined : `<strong>Week ${p.week + 1}</strong><br>${p.diff >= 0 ? "+" : ""}${p.diff.toFixed(1)} compared with before<br><span class="tip-muted">${p.days} days logged</span>`,
          })), { yMin: -3, yMax: 3, zero: 0, ariaLabel: `Mood after ${e.title}`, xLabel: (x) => `Week ${x + 1}`, yTicks: [-3, 0, 3], dots: true, height: 150 }));
        }
        return h("div", { class: "event" },
          h("div", { class: "event-date" }, prettyDate(e.date), e.endDate ? h("span", { class: "muted" }, " to " + prettyDate(e.endDate)) : null),
          h("div", { class: "event-body" },
            h("strong", {}, e.title),
            h("span", { class: "tag small" }, e.endDate ? "Period" : "New stage"),
            h("span", { class: "muted" }, " " + [e.category, size?.label, feel?.label].filter(Boolean).join(" · ")),
            e.notes ? h("p", { class: "muted" }, e.notes) : null,
            details ?? (rated.some((x) => x.date < e.date) ? h("p", { class: "fine" }, "A recovery curve needs at least 10 logged days in the month before.") : null),
          ),
          h("div", { class: "event-actions" },
            h("button", { class: "small", onclick: () => { form(e); window.scrollTo(0, 0); } }, "Edit"),
            h("button", { class: "small danger quiet", onclick: async () => {
              if (!window.confirm(`Delete "${e.title}"?`)) return;
              app.log.events = app.log.events.filter((x) => x.id !== e.id);
              await app.persist();
              draw();
            } }, "Delete"),
          ),
        );
      }),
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

  page.append(h("h1", {}, "Life events"), formSlot, suggest, loadBox, h("h2", { class: "section-title" }, "Timeline"), list);
  form();
  draw();
}
