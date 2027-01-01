// The cards on the live screen, in columns you can rearrange. Each window shape keeps its own layout, on this computer.
import { esc } from './util.js';

const KEY = 'live-layout', read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const copy = x => JSON.parse(JSON.stringify(x));

/** deck(box, names): box holds elements with data-c, names says what to call each. presets: { name: [columns] }, a column is [width, [card, height], ...]. */
export function deck(box, names, changed) {
  let shape = '', presets = {}, L = null, editing = false, drag = null;
  const el = k => box.querySelector(`:scope > [data-c="${k}"]`), there = k => !!el(k) && !el(k).hidden;
  const save = () => { const all = read(); if (L.name) delete all[shape]; else all[shape] = { cols: L.cols }; if (L.name && L.name !== Object.keys(presets)[0]) all[shape] = { name: L.name }; all.text = L.text; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not kept */ } };
  const use = name => ({ name, cols: presets[name].map(([w, ...cards]) => ({ w, cards: cards.map(c => [...c]) })) });
  const live = () => L.cols.map(c => ({ c, cards: c.cards.filter(x => there(x[0])) })).filter(x => x.cards.length || editing);

  function place() {
    if (!L) return; box.style.setProperty('--text', L.text); box.querySelectorAll(':scope > .grab').forEach(x => x.remove());
    const cols = live(), W = cols.reduce((a, x) => a + x.c.w, 0) || 1, used = new Set(); let left = 0;
    for (const [n, { c, cards }] of cols.entries()) {
      const w = 100 * c.w / W, sum = cards.reduce((a, x) => a + x[1], 0) || 1; let top = 0;
      cards.forEach((x, i) => {
        const h = 100 * x[1] / sum, e = el(x[0]); used.add(x[0]); e.style.cssText = `position:absolute;left:${left}%;top:${top}%;width:calc(${w}% - var(--gap));height:calc(${h}% - var(--gap))`; top += h;
        if (editing && i < cards.length - 1) grab('row', left, top, w, () => [x, cards[i + 1], sum, 1]);
      });
      left += w; if (editing && n < cols.length - 1) grab('col', left, 0, 100, () => [c, cols[n + 1].c, W, 'w']);
    }
    box.querySelectorAll(':scope > [data-c]').forEach(e => { if (!used.has(e.dataset.c)) e.style.cssText = 'display:none'; });
    box.querySelectorAll(':scope > [data-c] > .movecard').forEach(x => x.remove());
    if (editing) for (const k of used) el(k).insertAdjacentHTML('beforeend', `<div class="movecard" data-k="${k}"><b>${esc(names[k])}</b><span>${[['left', '←'], ['up', '↑'], ['down', '↓'], ['right', '→']].map(([d, t]) => `<button type="button" data-go="${d}" aria-label="Move ${esc(names[k])} ${d}">${t}</button>`).join('')}<button type="button" data-go="hide">Hide</button></span></div>`);
  }
  /** The bars between cards: drag one to give a card more room. */
  function grab(kind, x, y, size, pair) {
    const g = document.createElement('div'); g.className = `grab ${kind}`; g.style.cssText = kind === 'row' ? `left:${x}%;top:calc(${y}% - var(--gap));width:calc(${size}% - var(--gap))` : `left:calc(${x}% - var(--gap));top:0;height:calc(100% - var(--gap))`; box.append(g);
    g.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation(); const [a, b, sum, f] = pair(), both = a[f] + b[f], start = kind === 'row' ? e.clientY : e.clientX, was = a[f], room = kind === 'row' ? box.clientHeight : box.clientWidth;
      const move = m => { const d = ((kind === 'row' ? m.clientY : m.clientX) - start) / room * sum, least = both * .18; a[f] = Math.max(least, Math.min(both - least, was + d)); b[f] = both - a[f]; L.name = ''; place(); changed(); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); save(); }; addEventListener('pointermove', move); addEventListener('pointerup', up);
    };
  }
  const where = k => { for (const [c, col] of L.cols.entries()) { const i = col.cards.findIndex(x => x[0] === k); if (i >= 0) return [c, i]; } return null; };
  function put(k, c, i) { const [fc, fi] = where(k), [x] = L.cols[fc].cards.splice(fi, 1); const to = L.cols[c]; x[1] = to.cards.length ? to.cards.reduce((a, y) => a + y[1], 0) / to.cards.length : 1; to.cards.splice(Math.max(0, Math.min(i, to.cards.length)), 0, x); L.name = ''; }
  const done = () => { save(); place(); changed(); };
  function go(k, d) {
    const [c, i] = where(k);
    if (d === 'hide') { L.cols[c].cards.splice(i, 1); L.name = ''; }
    else if (d === 'up' || d === 'down') { const j = i + (d === 'up' ? -1 : 1), cards = L.cols[c].cards; if (j < 0 || j >= cards.length) return; [cards[i], cards[j]] = [cards[j], cards[i]]; L.name = ''; }
    else { const j = c + (d === 'left' ? -1 : 1); if (j < 0 || j >= L.cols.length) return; put(k, j, i); }
    done(); box.querySelector(`[data-k="${k}"] [data-go="${d}"]`)?.focus();
  }
  box.addEventListener('click', e => { if (!editing) return; const b = e.target.closest('[data-go]'); e.stopPropagation(); if (b) go(b.closest('[data-k]').dataset.k, b.dataset.go); }, true);
  box.addEventListener('pointerdown', e => {
    const lay = editing && e.target.closest('.movecard'); if (!lay || e.target.closest('button') || e.button) return; e.preventDefault();
    const k = lay.dataset.k; drag = k; el(k).classList.add('lifted');
    const move = m => {
      const r = box.getBoundingClientRect(), px = (m.clientX - r.left) / r.width, py = (m.clientY - r.top) / r.height, W = L.cols.reduce((a, c) => a + c.w, 0); let x = 0, c = 0;
      for (; c < L.cols.length - 1; c++) { x += L.cols[c].w / W; if (px < x) break; }
      const cards = L.cols[c].cards.filter(y => there(y[0])), others = cards.filter(y => y[0] !== k), sum = cards.reduce((a, y) => a + y[1], 0) || 1; let top = 0, i = 0;
      for (const y of cards) { const mid = top + y[1] / sum / 2; if (y[0] !== k && py > mid) i++; top += y[1] / sum; }
      const before = others[i]?.[0], now = where(k), to = before ? L.cols[c].cards.filter(y => y[0] !== k).findIndex(y => y[0] === before) : 99, same = now[0] === c && Math.min(to, L.cols[c].cards.length - 1) === now[1];
      if (!same) { if (now[0] === c) { const [x2] = L.cols[c].cards.splice(now[1], 1); L.cols[c].cards.splice(Math.min(to, L.cols[c].cards.length), 0, x2); L.name = ''; } else put(k, c, to); place(); el(k).classList.add('lifted'); changed(); }
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); box.querySelectorAll('.lifted').forEach(x => x.classList.remove('lifted')); drag = null; done(); }; addEventListener('pointermove', move); addEventListener('pointerup', up);
  });

  return {
    /** shape: which saved layout to use. off: the cards go back to what the stylesheet says. */
    use(next, all) {
      if (!next) { if (L) box.querySelectorAll(':scope > [data-c]').forEach(e => { e.style.cssText = ''; }); L = null; shape = ''; return; }
      if (next !== shape) { shape = next; presets = all; const kept = read(), mine = kept[shape]; L = mine?.cols ? copy({ name: '', cols: mine.cols }) : use(presets[mine?.name] ? mine.name : Object.keys(presets)[0]); L.text = +kept.text || 1; }
      place();
    },
    edit(on) { editing = on; box.classList.toggle('editing', on); place(); },
    /** The bar above the cards while you edit. */
    tools(bar, end) {
      const shownCards = new Set(L.cols.flatMap(c => c.cards.map(x => x[0]))), gone = Object.keys(names).filter(k => there(k) && !shownCards.has(k));
      bar.innerHTML = `<b>Edit layout</b><span class="muted">Drag a card to move it. Drag the gap between two cards to resize them.</span><label>Layout <select data-t="preset">${Object.keys(presets).map(n => `<option${n === L.name ? ' selected' : ''}>${esc(n)}</option>`).join('')}${L.name ? '' : '<option selected value="">Your own</option>'}</select></label><label>Columns <select data-t="cols">${[1, 2, 3, 4].map(n => `<option${n === L.cols.length ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Text <select data-t="text">${[[.85, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'Larger']].map(([v, t]) => `<option value="${v}"${v === L.text ? ' selected' : ''}>${t}</option>`).join('')}</select></label>${gone.length ? `<select data-t="add" aria-label="Show a hidden card"><option value="">Show a card</option>${gone.map(k => `<option value="${k}">${esc(names[k])}</option>`).join('')}</select>` : ''}<button type="button" class="main" data-end>Done</button>`;
      bar.onchange = e => {
        const t = e.target.dataset.t, v = e.target.value;
        if (t === 'preset' && v) L = { ...use(v), text: L.text };
        if (t === 'text') L.text = +v;
        if (t === 'add' && v) { const col = [...L.cols].sort((x, y) => x.cards.length - y.cards.length)[0]; col.cards.push([v, col.cards.length ? col.cards.reduce((s, y) => s + y[1], 0) / col.cards.length : 1]); L.name = ''; }
        if (t === 'cols') { const n = +v; L.name = ''; while (L.cols.length > n) { const last = L.cols.pop(); L.cols.at(-1).cards.push(...last.cards); } while (L.cols.length < n) { const big = [...L.cols].sort((a, b) => b.cards.length - a.cards.length)[0]; L.cols.push({ w: L.cols.reduce((a, c) => a + c.w, 0) / L.cols.length, cards: big.cards.length > 1 ? [big.cards.pop()] : [] }); } }
        done();
      };
      bar.onclick = e => { if (e.target.closest('[data-end]')) end(); };
    },
    editing: () => editing, dragging: () => !!drag,
  };
}
