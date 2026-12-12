// Tiny helpers for building the interface without a framework.

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k === "html") el.innerHTML = String(v);
    else if (k === "value" && "value" in el) (el as HTMLInputElement).value = String(v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return el;
}

export function prettyDate(d: string, long = false): string {
  return new Date(d + "T12:00:00").toLocaleDateString(undefined, long
    ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
    : { day: "numeric", month: "short", year: "numeric" });
}

let toastTimer: number | undefined;
export function toast(message: string, kind: "ok" | "error" = "ok") {
  let el = document.querySelector<HTMLDivElement>(".toast");
  if (!el) {
    el = h("div", { class: "toast", role: "status" });
    document.body.append(el);
  }
  el.textContent = message;
  el.dataset.kind = kind;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove("show"), kind === "error" ? 6000 : 2200);
}

/**
 * A field for reusable tags. While typing, a list offers every tag used before that matches,
 * so the same thing is always written the same way. Below the field, quick chips offer only
 * the tags used more than once in the last month (`frequent`).
 */
export function tagInput(opts: { value: string[]; known: string[]; frequent: string[]; placeholder: string; onChange: (v: string[]) => void }): HTMLElement {
  const tags = [...opts.value];
  const wrap = h("div", { class: "tags" });
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", placeholder: opts.placeholder, autocomplete: "off", role: "combobox", "aria-autocomplete": "list" });
  const auto = h("div", { class: "tag-auto", role: "listbox", hidden: true });
  const sugg = h("div", { class: "tag-suggest" });
  let matches: string[] = [];
  let active = -1;
  const add = (t: string) => {
    const v = t.trim().toLowerCase();
    if (v && !tags.includes(v)) {
      tags.push(v);
      opts.onChange([...tags]);
    }
    input.value = "";
    render();
    showMatches();
  };
  const showMatches = () => {
    const q = input.value.trim().toLowerCase();
    matches = q ? opts.known.filter((k) => !tags.includes(k) && k.includes(q)).sort((a, b) => Number(!a.startsWith(q)) - Number(!b.startsWith(q))).slice(0, 6) : [];
    if (active >= matches.length) active = -1;
    auto.hidden = matches.length === 0;
    auto.replaceChildren(...matches.map((m, i) => {
      const b = h("button", { type: "button", role: "option", class: i === active ? "on" : "", "aria-selected": String(i === active) }, m);
      b.addEventListener("mousedown", (e) => { e.preventDefault(); add(m); }); // before the field loses focus
      return b;
    }));
  };
  const render = () => {
    list.replaceChildren(...tags.map((t) => h("span", { class: "tag" }, t, h("button", {
      type: "button", "aria-label": `Remove ${t}`, onclick: () => { tags.splice(tags.indexOf(t), 1); opts.onChange([...tags]); render(); },
    }, "×"))));
    const unused = opts.frequent.filter((k) => !tags.includes(k)).slice(0, 12);
    sugg.replaceChildren(...unused.map((k) => h("button", { type: "button", class: "chip", onclick: () => add(k) }, "+ " + k)));
  };
  input.addEventListener("input", () => { active = -1; showMatches(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && matches.length) { e.preventDefault(); active = (active + 1) % matches.length; showMatches(); return; }
    if (e.key === "ArrowUp" && matches.length) { e.preventDefault(); active = active <= 0 ? matches.length - 1 : active - 1; showMatches(); return; }
    if (e.key === "Escape") { auto.hidden = true; return; }
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(active >= 0 ? matches[active] : input.value); active = -1; }
    if (e.key === "Backspace" && !input.value && tags.length) { tags.pop(); opts.onChange([...tags]); render(); }
  });
  input.addEventListener("blur", () => { auto.hidden = true; if (input.value) add(input.value); });
  render();
  wrap.append(list, h("div", { class: "tag-input-wrap" }, input, auto), sugg);
  return wrap;
}

/**
 * A rating made of words instead of numbers. The sentence under the buttons
 * describes the hovered or chosen option, so you can match it to how the day felt.
 */
export function choice(opts: {
  name: string;
  options: { value: number; label: string; text?: string }[];
  value?: number;
  onChange: (v: number | undefined) => void;
}): ChoiceElement {
  let current = opts.value;
  const row = h("div", { class: "choice", role: "radiogroup", "aria-label": opts.name });
  const desc = h("p", { class: "choice-text" });
  const describe = (v: number | undefined, hover = false) => {
    const o = opts.options.find((x) => x.value === v);
    desc.textContent = o?.text ?? (hover ? "" : " ");
    desc.classList.toggle("hover", hover);
  };
  const buttons = opts.options.map((o) => {
    const b = h("button", {
      type: "button",
      role: "radio",
      title: o.text ?? "",
      onclick: () => {
        current = current === o.value ? undefined : o.value; // click again to clear
        paint();
        opts.onChange(current);
      },
    }, o.label);
    b.addEventListener("mouseenter", () => describe(o.value, true));
    b.addEventListener("mouseleave", () => describe(current));
    b.addEventListener("focus", () => describe(o.value, true));
    b.addEventListener("blur", () => describe(current));
    return b;
  });
  const paint = () => {
    buttons.forEach((b, i) => {
      const on = opts.options[i].value === current;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
    describe(current);
  };
  row.append(...buttons);
  paint();
  const wrap = h("div", { class: "choice-wrap" }, row, opts.options.some((o) => o.text) ? desc : null) as unknown as ChoiceElement;
  /** Greys the rating out and empties it, for when it doesn't apply (no time spent together). */
  wrap.setLocked = (locked: boolean) => {
    wrap.classList.toggle("locked", locked);
    buttons.forEach((b) => { b.disabled = locked; });
    if (locked && current !== undefined) { current = undefined; paint(); opts.onChange(undefined); }
  };
  return wrap;
}

export type ChoiceElement = HTMLElement & { setLocked: (locked: boolean) => void };

/** A pop-up window over the page. Closes with the button, Escape, or a click outside. */
export function showModal(label: string, cls: string, content: (Node | string)[], button = "Close") {
  const close = () => { overlay.remove(); window.removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const overlay = h("div", { class: "modal-back", onclick: (e: Event) => { if (e.target === overlay) close(); } },
    h("div", { class: "modal " + cls, role: "dialog", "aria-modal": "true", "aria-label": label },
      ...content,
      h("div", { class: "row-end" }, h("button", { class: "primary", onclick: close }, button))));
  window.addEventListener("keydown", onKey);
  document.body.append(overlay);
  (overlay.querySelector(".row-end button.primary") as HTMLButtonElement).focus();
  return close;
}

/**
 * A yes or no question in the app's own pop-up. Used instead of window.confirm,
 * which the Android web view does not always show.
 */
export function confirmBox(message: string, yes = "Yes", no = "Cancel"): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: boolean) => { if (done) return; done = true; overlay.remove(); window.removeEventListener("keydown", onKey); resolve(v); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(false); };
    const overlay = h("div", { class: "modal-back", onclick: (e: Event) => { if (e.target === overlay) finish(false); } },
      h("div", { class: "modal confirm-box", role: "alertdialog", "aria-modal": "true", "aria-label": message },
        h("p", {}, message),
        h("div", { class: "row-end" },
          h("button", { onclick: () => finish(false) }, no),
          h("button", { class: "primary", onclick: () => finish(true) }, yes))));
    window.addEventListener("keydown", onKey);
    document.body.append(overlay);
    (overlay.querySelector(".row-end button.primary") as HTMLButtonElement).focus();
  });
}
