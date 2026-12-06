// Hand-made SVG charts, styled to match the beige theme.
// Thin 2px lines, recessive axes, direct labels and a hover tooltip on every chart.

import { DayEntry, LifeEvent } from "./model";
import { Stage, dateToNum, numToDate, rollingMean } from "./stats";

const NS = "http://www.w3.org/2000/svg";

function svg(tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent?.appendChild(el);
  return el;
}

let tip: HTMLDivElement | undefined;
function tooltip(): HTMLDivElement {
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "chart-tip";
    document.body.appendChild(tip);
  }
  return tip;
}

function showTip(html: string, x: number, y: number) {
  const t = tooltip();
  t.innerHTML = html;
  t.style.display = "block";
  const w = t.offsetWidth;
  t.style.left = Math.min(window.innerWidth - w - 8, x + 14) + "px";
  t.style.top = y + 14 + "px";
}

function hideTip() {
  if (tip) tip.style.display = "none";
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function prettyDate(d: string): string {
  return new Date(d + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Mood over time: daily dots, a 7 day average line, life stages as bands and events as markers. */
export function moodTimeline(
  container: HTMLElement,
  entries: DayEntry[],
  stages: Stage[],
  periods: LifeEvent[],
  opts: { showStages: boolean },
) {
  container.innerHTML = "";
  if (entries.length < 2) {
    container.innerHTML = `<p class="empty">The chart appears once you have logged a few days.</p>`;
    return;
  }
  const W = Math.max(480, container.clientWidth || 800);
  const H = 300;
  const m = { top: opts.showStages ? 34 : 14, right: 16, bottom: 28, left: 34 };
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const x0 = dateToNum(entries[0].date), x1 = Math.max(x0 + 1, dateToNum(entries[entries.length - 1].date));
  const sx = (d: string) => m.left + ((dateToNum(d) - x0) / (x1 - x0)) * iw;
  const sy = (v: number) => m.top + ih - ((v - 1) / 9) * ih;

  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Mood over time" }, container);

  // Life stages as alternating bands, labelled at the top.
  if (opts.showStages) {
    stages.forEach((s, i) => {
      const a = Math.max(m.left, sx(s.start < entries[0].date ? entries[0].date : s.start));
      const b = s.end ? Math.min(m.left + iw, sx(s.end)) : m.left + iw;
      if (b <= a) return;
      svg("rect", { x: a, y: m.top, width: b - a, height: ih, class: i % 2 ? "band band-b" : "band band-a" }, root);
      if (i > 0) svg("line", { x1: a, x2: a, y1: m.top - 6, y2: m.top + ih, class: "event-line" }, root);
      const label = svg("text", { x: a + 4, y: m.top - 10, class: "band-label" }, root);
      label.textContent = s.label.length > (b - a) / 6.5 ? s.label.slice(0, Math.max(0, Math.floor((b - a) / 6.5) - 1)) + "…" : s.label;
    });
  }

  // Periods (events with an end date) as hatched bands.
  const defs = svg("defs", {}, root);
  const pat = svg("pattern", { id: "hatch", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
  svg("line", { x1: 0, y1: 0, x2: 0, y2: 6, class: "hatch-line" }, pat);
  for (const p of periods) {
    if (!p.endDate || p.endDate < entries[0].date || p.date > entries[entries.length - 1].date) continue;
    const a = Math.max(m.left, sx(p.date)), b = Math.min(m.left + iw, sx(p.endDate));
    svg("rect", { x: a, y: m.top, width: Math.max(2, b - a), height: ih, fill: "url(#hatch)" }, root);
  }

  // Recessive grid and axes.
  for (const v of [1, 4, 7, 10]) {
    svg("line", { x1: m.left, x2: m.left + iw, y1: sy(v), y2: sy(v), class: "grid" }, root);
    const t = svg("text", { x: m.left - 8, y: sy(v) + 4, class: "axis", "text-anchor": "end" }, root);
    t.textContent = String(v);
  }
  const span = x1 - x0;
  const ticks = 6;
  for (let i = 0; i <= ticks; i++) {
    const n = Math.round(x0 + (span * i) / ticks);
    const d = numToDate(n);
    const t = svg("text", { x: sx(d), y: H - 8, class: "axis", "text-anchor": i === 0 ? "start" : i === ticks ? "end" : "middle" }, root);
    t.textContent = new Date(d + "T12:00:00").toLocaleDateString(undefined, span > 300 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" });
  }

  // Daily dots, then the 7 day average on top.
  for (const e of entries) svg("circle", { cx: sx(e.date), cy: sy(e.mood), r: 2.5, class: "dot" }, root);
  const avg = rollingMean(entries, 7);
  if (avg.length > 1) {
    const d = avg.map((p, i) => `${i ? "L" : "M"}${sx(p.date).toFixed(1)},${sy(p.value).toFixed(1)}`).join("");
    svg("path", { d, class: "mood-line" }, root);
  }

  // Hover crosshair and tooltip.
  const cross = svg("line", { y1: m.top, y2: m.top + ih, class: "crosshair", visibility: "hidden" }, root);
  const focus = svg("circle", { r: 5, class: "focus", visibility: "hidden" }, root);
  const avgByDate = new Map(avg.map((p) => [p.date, p.value]));
  const hit = svg("rect", { x: m.left, y: m.top, width: iw, height: ih, fill: "transparent" }, root);
  hit.addEventListener("mousemove", (ev) => {
    const me = ev as MouseEvent;
    const rect = root.getBoundingClientRect();
    const px = ((me.clientX - rect.left) / rect.width) * W;
    let best = entries[0];
    for (const e of entries) if (Math.abs(sx(e.date) - px) < Math.abs(sx(best.date) - px)) best = e;
    cross.setAttribute("x1", String(sx(best.date)));
    cross.setAttribute("x2", String(sx(best.date)));
    cross.setAttribute("visibility", "visible");
    focus.setAttribute("cx", String(sx(best.date)));
    focus.setAttribute("cy", String(sy(best.mood)));
    focus.setAttribute("visibility", "visible");
    const a = avgByDate.get(best.date);
    const stage = opts.showStages ? stages.find((s) => best.date >= s.start && (!s.end || best.date < s.end)) : undefined;
    showTip(
      `<strong>${prettyDate(best.date)}</strong><br>Mood ${best.mood}/10` +
        (a !== undefined ? `<br>7 day average ${a.toFixed(1)}` : "") +
        (best.highPoint ? `<br><span class="tip-muted">High: ${escapeHtml(best.highPoint)}</span>` : "") +
        (stage ? `<br><span class="tip-muted">${escapeHtml(stage.label)}</span>` : ""),
      me.clientX, me.clientY,
    );
  });
  hit.addEventListener("mouseleave", () => {
    cross.setAttribute("visibility", "hidden");
    focus.setAttribute("visibility", "hidden");
    hideTip();
  });

  // Legend for a single series is the title; add a short key for the marks.
  const key = document.createElement("div");
  key.className = "chart-key";
  key.innerHTML =
    `<span><i class="key-dot"></i>Daily mood</span><span><i class="key-line"></i>7 day average</span>` +
    (periods.length ? `<span><i class="key-hatch"></i>Periods</span>` : "");
  container.appendChild(key);
}

export interface Bar {
  label: string;
  value: number;
  note?: string; // shown in the tooltip
}

/** Horizontal bars. `diverging` draws around zero, with blue for positive and terracotta for negative. */
export function barChart(
  container: HTMLElement,
  bars: Bar[],
  opts: { min: number; max: number; diverging?: boolean; format?: (v: number) => string; ariaLabel: string },
) {
  container.innerHTML = "";
  if (bars.length === 0) {
    container.innerHTML = `<p class="empty">Not enough data yet.</p>`;
    return;
  }
  const fmt = opts.format ?? ((v: number) => v.toFixed(1));
  const W = Math.max(360, container.clientWidth || 600);
  const row = 30;
  const labelW = Math.min(220, W * 0.38);
  const m = { top: 6, right: 48, bottom: 6, left: labelW };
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
    const val = svg("text", {
      x: b.value >= 0 || !opts.diverging ? x + w + 6 : x - 6,
      y: y + row / 2 + 4,
      class: "bar-value",
      "text-anchor": b.value >= 0 || !opts.diverging ? "start" : "end",
    }, root);
    val.textContent = fmt(b.value);
    const hitbox = svg("rect", { x: 0, y, width: W, height: row, fill: "transparent" }, root);
    const on = (ev: Event) => {
      rect.classList.add("hover");
      const me = ev as MouseEvent;
      showTip(`<strong>${escapeHtml(b.label)}</strong><br>${fmt(b.value)}${b.note ? `<br><span class="tip-muted">${escapeHtml(b.note)}</span>` : ""}`, me.clientX, me.clientY);
    };
    hitbox.addEventListener("mousemove", on);
    hitbox.addEventListener("mouseleave", () => { rect.classList.remove("hover"); hideTip(); });
  });
}
