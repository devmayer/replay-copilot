// Leaderboard, head-to-head and records, on 6mans only. The server sends each game's numbers and this adds them up.
import { $, esc, clock, SITE } from './util.js';
import { loadingBar, readJson } from './loading.js';

const kmh = v => Math.round(v * .036), one = v => v.toFixed(1), whole = v => String(Math.round(v)), pct = v => `${Math.round(v)}%`;
/** key: [name, how a number is shown, what it means, average over 'time' instead of games, 1 for a total] */
const RANK = {
  score: ['Points', whole, 'Scoreboard points a game.'], wins: ['Win rate', pct, 'Share of games won.'], goals: ['Goals', one, 'Goals a game.'], assists: ['Assists', one, 'Assists a game.'],
  saves: ['Saves', one, 'Saves a game.'], shots: ['Shots', one, 'Shots on goal a game.'], shooting: ['Shooting', pct, 'Share of shots that went in.'], demos: ['Demos', one, 'Cars blown up a game.'],
  boost_stolen: ['Boost stolen', whole, "Boost taken from the other team's half a game."], avg_speed: ['Speed', v => `${kmh(v)} km/h`, 'Average speed.', 1], pct_supersonic: ['Supersonic', pct, 'Share of the time at top speed.', 1],
  on_ball: ['Time on ball', one, 'Seconds on the ball a game.'], held: ['Possession', whole, 'How much of the time their team touched the ball last, in percent.'],
  high_aerials: ['High aerials', one, 'Hits high in the air a game.'], flip_resets: ['Flip resets', one, 'Flip resets a game.'],
  psychos: ['Psychos', whole, 'Goals off their own backboard, the full length of the field. In total, as they are rare.', 0, 1],
};
/** Only on the ranked leaderboard: who plays the most. */
const GRIND = { played: ['Games played', whole, 'Who plays the most ranked.'], hours: ['Hours played', one, 'Time in ranked games, without menus and queues.'] };
const STAT = { ...RANK, ...GRIND };
const line = d => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  streak: line('<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-4 0-7 2-10.5z"/>'), crown: line('<path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 10H5zM5 21h14"/>'), time: line('<circle cx="12" cy="13" r="8"/><path d="M12 9v4M9.5 2h5M19 5l1.5 1.5"/>'),
  goal: line('<circle cx="16" cy="12" r="5"/><path d="M2 8h6M1 12h7M3 16h5"/>'), high: line('<circle cx="12" cy="6" r="3.5"/><path d="M12 21v-8M8.5 16 12 12.5 15.5 16M4 21h16"/>'),
  odds: line('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>'), save: line('<path d="M12 2 4 5.5v6c0 5 3.5 8.5 8 10.5 4.5-2 8-5.5 8-10.5v-6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>'),
  play: line('<path d="M13 2 4 14h7l-1 8 10-13h-7z"/>'), score: line('<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3c0 4 2 5.5 4.5 5.5M17 5h4c0 4-2 5.5-4.5 5.5M12 14v4M8 21h8l-1-3H9z"/>'),
  goals: line('<path d="M3 20V6h18v14M3 11h18M3 15.5h18M8 6v14M12.5 6v14M17 6v14"/>'), saves: line('<path d="M8 21v-5L4.5 11.5l1.5-1.5L9 12V5a1.3 1.3 0 0 1 2.600 0V3.5a1.3 1.3 0 0 1 2.600 0V5a1.3 1.3 0 0 1 2.600 0v9c0 3-1 4-1.800 5v2z"/>'),
  demos: line('<path d="m12 2 2 5.5 5.5-2.5-2.5 5.5L22 12l-5 2 2.5 5.5-5.5-2.5L12 22l-2-5-5.5 2.5L7 14l-5-2 5-1.5L4.5 5 10 7.5z"/>'), long: line('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
};
/** Records: [name, how it's shown, what it means, where it comes from] */
const RECORDS = {
  goal: ['Fastest goal', v => `${kmh(v)} km/h`, "The ball's speed as it went in.", 'f'], high: ['Highest goal', v => `${(v / 100).toFixed(1)} m`, 'How high the ball was when it was hit.', 'f'],
  odds: ['Unlikeliest goal', v => `${Math.max(1, Math.round(v * 100))}% chance`, 'Estimated chance of that shot going in.', 'f'], save: ['Biggest save', v => `${Math.round(v * 100)}% shot`, 'Estimated chance that shot had of going in.', 'f'],
  play: ['Best single hit', v => `+${v}% threat`, "How much threat one hit added: the chance of a goal in the next 5 seconds.", 'f'], score: ['Most points', whole, 'In one game.', 's'], goals: ['Most goals', whole, 'In one game.', 's'],
  saves: ['Most saves', whole, 'In one game.', 's'], demos: ['Most demos', whole, 'In one game.', 's'],
};
const BOARD = { stat: 'score', days: '0', size: '0', picked: [] }, RANKED = { stat: 'played', days: '7', size: '', picked: [], ranked: true };
let S = BOARD, kept = null;

export async function loadBoard(part) { kept ||= readJson('/api/board', part).catch(e => { kept = null; throw e; }); return kept; }
export const forgetBoard = () => { kept = null; };
const uid = me => me?.split(':')[1];
export function face(d, id, cls = '', as = '?') {
  const [name, pic] = d.people[id] || [as, '']; const hue = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7) * 47 % 360; // the same color as on the rest of 6mans
  return pic ? `<img class="av ${cls}" src="${esc(pic)}" alt="" loading="lazy">` : `<span class="av ${cls}" style="background:hsl(${hue} 60% 72%)">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}
const nameOf = (d, id) => esc(d.people[id]?.[0] || 'Unknown');

function totals(d, games) {
  const all = new Map(), at = Object.fromEntries(d.keys.map((k, i) => [k, i + 3]));
  for (const g of games) for (const p of g.p) {
    const r = all.get(p[0]) || { id: p[0], n: 0, w: 0, decided: 0, time: 0, sum: {}, by: {} }; all.set(p[0], r); r.n++; if (p[1] != null) { r.decided++; r.w += p[1]; } r.time += p[2];
    for (const k of d.keys) { const v = p[at[k]]; if (v == null) continue; const by = RANK[k]?.[3] ? p[2] : 1; r.sum[k] = (r.sum[k] || 0) + v * by; r.by[k] = (r.by[k] || 0) + by; }
  }
  return [...all.values()].map(r => ({ ...r, v: { ...Object.fromEntries(d.keys.map(k => [k, r.by[k] ? r.sum[k] / (RANK[k]?.[4] ? 1 : r.by[k]) : null])), played: r.n, hours: r.time / 3600, wins: r.decided ? 100 * r.w / r.decided : null, shooting: r.sum.shots ? 100 * (r.sum.goals || 0) / r.sum.shots : null } }));
}
export function records(d, games = d.games) {
  const out = [];
  for (const [k, [, , , from]] of Object.entries(RECORDS)) {
    let top = null; const i = d.keys.indexOf(k) + 3;
    for (const g of games) for (const [who, v, rt] of from === 'f' ? (g.f[k] ? [g.f[k]] : []) : g.p.map(p => [p[0], p[i], null])) if (v && (!top || (k === 'odds' ? v < top.v : v > top.v))) top = { k, who, v, rt, g };
    if (top) out.push(top);
  }
  return out;
}
const watch = r => `#/replay/${esc(r.g.g)}${r.rt == null ? '' : `/${r.rt}`}`;
const need = rows => rows.filter(r => r.n >= 3).length >= 3 ? 3 : 1;

/** Teams of two that win the most together, from three games up. */
function duos(d, games) {
  const m = new Map();
  for (const g of games) for (const side of [0, 1]) { const t = g.p.filter(p => p[1] === side).map(p => p[0]).sort(); t.forEach((a, i) => t.slice(i + 1).forEach(b => { const r = m.get(a + b) || { a, b, w: 0, n: 0 }; m.set(a + b, r); r.n++; r.w += side; })); }
  // A few games prove little, so each pair starts from an even record of two games.
  const list = [...m.values()].filter(r => r.n > 2 && r.w * 2 > r.n).sort((x, y) => (y.w + 1) / (y.n + 2) - (x.w + 1) / (x.n + 2)).slice(0, 6);
  return list.length ? `<h2>Best duos</h2><p class="muted">Teammates who win the most together, from three games up.</p><div class="wall">${list.map((r, i) => `<div class="duo"><em>${i + 1}</em><span>${face(d, r.a, 'lg')}${face(d, r.b, 'lg')}</span><b>${nameOf(d, r.a)} + ${nameOf(d, r.b)}</b><strong>${r.w}–${r.n - r.w}</strong><small>${Math.round(100 * r.w / r.n)}% won</small></div>`).join('')}</div>` : '';
}

export async function boardPage(app, me, current, ranked) {
  const d = await (ranked ? readJson('/api/ranked', loadingBar(app, 'Adding up every ranked game')) : loadBoard(loadingBar(app, 'Adding up every game'))); if (!current()) return;
  S = ranked ? RANKED : BOARD;
  const mine = uid(me), sizes = [...new Set(d.games.map(g => ranked ? g.l : g.n))].sort(), SHOWN = ranked ? { ...GRIND, ...RANK } : RANK;
  if (ranked && !d.games.length) { app.innerHTML = '<h1>Ranked leaders</h1><div class="card empty"><p>No public ranked games yet. Add one and set it to Public to get on the board.</p><a class="btn main" href="#/live/add">Add games</a></div>'; return; }
  if (ranked && +S.days && !d.games.some(g => g.e >= Date.now() / 1000 - S.days * 86400)) S.days = '0';
  if (!d.games.length) { app.innerHTML = '<h1>Stat leaders</h1><div class="card empty">No games yet. As soon as someone adds a replay, this fills up.</div>'; return; }
  app.innerHTML = `<div class="top"><div><h1>${ranked ? 'Ranked leaders' : 'Stat leaders'}</h1><span class="muted" id="bsay"></span></div><div class="row" style="margin:0"><select id="bd" aria-label="When"><option value="0">All time</option><option value="30">Last 30 days</option><option value="7">Last 7 days</option></select>${sizes.length > 1 ? `<select id="bs" aria-label="${ranked ? 'Playlist' : 'Team size'}"><option value="${ranked ? '' : 0}">${ranked ? 'Every playlist' : 'Every team size'}</option>${sizes.map(n => `<option value="${esc(n)}">${ranked ? esc(n) : `${n}v${n}`}</option>`).join('')}</select>` : ''}</div></div>
    <div class="picks" id="picks" role="group" aria-label="Stat">${Object.entries(SHOWN).map(([k, [t]]) => `<button data-stat="${k}">${t}</button>`).join('')}</div><div id="bt"></div>`;
  $('#bd').value = S.days; if ($('#bs')) $('#bs').value = S.size;
  const draw = () => {
    const from = +S.days && Date.now() / 1000 - S.days * 86400, games = d.games.filter(g => g.e >= from && (ranked ? !S.size || g.l === S.size : !+S.size || g.n === +S.size)), rows = totals(d, games), least = GRIND[S.stat] ? 1 : need(rows);
    const [name, show, what] = STAT[S.stat], list = rows.filter(r => r.n >= least && r.v[S.stat] != null).sort((a, b) => b.v[S.stat] - a.v[S.stat] || b.n - a.n), top = list[0]?.v[S.stat] || 1, spot = list.findIndex(r => r.id === mine);
    app.querySelectorAll('[data-stat]').forEach(b => { b.classList.toggle('on', b.dataset.stat === S.stat); b.setAttribute('aria-pressed', b.dataset.stat === S.stat); });
    $('#bsay').textContent = `${games.length}${ranked ? ' public ranked' : ''} game${games.length === 1 ? '' : 's'}${ranked ? '' : ' with replays'}. ${what} ${ranked ? 'This never changes 6mans MMR or stats.' : 'This ranks stats from replays, not MMR.'}${least > 1 ? ` You need ${least} games to be ranked.` : ''}`;
    if (!list.length) { $('#bt').innerHTML = '<div class="card empty">No games fit these filters.</div>'; return; }
    S.picked = S.picked.filter(id => rows.some(r => r.id === id)); const [a, b] = S.picked.map(id => rows.find(r => r.id === id)), sel = r => `data-who="${esc(r.id)}" aria-pressed="${S.picked.includes(r.id)}"`;
    const under = r => S.stat === 'played' ? (r.decided ? `${Math.round(r.v.wins)}% won` : '') : `${r.n} game${r.n === 1 ? '' : 's'}`;
    const step = (r, i) => r ? `<button class="step p${i + 1}" ${sel(r)}>${face(d, r.id, 'xl')}<b class="pname">${nameOf(d, r.id)}</b><span data-rank="${esc(r.id)}"></span><span class="block"><em>${i + 1}</em><strong>${show(r.v[S.stat])}</strong><small>${under(r)}</small></span></button>` : '<span></span>';
    $('#bt').innerHTML = `<p class="muted">Click two players to compare them.</p><div class="podium">${[1, 0, 2].map(i => step(list[i], i)).join('')}</div>
      ${spot > 0 ? `<p class="note">You're number ${spot + 1} for ${name.toLowerCase()}, with ${show(list[spot].v[S.stat])}. ${nameOf(d, list[spot - 1].id)} is next, with ${show(list[spot - 1].v[S.stat])}.</p>` : spot === 0 ? `<p class="note">You're number one for ${name.toLowerCase()}.</p>` : ''}
      ${b ? duel(d, a, b, mine) : ''}
      ${list.length > 3 ? `<div class="ladder">${list.slice(3).map((r, i) => `<button class="rung ${r.id === mine ? 'mine' : ''}" ${sel(r)}><em>${i + 4}</em>${face(d, r.id)}<b>${nameOf(d, r.id)}<span data-rank="${esc(r.id)}"></span></b><i><u style="width:${Math.max(2, 100 * r.v[S.stat] / top)}%"></u></i><strong>${show(r.v[S.stat])}</strong><small>${under(r)}</small></button>`).join('')}</div>` : ''}
      
      <h2>Records</h2><p class="muted">The best anyone has done${+S.days ? ` in the last ${S.days} days` : ''}. Click one to watch it.</p><div class="wall">${records(d, games).map(r => card(d, r, mine)).join('')}</div>${duos(d, games)}${a && !b ? `<div class="pickbar" role="status">${face(d, a.id)}<span><b>${a.id === mine ? 'You' : nameOf(d, a.id)}</b> picked. Now pick a player to compare with.</span>${a.id !== mine && rows.some(r => r.id === mine) ? `<button class="main" data-who="${esc(mine)}">Compare with me</button>` : ''}<button data-shut>Cancel</button></div>` : ''}`;
  };
  draw();
  $('#bd').onchange = e => { S.days = e.target.value; draw(); }; if ($('#bs')) $('#bs').onchange = e => { S.size = e.target.value; draw(); };
  app.onclick = e => {
    const stat = e.target.closest('[data-stat]'), who = e.target.closest('[data-who]'), shut = e.target.closest('[data-shut]');
    $('#bt').classList.toggle('still', !stat); // the podium only rises again for a new stat
    if (stat) { S.stat = stat.dataset.stat; draw(); }
    if (shut) { S.picked = []; draw(); }
    if (who) {
      const id = who.dataset.who, had = S.picked.includes(id); S.picked = had ? S.picked.filter(x => x !== id) : [S.picked[0], id].filter(Boolean); draw(); // a third pick takes the second one's place
      if (!had && S.picked[1]) $('#duel').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); else app.querySelector(`.podium [data-who="${CSS.escape(id)}"], .ladder [data-who="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    }
  };
}
function card(d, r, mine) {
  const [name, show, what] = RECORDS[r.k];
  return `<a class="rec ${r.who === mine ? 'mine' : ''}" href="${watch(r)}">${ICON[r.k]}<span class="rl">${name}</span><strong>${show(r.v)}</strong><span class="rw">${face(d, r.who)}${nameOf(d, r.who)}<span data-rank="${esc(r.who)}"></span></span><small>${what}</small><span class="go">${r.rt == null ? 'Open the game' : 'Watch it'} &rarr;</span></a>`;
}
function duel(d, a, b, mine) {
  const who = r => r.id === mine ? 'You' : nameOf(d, r.id);
  const rows = Object.entries(RANK).filter(([k]) => a.v[k] != null && b.v[k] != null); let up = 0, down = 0;
  const body = rows.map(([k, [t, show]]) => { const x = a.v[k], y = b.v[k], m = Math.max(x, y) || 1, same = show(x) === show(y); if (!same) x > y ? up++ : down++; return `<div class="dr"><b class="${!same && x > y ? 'won' : ''}">${show(x)}</b><i class="lf"><u style="width:${100 * x / m}%"></u></i><span>${t}</span><i><u style="width:${100 * y / m}%"></u></i><b class="${!same && y > x ? 'won' : ''}">${show(y)}</b></div>`; }).join('');
  return `<div class="card duelcard" id="duel"><div class="dh"><div class="dp">${face(d, a.id, 'lg')}<div><b>${who(a)}</b><small>ahead in ${up}</small></div></div><span class="versus">VS</span><div class="dp r"><div><b>${who(b)}</b><small>ahead in ${down}</small></div>${face(d, b.id, 'lg')}</div></div>${body}<button data-shut>Close comparison</button></div>`;
}

/** A short line of your form above your games, with the records you hold. */
export function banner(lib) {
  const gs = lib.games.filter(g => g.winner != null && g.team != null); if (!gs.length) return '';
  const w = gs.filter(g => g.winner === g.team).length, first = gs[0].winner === gs[0].team; let run = 0; while (run < gs.length && (gs[run].winner === gs[run].team) === first) run++;
  const mean = k => gs.reduce((a, g) => a + (g.me?.[k] || 0), 0) / gs.length, tile = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
  const rec = l => { const x = l.filter(g => g.winner === g.team).length; return `${x} - ${l.length - x}`; }, six = gs.filter(g => g.site), own = gs.filter(g => !g.site);
  return `<div class="formstrip">${six.length && own.length && !SITE?.example ? tile(rec(six), '6mans games') + tile(rec(own), 'other games') : tile(`${w} - ${gs.length - w}`, 'won - lost')}${tile(`${Math.round(100 * w / gs.length)}%`, six.length && own.length ? 'win rate overall' : 'win rate')}${tile(run, `game ${first ? 'winning' : 'losing'} run`)}${tile(whole(mean('score')), 'points a game')}${tile(one(mean('goals')), 'goals a game')}${tile(one(mean('saves')), 'saves a game')}<div id="held"></div></div>`;
}
/** Fills in the records you hold, once the leaderboard has loaded. */
export async function held(me) {
  try { const d = await loadBoard(), box = () => $('#held'), list = records(d).filter(r => r.who === uid(me)); if (box() && list.length) box().innerHTML = `<span class="muted">Records you hold</span>${list.map(r => `<a class="medal" href="${watch(r)}">${ICON[r.k]}${RECORDS[r.k][0]}<b>${RECORDS[r.k][1](r.v)}</b></a>`).join('')}`; } catch { /* the banner is fine without it */ }
}
