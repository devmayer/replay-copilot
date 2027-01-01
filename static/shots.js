// A map of shots with a table: every shot is a layer you can pick out, or switch off.
import { esc, clock } from './util.js';
import { outline, viewBox } from './replay.js';

const RESULT = { goal: 'Goal', saved: 'Saved', missed: 'Missed' };
/** shots: [{x, y, tx, ty, out, xg, speed, side, who, at, group, ring, go}]. groups: [[key, name]], the on/off buttons above the map. at: what the "When" column says. go: the attributes of the Watch link. */
export function shotLab(shots, f, { groups, extra = '', ends = '' } = {}) {
  groups ||= [['goal', 'Goals'], ['saved', 'Saved'], ['missed', 'Missed']];
  const list = shots.map((s, i) => ({ ...s, n: i + 1, group: s.group || s.out })), chance = list.some(s => s.xg != null), order = { missed: 0, saved: 1, goal: 2 };
  const mark = s => {
    const x = Math.round(s.y), y = Math.round(-s.x), gray = s.out === 'missed', c = gray ? 'var(--ink2)' : 'var(--c)', solid = s.out === 'goal' && !s.ring;
    return `<g class="sm t${s.side}line${s.out === 'goal' ? ' scored' : ''}" data-n="${s.n}" data-g="${s.group}" data-tip="${esc(`${s.n}. ${s.who ? `${s.who}, ` : ''}${RESULT[s.out].toLowerCase()}\n${Math.round(s.speed * .036)} km/h${s.xg == null ? '' : `, ${Math.round(100 * s.xg)}% chance`}`)}">
      ${s.tx == null ? '' : `<path class="way" d="M${x} ${y}L${Math.round(s.ty)} ${Math.round(-s.tx)}" stroke="${c}"/><circle class="end" cx="${Math.round(s.ty)}" cy="${Math.round(-s.tx)}" r="70" fill="${c}"/>`}<g class="pin" style="transform-origin:${x}px ${y}px"><circle cx="${x}" cy="${y}" r="190" fill="var(--surface)"/><circle cx="${x}" cy="${y}" r="140" fill="${solid ? c : 'var(--surface)'}" stroke="${c}" stroke-width="32"/><text x="${x}" y="${y}" dy=".36em" style="fill:${solid ? 'var(--page)' : 'var(--ink)'}">${s.n}</text></g></g>`;
  };
  const people = new Set(list.map(s => s.who)).size > 1;
  const row = s => `<tr data-n="${s.n}" data-g="${s.group}"><td><input type="checkbox" data-vis checked aria-label="Show shot ${s.n} on the map"></td><td data-v="${s.n}"><button class="num t${s.side}line ${s.out}${s.ring ? ' ring' : ''}" aria-pressed="false" aria-label="Pick out shot ${s.n}">${s.n}</button></td>${people ? `<td class="l">${esc(s.who || '')}</td>` : ''}<td class="l">${s.at}</td><td class="l">${RESULT[s.out]}${s.aerial ? ' <span class="muted">aerial</span>' : ''}</td><td data-v="${s.speed}">${Math.round(s.speed * .036)} km/h</td>${chance ? `<td data-v="${s.xg ?? -1}">${s.xg == null ? '' : `${Math.round(100 * s.xg)}%`}</td>` : ''}<td><${s.go.startsWith('href') ? 'a' : 'button'} class="btn" ${s.go}>Watch</${s.go.startsWith('href') ? 'a' : 'button'}></td></tr>`;
  // When every shot is at one end, only that half is shown, so the marks get twice the room.
  const box = viewBox(f).split(' ').map(Number), away = list.every(s => s.y > -300 && (s.ty ?? 0) > -300), home = list.every(s => s.y < 300 && (s.ty ?? 0) < 300);
  if (away || home) { box[2] = box[2] / 2 + 500; if (away) box[0] = -500; }
  const count = k => list.filter(s => s.group === k).length;
  return `<div class="shotlab${away || home ? ' half' : ''}"><div class="cols2"><div><div class="row lay">${groups.filter(([k]) => count(k)).map(([k, t]) => `<button class="tog" data-grp="${k}" aria-pressed="true">${t} <b>${count(k)}</b></button>`).join('')}<button class="quiet" data-all>Hide all</button></div>
    <svg class="shots" viewBox="${box.join(' ')}" role="img" aria-label="Map of the shots. The table below lists each one."><g class="faint">${outline(f)}</g>${ends}${[...list].sort((a, b) => order[a.out] - order[b.out]).map(mark).join('')}</svg>
    <div class="legend"><span><i class="dot" style="background:var(--ink)"></i>Goal</span>${list.some(s => s.ring) ? `<span><i class="dot hollow"></i>Teammate's goal</span>` : ''}${count('saved') ? '<span><i class="dot hollow"></i>Saved</span>' : ''}${count('missed') ? '<span><i class="dot hollow gray"></i>Missed</span>' : ''}<span class="muted">Pick a shot on the map or in the table to see where it went. Untick one to hide it.</span></div>${extra}</div>
    <div class="scroll shotrows"><table><thead><tr><th></th><th>Shot</th>${people ? '<th class="l">Who</th>' : ''}<th class="l">When</th><th class="l">Result</th><th>Speed</th>${chance ? '<th data-tip="How often shots like this one go in">Chance</th>' : ''}<th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div></div></div>`;
}
export const goalLines = f => `<path d="M${-f.y} ${-f.gw}V${f.gw}" stroke="var(--blue)" stroke-width="70"/><path d="M${f.y} ${-f.gw}V${f.gw}" stroke="var(--orange)" stroke-width="70"/>`;
export const at = (rt, day = '') => `${day ? `${day}, ` : ''}${clock(rt)}`;

const both = (lab, n) => lab.querySelectorAll(`[data-n="${n}"]`);
function show(lab, n, on) { lab.querySelector(`svg [data-n="${n}"]`).classList.toggle('off', !on); const r = lab.querySelector(`tr[data-n="${n}"]`); r.classList.toggle('off', !on); r.querySelector('[data-vis]').checked = on; }
function pick(lab, n) {
  const was = lab.dataset.pick; lab.querySelectorAll('.picked').forEach(e => e.classList.remove('picked')); lab.querySelectorAll('.num[aria-pressed=true]').forEach(b => b.setAttribute('aria-pressed', false));
  if (!n || was === n) { delete lab.dataset.pick; return; }
  lab.dataset.pick = n; show(lab, n, true); both(lab, n).forEach(e => e.classList.add('picked'));
  const m = lab.querySelector(`svg [data-n="${n}"]`), r = lab.querySelector(`tr[data-n="${n}"]`), box = r.closest('.scroll'); m.parentNode.append(m); r.querySelector('.num').setAttribute('aria-pressed', true);
  const top = r.offsetTop - 40; if (top < box.scrollTop || top + r.offsetHeight + 40 > box.scrollTop + box.clientHeight) box.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
const label = lab => { const any = [...lab.querySelectorAll('tbody tr:not([hidden]) [data-vis]')].some(c => c.checked); lab.querySelector('[data-all]').textContent = any ? 'Hide all' : 'Show all'; };
document.addEventListener('click', e => {
  const lab = e.target.closest?.('.shotlab'); if (!lab || e.target.closest('.btn')) return;
  const g = e.target.closest('[data-grp]'), all = e.target.closest('[data-all]'), one = e.target.closest('[data-n]');
  if (e.target.matches('[data-vis]')) { const n = one.dataset.n; if (!e.target.checked && lab.dataset.pick === n) pick(lab, n); show(lab, n, e.target.checked); label(lab); }
  else if (g) { const on = g.getAttribute('aria-pressed') !== 'true'; g.setAttribute('aria-pressed', on); lab.querySelectorAll(`[data-g="${g.dataset.grp}"]`).forEach(x => x.toggleAttribute('hidden', !on)); if (!on && lab.querySelector('tr.picked[hidden]')) pick(lab); label(lab); }
  else if (all) { const on = all.textContent === 'Show all'; pick(lab); lab.querySelectorAll('tbody tr:not([hidden])').forEach(r => show(lab, r.dataset.n, on)); label(lab); }
  else if (one) { pick(lab, one.dataset.n); label(lab); }
  else if (e.target.closest('svg')) pick(lab);
});
document.addEventListener('pointerover', e => { const lab = e.target.closest?.('.shotlab'); document.querySelectorAll('.shotlab .hov').forEach(x => x.classList.remove('hov')); const one = lab && e.target.closest('[data-n]'); if (one) both(lab, one.dataset.n).forEach(x => x.classList.add('hov')); });
