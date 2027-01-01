// People you play with and against, who does what on the team, and where the goals came from.
import { $, esc, SITE, clock, won, pips } from './util.js';
import { loadBoard, face, ICON } from './board.js';
import { field } from './replay.js';
import { swings, swingTag } from './swings.js';
import { shotLab, goalLines, at } from './shots.js';

const day = e => new Date(e * 1000).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }), KM = .036, sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
const rec = gs => gs.reduce((r, g) => { const w = won(g); if (w != null) r[w ? 0 : 1]++; return r; }, [0, 0]), text = ([w, l]) => w + l ? `${w}–${l}` : '–', rate = ([w, l]) => w + l ? `${Math.round(100 * w / (w + l))}%` : '–';
const bar = ([w, l]) => `<i class="wl${w + l ? '' : ' none'}"><u style="width:${w + l ? 100 * w / (w + l) : 0}%"></u></i>`;
const best = (g, team = g.winner) => team == null ? null : g.players.filter(p => p.team === team).sort((a, b) => b.b[0] - a.b[0])[0]?.id;
/** gs newest first */
const streak = gs => { const d = gs.filter(g => won(g) != null); if (!d.length) return '–'; let n = 0; while (n < d.length && won(d[n]) === won(d[0])) n++; return `${n} ${won(d[0]) ? 'W' : 'L'}`; };
const topRun = gs => { let k = 0, top = 0; for (const g of gs) { k = won(g) ? k + 1 : 0; top = Math.max(top, k); } return top; };
const span = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : `${Math.round(s / 60)} min`;
const tile = (icon, v, name, sub) => `<div class="ptile"><b>${icon ? ICON[icon] : ''}${v}</b><span>${name}</span><small>${sub}</small></div>`;
const pictures = async () => { try { return SITE ? await loadBoard() : null; } catch { return null; } };
const pic = (d, p, cls) => face(d || { people: {} }, p.id.replace(/^discord:/, ''), cls, p.name);

function people(lib) {
  const m = new Map();
  for (const g of lib.games) if (g.team != null) for (const p of g.players) {
    if (p.id === lib.me || p.id.startsWith('local:')) continue;
    const r = m.get(p.id) || { id: p.id, name: p.name, last: g.epoch, w: [], a: [] }; m.set(p.id, r); (p.team === g.team ? r.w : r.a).push(g);
  }
  return [...m.values()].map(r => ({ ...r, n: r.w.length + r.a.length })).filter(r => r.n > 1).sort((a, b) => b.n - a.n || b.last - a.last);
}
const half = (t, gs) => `<span><small>${t}</small><strong>${text(rec(gs))}</strong>${bar(rec(gs))}</span>`;

/** ranks: only on your own PC, the last rank seen for each player. */
export async function peoplePage(app, lib, current, ranks) {
  const d = await pictures(); if (!current()) return;
  const all = people(lib), pairs = new Map(), known = new Map(all.map(p => [p.id, p])); let shown = 24;
  for (const g of lib.games) if (g.team != null) for (const t of [0, 1]) { const side = g.players.filter(p => p.team === t && known.has(p.id)).sort((a, b) => a.id < b.id ? -1 : 1);
    side.forEach((a, i) => side.slice(i + 1).forEach(b => { const k = `${a.id}\n${b.id}`, r = pairs.get(k) || { a, b, w: [], x: [] }; pairs.set(k, r); (t === g.team ? r.w : r.x).push(g); })); }
  const twos = [...pairs.values()].filter(r => r.w.length + r.x.length > 2).sort((a, b) => b.w.length + b.x.length - a.w.length - a.x.length).slice(0, 9);
  const card = r => `<a class="pcardx" href="#/players/${encodeURIComponent(r.id)}"><span class="ph">${pic(d, r, 'lg')}<b>${esc(r.name)}</b></span><span class="halves">${half('Together', r.w)}${half('Against', r.a)}</span>${ranks?.card(r.id) || ''}<small>Last played ${day(r.last)}</small></a>`;
  const draw = () => { const q = $('#pq').value.trim().toLowerCase(), list = all.filter(r => r.name.toLowerCase().includes(q)); $('#plist').innerHTML = `${list.length ? `<div class="pgrid">${list.slice(0, shown).map(card).join('')}</div>` : '<p class="muted">Nobody by that name.</p>'}${list.length > shown ? `<div class="row"><button id="pmore">Show more</button><span class="muted">${shown} of ${list.length}</span></div>` : ''}`; };
  app.innerHTML = all.length ? `<div class="top"><div><h1>Players</h1><span class="muted">Everyone you've shared at least two games with. The numbers are your wins and losses.${ranks?.note ? ` ${ranks.note}` : ''}</span></div><input type="search" id="pq" placeholder="Find a player" aria-label="Find a player"></div><div id="plist" style="margin-top:16px"></div>
    ${twos.length ? `<h2>Pairs</h2><p class="muted">Two people on your team together, or both against you, in three or more games.</p><div class="pgrid">${twos.map(r => `<div class="pcardx"><span class="ph">${pic(d, r.a)}${pic(d, r.b)}<b>${esc(r.a.name)} <em>+</em> ${esc(r.b.name)}</b></span><span class="halves">${half('With you', r.w)}${half('Against you', r.x)}</span></div>`).join('')}</div>` : ''}` : '<h1>Players</h1><div class="card empty">No repeat players yet. This fills up once you play someone twice.</div>';
  if (!all.length) return; draw(); $('#pq').oninput = () => { shown = 24; draw(); }; app.onclick = e => { if (e.target.closest('#pmore')) { shown += 24; draw(); } };
}

/** The slanted scoreboard, tiles and match tables at the top of one player's page. */
export async function versus(el, lib, id) {
  const games = lib.games.filter(g => g.team != null && g.players.some(p => p.id === id)), them = g => g.players.find(p => p.id === id), my = g => g.players.find(p => p.id === lib.me);
  const w = games.filter(g => them(g).team === g.team), a = games.filter(g => them(g).team !== g.team), who = them(games[0]), rw = rec(w), ra = rec(a), otw = w.filter(g => g.overtime), ota = a.filter(g => g.overtime);
  const big = a.filter(won).sort((x, y) => Math.abs(y.score[0] - y.score[1]) - Math.abs(x.score[0] - x.score[1]))[0], mv = p => a.filter(g => best(g) === p).length, name = esc(who.name);
  const last = [w[0] && `last together ${day(w[0].epoch)}`, a[0] && `last against ${day(a[0].epoch)}`].filter(Boolean).join(', ');
  el.innerHTML = `<div class="slant"><div class="sl one"><small>Together</small><b>${text(rw)}</b></div><div class="smid"><b>${rate(rw)} <i>/</i> ${rate(ra)}</b><small>won with / against</small></div><div class="sl two"><b>${text(ra)}</b><small>Head to head</small></div></div><p class="muted mid">Your wins and losses. ${last[0].toUpperCase()}${last.slice(1)}.</p>
    <div class="grid two versus-cols"><section class="onteam"><h2>On your team</h2>${w.length ? `<div class="ptiles">${tile('streak', streak(w), 'current streak', 'together')}${tile('score', topRun(w), 'best win streak', 'together')}${tile('long', span(sum(w, g => g.duration)), 'played together', `${w.length} game${w.length === 1 ? '' : 's'}`)}${tile('time', text(rec(otw)), 'overtime', otw.length ? `${rate(rec(otw))} won` : 'none yet')}${tile('', `${swings(w).comeback} / ${swings(w).throw}`, 'comebacks / throws', 'from 3 or more goals')}</div><div id="vshare"></div>${log(w, lib.me, id, name)}` : '<p class="muted">You haven\'t been teammates yet.</p>'}</section>
    <section class="onother"><h2>On the other team</h2>${a.length ? `<div class="ptiles">${tile('streak', streak(a), 'current streak', 'against them')}${tile('crown', `${mv(lib.me)}–${mv(id)}`, 'MVPs', 'you – them')}${tile('goal', `${sum(a, g => my(g).b[1])}–${sum(a, g => them(g).b[1])}`, 'goals', 'you – them')}${tile('time', text(rec(ota)), 'overtime', ota.length ? `${rate(rec(ota))} won` : 'none yet')}${tile('', `${swings(a).comeback} / ${swings(a).throw}`, 'comebacks / throws', 'from 3 or more goals')}${big ? tile('', `+${Math.abs(big.score[0] - big.score[1])}`, 'biggest win', day(big.epoch)) : ''}</div>${log(a, lib.me, id, name)}` : '<p class="muted">You haven\'t faced each other yet.</p>'}</section></div>`;
  if (w.length) mountShare($('#vshare', el), w, lib.me, id, name);
  el.onclick = e => { const b = e.target.closest('[data-page]'); if (!b) return; const box = b.closest('.vlog'), rows = [...box.querySelectorAll('tbody tr')], at = Math.max(0, +box.dataset.at + +b.dataset.page * 10); box.dataset.at = at; rows.forEach((r, i) => { r.hidden = i < at || i >= at + 10; }); box.querySelector('[data-page="-1"]').disabled = !at; box.querySelector('[data-page="1"]').disabled = at + 10 >= rows.length; box.querySelector('.vsay').textContent = `${at + 1}–${Math.min(rows.length, at + 10)} of ${rows.length}`; };
  const d = await pictures(), h = $('#vface'); if (h) h.innerHTML = pic(d, who, 'lg');
}
function log(gs, me, id, name) {
  const cells = (g, p) => { const x = g.players.find(q => q.id === p); return x ? [0, 1, 2, 3, 4].map(i => `<td class="${i ? '' : 'sep'}">${x.b[i]}${!i && best(g) === p ? ' ★' : ''}</td>`).join('') : '<td class="sep" colspan="5">-</td>'; }, heads = ['Pts', 'G', 'A', 'Sv', 'Sh'].map((t, i) => `<th class="${i ? '' : 'sep'}">${t}</th>`).join('');
  return `<h3>Game by game</h3><div class="card vlog" data-at="0"><div class="scroll"><table data-fixed><thead><tr><th></th><th></th><th colspan="5" class="sep">You</th><th colspan="5" class="sep">${name}</th></tr><tr><th>Game</th><th></th>${heads}${heads}</tr></thead><tbody>${gs.map((g, i) => `<tr${i > 9 ? ' hidden' : ''}><td><a class="ln" href="#/replay/${esc(g.id)}">${day(g.epoch)}</a> <span class="muted">${g.size}v${g.size}</span> ${swingTag(g)}</td><td class="${won(g) ? 'win' : 'loss'}">${won(g) == null ? '-' : won(g) ? 'W' : 'L'}</td>${cells(g, me)}${cells(g, id)}</tr>`).join('')}</tbody></table></div><p class="muted vfoot">${gs.length > 10 ? `<button data-page="-1" disabled>Newer</button><span class="vsay">1–10 of ${gs.length}</span><button data-page="1">Older</button>` : ''}<span>★ MVP</span></p></div>`;
}

const ROWS = [['Points', 0], ['Goals', 1], ['Assists', 2], ['Saves', 3], ['Shots', 4], ['MVPs', -1]];
/** Your part of what the team did. With `id`, also theirs. */
export function mountShare(el, games, me, id, name) {
  const by = {}; games.filter(g => g.size > 1 && g.players.filter(p => p.team === g.team).length === g.size).forEach(g => (by[g.size] ||= []).push(g));
  const sizes = Object.keys(by).sort((a, b) => by[b].length - by[a].length); if (!sizes.length) { el.innerHTML = ''; return; } let size = sizes[0];
  const draw = () => {
    const gs = by[size], val = (g, p, i) => i < 0 ? +(best(g) === p.id && won(g) === true) : p.b[i], total = (who, i) => sum(gs, g => sum(g.players.filter(p => p.team === g.team && (!who || p.id === who)), p => val(g, p, i)));
    el.innerHTML = `<div class="dh"><h3>Who does what</h3>${sizes.length > 1 ? `<div class="seg">${sizes.map(z => `<button data-z="${z}" class="${z === size ? 'on' : ''}">${z}v${z}</button>`).join('')}</div>` : ''}</div><div class="card share"><div class="legend"><span><i style="background:var(--blue)"></i>You</span>${id ? `<span><i class="them"></i>${name}</span>` : ''}${id && +size === 2 ? '' : `<span><i class="rest"></i>${id ? 'Third player' : 'Teammates'}</span>`}</div>
      ${ROWS.map(([t, i]) => { const all = total(null, i), a = total(me, i), b = id ? total(id, i) : 0, pc = v => all ? Math.round(100 * v / all) : 0; return `<div class="sh"><span>${t}</span><i data-tip="${t}: you ${a}${id ? `, ${name} ${b}` : ''}, team ${all}">${all && a ? `<u style="width:${100 * a / all}%">${pc(a) >= 12 ? `${pc(a)}%` : ''}</u>${id ? `<u class="them" style="width:${100 * b / all}%">${pc(b) >= 12 ? `${pc(b)}%` : ''}</u>` : ''}` : '<small>0%</small>'}<em style="left:${100 / size}%"></em></i></div>`; }).join('')}
      <p class="muted">Share of the team's total over ${gs.length} ${size}v${size} game${gs.length === 1 ? '' : 's'}. The line marks an even share. Point at a bar for the numbers.</p></div>`;
  };
  draw(); el.addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (b) { size = b.dataset.z; draw(); } });
}

/** Every goal in these games on one field, your team attacking to the right. Each mark opens that goal in 3D. */
export function goalMap(games) {
  const f = field(false), list = [], wide = f.x / field(false, true).x, long = f.y / field(false, true).y; // goals on the bigger 4v4 arenas are shrunk to fit
  for (const g of games) if (g.shots && g.mode === 'Soccar' && g.team != null) for (let [mine, ours, , , , tx, ty, , out, xg, rt, speed, , [x, y, z]] of g.shots) if (out === 'goal') { if (/4v4[ _]Arena/i.test(g.map || '')) { x *= wide; y *= long; } const s = g.team ? -1 : 1; list.push({ mine, ours, x: x * s, y: y * s, tx: tx * s, ty: ty * s, xg, z, rt, speed, g, far: Math.hypot(x, (ours ? 1 : -1) * f.y - y * s) }); }
  if (!list.length) return '';
  const zone = l => { const c = [0, 0, 0]; l.forEach(s => c[s.far < 2560 ? 0 : s.far < 5120 ? 1 : 2]++); return c; }, us = list.filter(s => s.ours), them = list.filter(s => !s.ours);
  const strip = (t, l, c) => { const z = zone(l), n = l.length || 1; return `<div><b>${t}: ${l.length}</b> <span class="muted">${l.filter(s => s.z > 400).length} aerial</span><div class="zones" style="--c:${c}">${z.map((v, i) => v ? `<i class="z${i}" style="flex:${v / n}"></i>` : '').join('')}</div><small class="muted">${z[0]} close, ${z[1]} middle, ${z[2]} long</small></div>`; };
  const shots = [...list].sort((a, b) => a.g.epoch - b.g.epoch || a.rt - b.rt).map(s => ({ ...s, out: 'goal', side: s.ours ? 0 : 1, ring: s.ours && !s.mine, group: s.mine ? 'mine' : s.ours ? 'mate' : 'them', who: s.mine ? 'You' : s.ours ? 'Teammate' : 'Opponent', aerial: s.z > 400, at: at(s.rt, day(s.g.epoch)), go: `href="#/replay/${esc(s.g.id)}/${s.rt}"` }));
  return `<div class="card gmap">${shotLab(shots, f, { groups: [['mine', 'Your goals'], ['mate', "Teammates' goals"], ['them', 'Conceded']], ends: goalLines(f), extra: `<div class="grid two">${strip('Scored', us, 'var(--blue)')}${strip('Conceded', them, 'var(--orange)')}</div>` })}<p class="muted">Your team attacks to the right. Each mark is the scorer's last touch.</p></div>`;
}
