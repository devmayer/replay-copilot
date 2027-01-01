// Click-through details: one stat, game by game, and sortable tables everywhere.
import { STATS, esc, fmt, per5, has, won, when, mean } from './util.js';

/** Bars for the last games: green wins, red losses, your average as a line. Click one to open the match. */
export function perGame(games, k, who = 'me') {
  const gs = games.filter(g => g[who] && has(g[who], k)).slice(0, 40).reverse(); if (gs.length < 2) return '<p class="muted">Not enough games recorded this.</p>';
  const v = gs.map(g => per5(g[who], k)), top = Math.max(...v) || 1, avg = mean(v);
  return `<div class="strip"><div class="legend"><span><i style="background:var(--good)"></i>Win</span><span><i style="background:var(--bad)"></i>Loss</span><span>Line: average ${fmt(k, avg, 1)}</span></div><div class="stripbars">${gs.map((g, i) => `<a href="#/replay/${esc(g.id)}/results" aria-label="${when(g.epoch)}" data-tip="${when(g.epoch)}\n${STATS[k][0]}: ${fmt(k, v[i], 1)}\n${won(g) == null ? 'No result' : won(g) ? 'Win' : 'Loss'} ${g.score[g.team]} - ${g.score[1 - g.team]}\nClick to open"><i class="${won(g) ? 'w' : won(g) === false ? 'l' : ''}" style="height:${Math.max(2, 100 * v[i] / top)}%"></i></a>`).join('')}<em style="bottom:${100 * avg / top}%"></em></div><p class="muted">Your last ${gs.length} games, newest on the right.</p></div>`;
}
/** Open or close the details under anything marked data-k. */
export function toggle(node, html) {
  const open = node.nextElementSibling?.classList.contains('drill'); node.classList.toggle('on', !open); node.setAttribute('aria-expanded', String(!open));
  if (open) return node.nextElementSibling.remove();
  node.insertAdjacentHTML('afterend', `<div class="drill">${html}</div>`);
}
const value = td => { const t = td.textContent.trim(), c = /^\+?(\d+):(\d+)$/.exec(t), d = td.dataset.v; if (d) return +d; if (c) return +c[1] * 60 + +c[2]; const m = /^-?[\d,]*\.?\d+/.exec(t); return m ? +m[0].replaceAll(',', '') : t === '-' || !t ? -Infinity : t.toLowerCase(); };
/** Any table sorts when you click a column title. */
export function sortable(root) {
  root.addEventListener('click', e => {
    const th = e.target.closest('thead th'), table = th?.closest('table'); if (!th || !th.textContent.trim() || 'fixed' in table.dataset) return;
    const i = th.cellIndex, body = table.tBodies[0], rows = [...body.rows], down = th.getAttribute('aria-sort') !== 'descending' && (th.getAttribute('aria-sort') === 'ascending' || typeof value(rows[0]?.cells[i] || th) === 'number');
    table.querySelectorAll('th').forEach(x => x.removeAttribute('aria-sort')); th.setAttribute('aria-sort', down ? 'descending' : 'ascending');
    rows.sort((a, b) => { const x = value(a.cells[i]), y = value(b.cells[i]), r = typeof x === 'number' && typeof y === 'number' ? x === y ? 0 : x - y : String(x).localeCompare(String(y)); return down ? -r : r; });
    body.append(...rows);
  });
}
