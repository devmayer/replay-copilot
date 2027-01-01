// One graph for everything that changes over time: a match second by second, or your games one by one.
// Point at it for the numbers, click a point to pick it, drag across it to zoom in on that stretch. The arrow keys work too.
import { esc } from './util.js';

/** A curve that never swings past the points, so it doesn't show highs that didn't happen. */
function curve(p) {
  if (p.length < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const d = [], m = []; for (let i = 0; i < p.length - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0] || 1));
  for (let i = 0; i < p.length; i++) m.push(i === 0 ? d[0] : i === p.length - 1 ? d.at(-1) : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  let out = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) { const h = (p[i + 1][0] - p[i][0]) / 3; out += `C${(p[i][0] + h).toFixed(1)} ${(p[i][1] + m[i] * h).toFixed(1)} ${(p[i + 1][0] - h).toFixed(1)} ${(p[i + 1][1] - m[i + 1] * h).toFixed(1)} ${p[i + 1][0].toFixed(1)} ${p[i + 1][1].toFixed(1)}`; }
  return out;
}
let made = 0;

/** graph(box).set({...}):
 *  n points; series [{ name, color, values, dash }] in one unit; format(v); title(i) and about(i), the heading and last line of the bubble; tick(i), the label below
 *  lines [[value, label]]; events [{ i, text, color, mark }]; dots(i) a color, for graphs where every point is a game; area: fill under the first line
 *  min, max; pick(i) on click; range(a, b) when a stretch is chosen, or null when it's let go; label for screen readers */
export function graph(box) {
  const id = `gr${++made}`; let o = null, zoom = null, at = -1, sel = null, from = null, off = new Set(), W = 0, H = 0;
  box.classList.add('graph'); box.innerHTML = '<div class="gkey"></div><div class="gplot" tabindex="0" role="group"><svg aria-hidden="true"></svg><div class="gtip" hidden></div><button type="button" class="greset" hidden>Show all</button></div><span class="gsay" role="status"></span>';
  const [key, plot, say] = box.children, [svg, tip, reset] = plot.children, L = 46, R = 14, T = 22, B = 24;
  const view = () => { const end = o.n - 1; return zoom ? [Math.max(0, Math.min(zoom[0], end)), Math.min(zoom[1], end)] : [0, end]; }, shown = () => o.series.filter(s => !off.has(s.name));
  const X = i => { const [a, b] = view(); return L + (W - L - R) * (b > a ? (i - a) / (b - a) : .5); }, near = px => { const [a, b] = view(); return Math.max(a, Math.min(b, Math.round(a + (px - L) / (W - L - R) * (b - a)))); };
  let Y = v => v;

  function draw() {
    if (!o || !box.isConnected) return;
    W = Math.max(200, plot.clientWidth); H = Math.max(90, plot.clientHeight);
    const [a, b] = view(), ss = shown(), vals = ss.flatMap(s => s.values.slice(a, b + 1)).filter(v => v != null), lines = (o.lines || []);
    let lo = o.min ?? Math.min(...vals, ...lines.map(l => l[0])), hi = o.max ?? Math.max(...vals, ...lines.map(l => l[0])); if (!isFinite(lo)) [lo, hi] = [0, 1];
    if (hi - lo < 1e-6) { hi += 1; if (o.min == null) lo -= 1; } const pad = (hi - lo) * .08; if (o.min == null) lo = Math.min(...vals) >= 0 ? Math.max(0, lo - pad) : lo - pad; if (o.max == null) hi += pad;
    Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo)); let g = '';
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; if (H < 150 && i % 2) continue; g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(o.axis ? o.axis(v) : o.format(v))}</text>`; }
    const many = Math.max(1, Math.ceil((b - a) / Math.max(1, Math.floor((W - L - R) / 74)))); let prev = -1e9;
    for (let i = a; i <= b; i += many) { if (X(i) - prev < 40) continue; prev = X(i); g += `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === a && o.n > 1 ? 'start' : X(i) > W - R - 20 ? 'end' : 'middle'}">${esc(o.tick(i))}</text>`; }
    for (const [v, t] of lines) if (v >= lo && v <= hi) g += `<line class="usual" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/>`;
    for (const s of ss) {
      const runs = [[]]; for (let i = a; i <= b; i++) s.values[i] == null ? runs.at(-1).length && runs.push([]) : runs.at(-1).push([X(i), Y(s.values[i])]);
      for (const r of runs) if (r.length) { const d = curve(r); if (o.area && s === ss[0] && r.length > 1) g += `<path d="${d}L${r.at(-1)[0]} ${H - B}L${r[0][0]} ${H - B}Z" fill="url(#${id})"/>`; g += r.length === 1 ? `<circle cx="${r[0][0]}" cy="${r[0][1]}" r="3" fill="${s.color}"/>` : `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.5"${s.dash ? ' stroke-dasharray="5 5"' : ''} stroke-linejoin="round"/>`; }
    }
    for (const [v, t] of lines) if (v >= lo && v <= hi) g += `<text class="ulab" x="${L + 12}" y="${Y(v) + 18}">${esc(t)}</text>`;
    if (o.dots && ss[0] && b - a < (W - L - R) / 7) for (let i = a; i <= b; i++) { const v = ss[0].values[i], c = o.dots(i); if (v != null) g += `<rect x="${X(i) - 5}" y="${Y(v) - 5}" width="10" height="10" rx="${c === 'loss' ? 2 : 5}" class="gd ${c}${i === sel ? ' on' : ''}"/>`; }
    for (const e of o.events || []) if (e.i >= a && e.i <= b) g += `<line x1="${X(e.i)}" x2="${X(e.i)}" y1="${T - 4}" y2="${H - B}" stroke="${e.color}" stroke-opacity=".45"/><g class="gev" data-e="${e.i}"><circle cx="${X(e.i)}" cy="${T - 11}" r="8" fill="${e.color}"/><text x="${X(e.i)}" y="${T - 7.5}" text-anchor="middle">${esc(e.mark)}</text></g>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${ss[0]?.color || 'var(--blue)'}" stop-opacity=".3"/><stop offset="1" stop-color="${ss[0]?.color || 'var(--blue)'}" stop-opacity="0"/></linearGradient></defs>${g}<rect class="gsel" y="${T}" height="${H - T - B}" visibility="hidden"/><g class="gx"></g>`;
    reset.hidden = !zoom; plot.setAttribute('aria-label', `${o.label}. Use the left and right arrow keys to read it.`);
    const legend = o.series.length > 1 ? o.series.map(s => `<button type="button" data-s="${esc(s.name)}" aria-pressed="${!off.has(s.name)}"><i style="background:${s.color}"></i>${esc(s.name)}</button>`).join('') : ''; if (key.dataset.was !== legend) { key.dataset.was = legend; key.innerHTML = legend; }
    point(at);
  }
  function point(i, tell) {
    const x = svg.querySelector('.gx'); if (!x) return; const [a, b] = view(); at = i; if (i < a || i > b) { x.innerHTML = ''; tip.hidden = true; return; }
    const ss = shown().filter(s => s.values[i] != null), ev = (o.events || []).filter(e => Math.abs(e.i - i) <= Math.max(0, Math.round((b - a) / 120)));
    x.innerHTML = `<line class="cross" x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${H - B}"/>${ss.map(s => `<circle cx="${X(i)}" cy="${Y(s.values[i])}" r="5" fill="${s.color}"/>`).join('')}`;
    tip.innerHTML = `<b>${esc(o.title(i))}</b>${ss.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}<strong>${esc(o.format(s.values[i]))}</strong></span>`).join('')}${ev.map(e => `<em>${esc(e.text)}</em>`).join('')}${o.about?.(i) ? `<small>${esc(o.about(i))}</small>` : ''}`; tip.hidden = false;
    const w = tip.offsetWidth, left = X(i) + 14 + w > W ? X(i) - 14 - w : X(i) + 14; tip.style.left = `${Math.max(0, Math.min(W - w, left))}px`; tip.style.top = `${Math.max(0, Math.min(H - tip.offsetHeight, (ss[0] ? Y(ss[0].values[i]) : T) - tip.offsetHeight / 2))}px`;
    if (tell) say.textContent = `${o.title(i)}. ${ss.map(s => `${s.name} ${o.format(s.values[i])}`).join(', ')}. ${ev.map(e => e.text).join('. ')}`;
  }
  const px = e => (e.clientX - plot.getBoundingClientRect().left) * W / plot.clientWidth, setZoom = z => { zoom = z; at = -1; draw(); o.range?.(z && z[0], z && z[1]); };
  plot.onpointerdown = e => { if (e.button || e.target === reset || !o?.n) return; e.preventDefault(); plot.focus({ preventScroll: true }); from = near(px(e)); plot.setPointerCapture(e.pointerId); };
  plot.onpointermove = e => { if (!o?.n) return; const i = near(px(e)); if (i !== at) point(i); if (from != null) { const s = svg.querySelector('.gsel'), [p, q] = [X(Math.min(from, i)), X(Math.max(from, i))]; s.setAttribute('x', p); s.setAttribute('width', q - p); s.setAttribute('visibility', Math.abs(q - p) > 12 ? 'visible' : 'hidden'); } };
  plot.onpointerup = e => { if (from == null) return; const i = near(px(e)), far = Math.abs(X(i) - X(from)) > 12, a = Math.min(from, i), b = Math.max(from, i); from = null; if (far && b - a >= 1) setZoom([a, b]); else { svg.querySelector('.gsel')?.setAttribute('visibility', 'hidden'); if (o.pick) { sel = i; o.pick(i); draw(); } } };
  plot.onpointercancel = () => { from = null; draw(); };
  plot.onpointerleave = () => { if (from == null) point(-1); };
  plot.ondblclick = () => zoom && setZoom(null); reset.onclick = () => setZoom(null);
  plot.onkeydown = e => {
    const [a, b] = view(), step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }[e.key];
    if (step) { e.preventDefault(); point(Math.max(a, Math.min(b, at < a ? (sel ?? b) : at + step)), true); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); point(e.key === 'Home' ? a : b, true); }
    else if (e.key === 'Enter' && e.target === plot && at >= 0 && o.pick) { sel = at; o.pick(at); draw(); } else if (e.key === 'Escape' && zoom) { e.stopPropagation(); setZoom(null); }
  };
  key.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; e.stopPropagation(); const s = b.dataset.s; if (off.has(s)) off.delete(s); else if (shown().length > 1) off.add(s); key.dataset.was = ''; draw(); };
  const size = new ResizeObserver(() => { if (plot.clientWidth !== W || plot.clientHeight !== H) draw(); }); size.observe(plot);
  return {
    set(next) { if (zoom && next.keep !== o?.keep) { zoom = null; at = -1; } if (next.selected !== undefined) sel = next.selected; o = next; draw(); },
    select(i) { sel = i; draw(); }, busy: () => from != null, zoomed: () => zoom, close: () => size.disconnect(),
  };
}
