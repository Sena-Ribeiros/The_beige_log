// Hand-made SVG charts, styled to match the beige theme.
// Thin 2px lines, recessive axes, direct labels and a hover tooltip on every chart.

import { DayEntry, LifeEvent, RatedEntry } from "./model";
import { Stage, addDays, dateToNum, numToDate, rollingMean } from "./stats";

const NS = "http://www.w3.org/2000/svg";

function svg(tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent?.appendChild(el);
  return el;
}

let tip: HTMLDivElement | undefined;
function showTip(html: string, x: number, y: number) {
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "chart-tip";
    document.body.appendChild(tip);
  }
  tip.innerHTML = html;
  tip.style.display = "block";
  const w = tip.offsetWidth, hgt = tip.offsetHeight;
  tip.style.left = Math.min(window.innerWidth - w - 8, x + 14) + "px";
  tip.style.top = Math.min(window.innerHeight - hgt - 8, y + 14) + "px";
}
export function hideTip() {
  if (tip) tip.style.display = "none";
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function prettyDate(d: string): string {
  return new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/**
 * Diverging colour for a mood from 1 to 10: terracotta for hard days, a quiet
 * neutral in the middle and lake blue for good days. Darker means further from the middle.
 */
export function moodColor(v: number): string {
  const lowEnd = [142, 59, 29], low = [214, 140, 104], mid = [226, 219, 207], high = [96, 160, 196], highEnd = [20, 92, 132];
  const lerp = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(",")})`;
  if (v <= 5.5) {
    const t = (5.5 - v) / 4.5; // 0 at the middle, 1 at mood 1
    return t < 0.5 ? lerp(mid, low, t * 2) : lerp(low, lowEnd, (t - 0.5) * 2);
  }
  const t = (v - 5.5) / 4.5;
  return t < 0.5 ? lerp(mid, high, t * 2) : lerp(high, highEnd, (t - 0.5) * 2);
}

/** Mood over time: daily dots, a 7 day average that breaks at missing days, stages, periods and gap marks. */
export function moodTimeline(container: HTMLElement, entries: RatedEntry[], stages: Stage[], periods: LifeEvent[], opts: { showStages: boolean; label: (v: number) => string }) {
  container.innerHTML = "";
  if (entries.length < 2) {
    container.innerHTML = `<p class="empty">The chart appears once you have logged a few days.</p>`;
    return;
  }
  const W = Math.max(480, container.clientWidth || 800);
  const H = 310;
  const m = { top: opts.showStages ? 34 : 14, right: 16, bottom: 40, left: 34 };
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const x0 = dateToNum(entries[0].date), x1 = Math.max(x0 + 1, dateToNum(entries[entries.length - 1].date));
  const sx = (d: string) => m.left + ((dateToNum(d) - x0) / (x1 - x0)) * iw;
  const sy = (v: number) => m.top + ih - ((v - 1) / 9) * ih;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Mood over time" }, container);

  if (opts.showStages) {
    stages.forEach((s, i) => {
      const a = Math.max(m.left, sx(s.start < entries[0].date ? entries[0].date : s.start));
      const b = s.end ? Math.min(m.left + iw, sx(s.end)) : m.left + iw;
      if (b <= a) return;
      svg("rect", { x: a, y: m.top, width: b - a, height: ih, class: i % 2 ? "band band-b" : "band band-a" }, root);
      if (i > 0) svg("line", { x1: a, x2: a, y1: m.top - 6, y2: m.top + ih, class: "event-line" }, root);
      const room = Math.floor((b - a) / 6.5);
      const label = svg("text", { x: a + 4, y: m.top - 10, class: "band-label" }, root);
      label.textContent = s.label.length > room ? s.label.slice(0, Math.max(0, room - 1)) + "…" : s.label;
    });
  }

  const defs = svg("defs", {}, root);
  const pat = svg("pattern", { id: "hatch", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
  svg("line", { x1: 0, y1: 0, x2: 0, y2: 6, class: "hatch-line" }, pat);
  for (const p of periods) {
    if (!p.endDate || p.endDate < entries[0].date || p.date > entries[entries.length - 1].date) continue;
    const a = Math.max(m.left, sx(p.date)), b = Math.min(m.left + iw, sx(p.endDate));
    svg("rect", { x: a, y: m.top, width: Math.max(2, b - a), height: ih, fill: "url(#hatch)" }, root);
  }

  for (const v of [1, 4, 7, 10]) {
    svg("line", { x1: m.left, x2: m.left + iw, y1: sy(v), y2: sy(v), class: "grid" }, root);
    const t = svg("text", { x: m.left - 8, y: sy(v) + 4, class: "axis", "text-anchor": "end" }, root);
    t.textContent = String(v);
    t.appendChild(svg("title", {})).textContent = opts.label(v);
  }
  const span = x1 - x0;
  for (let i = 0; i <= 6; i++) {
    const d = numToDate(Math.round(x0 + (span * i) / 6));
    const t = svg("text", { x: sx(d), y: H - 8, class: "axis", "text-anchor": i === 0 ? "start" : i === 6 ? "end" : "middle" }, root);
    t.textContent = new Date(d + "T12:00:00").toLocaleDateString(undefined, span > 300 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" });
  }

  // Days that were not logged, as small marks under the plot.
  const logged = new Set(entries.map((e) => e.date));
  let missing = 0;
  for (let n = x0; n <= x1; n++) {
    const d = numToDate(n);
    if (logged.has(d)) continue;
    missing++;
    svg("rect", { x: sx(d) - Math.max(1, iw / span / 2), y: m.top + ih + 4, width: Math.max(2, iw / span), height: 5, class: "missing" }, root);
  }

  for (const e of entries) svg("circle", { cx: sx(e.date), cy: sy(e.mood), r: 2.5, class: "dot" }, root);
  const avg = rollingMean(entries, 7);
  let d = "";
  avg.forEach((p, i) => {
    const jump = i === 0 || p.segment !== avg[i - 1].segment;
    d += `${jump ? "M" : "L"}${sx(p.date).toFixed(1)},${sy(p.value).toFixed(1)}`;
  });
  if (d) svg("path", { d, class: "mood-line" }, root);

  const cross = svg("line", { y1: m.top, y2: m.top + ih, class: "crosshair", visibility: "hidden" }, root);
  const focus = svg("circle", { r: 5, class: "focus", visibility: "hidden" }, root);
  const avgByDate = new Map(avg.map((p) => [p.date, p.value]));
  const hit = svg("rect", { x: m.left, y: m.top, width: iw, height: ih + 12, fill: "transparent" }, root);
  hit.addEventListener("mousemove", (ev) => {
    const me = ev as MouseEvent;
    const rect = root.getBoundingClientRect();
    const px = ((me.clientX - rect.left) / rect.width) * W;
    const day = numToDate(Math.round(x0 + ((px - m.left) / iw) * span));
    const e = entries.find((x) => x.date === day);
    cross.setAttribute("x1", String(sx(day)));
    cross.setAttribute("x2", String(sx(day)));
    cross.setAttribute("visibility", "visible");
    if (e) {
      focus.setAttribute("cx", String(sx(e.date)));
      focus.setAttribute("cy", String(sy(e.mood)));
      focus.setAttribute("visibility", "visible");
    } else focus.setAttribute("visibility", "hidden");
    const a = avgByDate.get(day);
    const stage = opts.showStages ? stages.find((s) => day >= s.start && (!s.end || day < s.end)) : undefined;
    showTip(
      `<strong>${prettyDate(day)}</strong><br>` +
        (e ? `${esc(opts.label(e.mood))} (${e.mood}/10)` + (a !== undefined ? `<br>7 day average ${a.toFixed(1)}` : "") + (e.highPoint ? `<br><span class="tip-muted">High: ${esc(e.highPoint)}</span>` : "") : `<span class="tip-muted">Not logged</span>`) +
        (stage ? `<br><span class="tip-muted">${esc(stage.label)}</span>` : ""),
      me.clientX, me.clientY,
    );
  });
  hit.addEventListener("mouseleave", () => {
    cross.setAttribute("visibility", "hidden");
    focus.setAttribute("visibility", "hidden");
    hideTip();
  });

  const key = document.createElement("div");
  key.className = "chart-key";
  key.innerHTML =
    `<span><i class="key-dot"></i>Daily mood</span><span><i class="key-line"></i>7 day average (breaks at missing days)</span>` +
    (missing ? `<span><i class="key-missing"></i>Not logged (${missing} days)</span>` : "") +
    (periods.length ? `<span><i class="key-hatch"></i>Periods</span>` : "");
  container.appendChild(key);
}

export interface Bar {
  label: string;
  value: number;
  note?: string;
}

/** Horizontal bars. `diverging` draws around zero, blue for positive and terracotta for negative. */
export function barChart(container: HTMLElement, bars: Bar[], opts: { min: number; max: number; diverging?: boolean; format?: (v: number) => string; ariaLabel: string }) {
  container.innerHTML = "";
  if (bars.length === 0) {
    container.innerHTML = `<p class="empty">Not enough data yet.</p>`;
    return;
  }
  const fmt = opts.format ?? ((v: number) => v.toFixed(1));
  const W = Math.max(360, container.clientWidth || 600);
  const row = 30;
  const labelW = Math.min(230, W * 0.4);
  const m = { top: 6, right: 50, bottom: 6, left: labelW };
  const H = m.top + m.bottom + bars.length * row;
  const iw = W - m.left - m.right;
  const sx = (v: number) => m.left + ((v - opts.min) / (opts.max - opts.min)) * iw;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": opts.ariaLabel }, container);
  const zero = opts.diverging ? sx(0) : sx(opts.min);
  if (opts.diverging) svg("line", { x1: zero, x2: zero, y1: 0, y2: H, class: "zero" }, root);
  bars.forEach((b, i) => {
    const y = m.top + i * row;
    const lab = svg("text", { x: m.left - 10, y: y + row / 2 + 4, class: "bar-label", "text-anchor": "end" }, root);
    lab.textContent = b.label;
    const xv = sx(Math.max(opts.min, Math.min(opts.max, b.value)));
    const x = Math.min(zero, xv), w = Math.max(2, Math.abs(xv - zero));
    const cls = opts.diverging ? (b.value >= 0 ? "bar bar-pos" : "bar bar-neg") : "bar";
    const rect = svg("rect", { x, y: y + 7, width: w, height: row - 14, rx: 4, class: cls }, root);
    const pos = b.value >= 0 || !opts.diverging;
    const val = svg("text", { x: pos ? x + w + 6 : x - 6, y: y + row / 2 + 4, class: "bar-value", "text-anchor": pos ? "start" : "end" }, root);
    val.textContent = fmt(b.value);
    const hitbox = svg("rect", { x: 0, y, width: W, height: row, fill: "transparent" }, root);
    hitbox.addEventListener("mousemove", (ev) => {
      rect.classList.add("hover");
      const me = ev as MouseEvent;
      showTip(`<strong>${esc(b.label)}</strong><br>${fmt(b.value)}${b.note ? `<br><span class="tip-muted">${esc(b.note)}</span>` : ""}`, me.clientX, me.clientY);
    });
    hitbox.addEventListener("mouseleave", () => { rect.classList.remove("hover"); hideTip(); });
  });
}

/**
 * Mood against energy (Russell 1980). Each circle is a combination of the two,
 * sized by how many days had it. Corners are the four quadrants.
 */
export function quadrantChart(container: HTMLElement, entries: RatedEntry[], energyLabel: (v: number) => string, moodLabel: (v: number) => string) {
  container.innerHTML = "";
  const pts = entries.filter((e) => typeof e.energy === "number");
  if (pts.length < 10) {
    container.innerHTML = `<p class="empty">This chart appears after 10 days with both mood and energy.</p>`;
    return;
  }
  const W = Math.max(360, Math.min(container.clientWidth || 600, 620));
  const H = 360;
  const m = { top: 26, right: 20, bottom: 40, left: 70 };
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const sx = (v: number) => m.left + ((v - 0.5) / 5) * iw;
  const sy = (v: number) => m.top + ih - ((v - 0.5) / 10) * ih;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Mood and energy" }, container);

  const counts = new Map<string, RatedEntry[]>();
  for (const e of pts) {
    const k = `${e.energy}:${e.mood}`;
    counts.set(k, [...(counts.get(k) ?? []), e]);
  }
  const quad = { excited: 0, content: 0, tense: 0, depleted: 0, middle: 0 };
  for (const e of pts) {
    if (e.energy === 3) quad.middle++;
    else if (e.mood >= 6) e.energy! > 3 ? quad.excited++ : quad.content++;
    else e.energy! > 3 ? quad.tense++ : quad.depleted++;
  }
  const outer = pts.length - quad.middle || 1;
  const pct = (n: number) => `${Math.round((n / outer) * 100)}%`;

  // Quadrant shading and labels.
  svg("rect", { x: sx(3.5), y: m.top, width: sx(5.5) - sx(3.5), height: sy(5.5) - m.top, class: "quad quad-good" }, root);
  svg("rect", { x: sx(0.5), y: m.top, width: sx(2.5) - sx(0.5), height: sy(5.5) - m.top, class: "quad quad-good" }, root);
  svg("rect", { x: sx(3.5), y: sy(5.5), width: sx(5.5) - sx(3.5), height: m.top + ih - sy(5.5), class: "quad quad-hard" }, root);
  svg("rect", { x: sx(0.5), y: sy(5.5), width: sx(2.5) - sx(0.5), height: m.top + ih - sy(5.5), class: "quad quad-hard" }, root);
  const ql = (x: number, y: number, anchor: string, name: string, n: number) => {
    const t = svg("text", { x, y, class: "quad-label", "text-anchor": anchor }, root);
    t.textContent = `${name} ${pct(n)}`;
  };
  ql(sx(5.5) - 6, m.top - 8, "end", "Excited", quad.excited);
  ql(sx(0.5) + 6, m.top - 8, "start", "Content", quad.content);
  ql(sx(5.5) - 6, m.top + ih - 6, "end", "Tense", quad.tense);
  ql(sx(0.5) + 6, m.top + ih - 6, "start", "Depleted", quad.depleted);
  svg("line", { x1: m.left, x2: m.left + iw, y1: sy(5.5), y2: sy(5.5), class: "zero" }, root);

  for (const v of [1, 3, 5]) {
    const t = svg("text", { x: sx(v), y: H - 22, class: "axis", "text-anchor": "middle" }, root);
    t.textContent = energyLabel(v);
  }
  const xl = svg("text", { x: m.left + iw / 2, y: H - 4, class: "axis-title", "text-anchor": "middle" }, root);
  xl.textContent = "Energy";
  for (const v of [1, 4, 7, 10]) {
    const t = svg("text", { x: m.left - 8, y: sy(v) + 4, class: "axis", "text-anchor": "end" }, root);
    t.textContent = moodLabel(v);
  }

  const max = Math.max(...[...counts.values()].map((x) => x.length));
  for (const [k, days] of counts) {
    const [en, mo] = k.split(":").map(Number);
    const r = 3 + Math.sqrt(days.length / max) * 13;
    const c = svg("circle", { cx: sx(en), cy: sy(mo), r, class: "bubble" }, root);
    c.addEventListener("mousemove", (ev) => {
      const me = ev as MouseEvent;
      showTip(`<strong>${days.length} day${days.length > 1 ? "s" : ""}</strong><br>Mood: ${esc(moodLabel(mo))}<br>Energy: ${esc(energyLabel(en))}`, me.clientX, me.clientY);
    });
    c.addEventListener("mouseleave", hideTip);
  }
  const note = document.createElement("p");
  note.className = "fine";
  note.textContent = `${quad.middle} days with steady energy sit on the middle line and are left out of the percentages.`;
  container.appendChild(note);
}

/** A year of days, one row per month, coloured by mood. Click a day to open it. */
export function calendarHeatmap(container: HTMLElement, year: number, entries: DayEntry[], events: LifeEvent[], label: (v: number) => string, onPick: (date: string) => void) {
  container.innerHTML = "";
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const eventDates = new Map<string, string[]>();
  for (const ev of events) eventDates.set(ev.date, [...(eventDates.get(ev.date) ?? []), ev.title]);
  const W = Math.max(560, container.clientWidth || 860);
  const left = 44, gap = 2, cell = Math.min(24, (W - left - 8) / 31 - gap);
  const H = 12 * (cell + gap) + 22;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": `Mood calendar for ${year}` }, container);
  for (let d = 1; d <= 31; d += d === 1 ? 4 : 5) {
    const t = svg("text", { x: left + (d - 1) * (cell + gap) + cell / 2, y: 12, class: "axis", "text-anchor": "middle" }, root);
    t.textContent = String(d);
  }
  const today = new Date().toISOString().slice(0, 10);
  for (let month = 0; month < 12; month++) {
    const y = 20 + month * (cell + gap);
    const ml = svg("text", { x: left - 8, y: y + cell / 2 + 4, class: "axis", "text-anchor": "end" }, root);
    ml.textContent = new Date(year, month, 1).toLocaleDateString(undefined, { month: "short" });
    const days = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= days; day++) {
      const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const e = byDate.get(date);
      const x = left + (day - 1) * (cell + gap);
      const future = date > today;
      const r = svg("rect", {
        x, y, width: cell, height: cell, rx: 4,
        class: e?.mood !== undefined ? "cal-day" : future ? "cal-future" : "cal-empty",
        ...(e?.mood !== undefined ? { fill: moodColor(e.mood) } : {}),
      }, root);
      if (eventDates.has(date)) svg("circle", { cx: x + cell / 2, cy: y + cell / 2, r: 2.6, class: "cal-event" }, root);
      if (future) continue;
      r.addEventListener("mousemove", (ev) => {
        const me = ev as MouseEvent;
        showTip(
          `<strong>${prettyDate(date)}</strong><br>` +
            (e?.mood !== undefined ? `${esc(label(e.mood))}` : e ? "Morning only" : `<span class="tip-muted">Not logged</span>`) +
            (e?.morningMood !== undefined ? `<br><span class="tip-muted">Woke up: ${esc(label(e.morningMood))}</span>` : "") +
            (e?.highPoint ? `<br><span class="tip-muted">High: ${esc(e.highPoint)}</span>` : "") +
            (eventDates.has(date) ? `<br>● ${esc(eventDates.get(date)!.join(", "))}` : ""),
          me.clientX, me.clientY,
        );
      });
      r.addEventListener("mouseleave", hideTip);
      r.addEventListener("click", () => { hideTip(); onPick(date); });
      r.setAttribute("style", "cursor: pointer");
    }
  }
}

export interface LinePoint {
  x: number; // a day number (dateToNum) or any number
  y: number | null; // null breaks the line
  tip?: string;
}

/** A simple line chart with optional reference lines, used for small multiples. */
export function lineChart(
  container: HTMLElement,
  points: LinePoint[],
  opts: {
    yMin: number; yMax: number; height?: number; xIsDate?: boolean; xMin?: number; xMax?: number;
    refs?: { y: number; label: string }[]; zero?: number; ariaLabel: string; xLabel?: (x: number) => string; yTicks?: number[]; area?: boolean; dots?: boolean;
  },
) {
  container.innerHTML = "";
  const valid = points.filter((p) => p.y !== null);
  if (valid.length === 0) {
    container.innerHTML = `<p class="empty">Not enough data yet.</p>`;
    return;
  }
  const W = Math.max(240, container.clientWidth || 400);
  const H = opts.height ?? 160;
  const m = { top: 10, right: 12, bottom: 22, left: 32 };
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const xs = points.map((p) => p.x);
  const xMin = opts.xMin ?? Math.min(...xs), xMax = Math.max(opts.xMax ?? Math.max(...xs), xMin + 1);
  const sx = (x: number) => m.left + ((x - xMin) / (xMax - xMin)) * iw;
  const sy = (y: number) => m.top + ih - ((y - opts.yMin) / (opts.yMax - opts.yMin)) * ih;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": opts.ariaLabel }, container);
  for (const t of opts.yTicks ?? [opts.yMin, opts.yMax]) {
    svg("line", { x1: m.left, x2: m.left + iw, y1: sy(t), y2: sy(t), class: "grid" }, root);
    const l = svg("text", { x: m.left - 6, y: sy(t) + 4, class: "axis", "text-anchor": "end" }, root);
    l.textContent = String(t);
  }
  for (const r of opts.refs ?? []) {
    svg("line", { x1: m.left, x2: m.left + iw, y1: sy(r.y), y2: sy(r.y), class: "ref" }, root);
    const l = svg("text", { x: m.left + iw - 2, y: sy(r.y) - 3, class: "ref-label", "text-anchor": "end" }, root);
    l.textContent = r.label;
  }
  if (opts.zero !== undefined) svg("line", { x1: m.left, x2: m.left + iw, y1: sy(opts.zero), y2: sy(opts.zero), class: "zero" }, root);
  const xLabel = opts.xLabel ?? ((x: number) => (opts.xIsDate ? new Date(numToDate(x) + "T12:00:00").toLocaleDateString(undefined, { month: "short", year: "2-digit" }) : String(x)));
  for (const x of [xMin, (xMin + xMax) / 2, xMax]) {
    const l = svg("text", { x: sx(x), y: H - 6, class: "axis", "text-anchor": x === xMin ? "start" : x === xMax ? "end" : "middle" }, root);
    l.textContent = xLabel(Math.round(x));
  }
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.y === null) { pen = false; continue; }
    d += `${pen ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`;
    pen = true;
  }
  if (opts.area && valid.length > 1) {
    const base = sy(Math.max(opts.yMin, 0));
    const a = `M${sx(valid[0].x)},${base}` + valid.map((p) => `L${sx(p.x).toFixed(1)},${sy(p.y!).toFixed(1)}`).join("") + `L${sx(valid[valid.length - 1].x)},${base}Z`;
    svg("path", { d: a, class: "line-area" }, root);
  }
  svg("path", { d, class: "line" }, root);
  if (opts.dots ?? valid.length < 40) {
    for (const p of valid) {
      const c = svg("circle", { cx: sx(p.x), cy: sy(p.y!), r: 4, class: "line-dot" }, root);
      if (p.tip) {
        c.addEventListener("mousemove", (ev) => { const me = ev as MouseEvent; showTip(p.tip!, me.clientX, me.clientY); });
        c.addEventListener("mouseleave", hideTip);
      }
    }
  }
}

export { addDays };
