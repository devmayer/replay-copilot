// Coaching: mistakes you repeat across a session, measured against the players you face, with the moments to watch.
import { $, esc, clock, mean, STATS, TIPS, fmt, per5, has, won, when, average, SITE } from './util.js';
import { PITCH, voiceCard } from './voice.js';
import { sessions } from './insights.js';
import { perGame, toggle } from './drill.js';
import { duel, gaps } from './gaps.js';
import { kickoffs } from './kickoff.js';
import { field, outline, viewBox } from './replay.js';
import { shotLab, goalLines, at } from './shots.js';
import { why } from './how.js';

/** Each habit: name, what counts, what to do. live = the matching warning on the Live screen. */
export const HABITS = {
  empty: { name: 'Driving past small pads', what: 'You had no boost and drove past two or more small pads you could have taken.', fix: 'Bend your path a little so you roll over the pads on your way.', live: 'empty' },
  bunched: { name: 'Bunched up on defense', what: 'They were attacking and you sat right next to your teammate instead of behind them.', fix: 'When your teammate goes to the ball, drop back towards your net so they have to beat you both.' },
  ahead: { name: 'Caught past the ball', what: 'They took a shot while you were on the wrong side of the ball and your team was short at the back.', fix: 'After your hit, head back towards your goal straight away.' },
  beaten: { name: 'Beat to the ball', what: 'An opponent got there just before you, and no teammate was covering behind you.', fix: 'If you will be late and you are the last one back, turn away and get between the ball and your net.' },
  whiff: { name: 'Missing the ball', what: 'You went for the ball, missed, and an opponent got it next.', fix: 'Line up earlier, and slow down a little before you jump.' },
  giveaway: { name: 'Giving the ball away', what: 'In your own half, you had time but hit it straight to an opponent.', fix: 'With nobody near you, take a softer touch or look for a teammate.' },
  double: { name: 'Going for the same ball', what: 'You and a teammate both went for the ball, and nobody stayed back.', fix: 'If your teammate is closer, turn away and cover the middle.' },
  stopped: { name: 'Standing still', what: 'You nearly stopped for 2.5 seconds or more with the ball close by, and you were not in net.', fix: 'Keep rolling in a wide turn while you wait, so you can still react.', live: 'slow' },
  overfill: { name: 'Overfill', what: 'With 50 boost or more, you took a big pad on your side while a teammate was nearly empty. Stealing theirs, or keeping one from an opponent close by, does not count.', fix: 'Leave that one for your teammate and take small pads.' },
  demoed: { name: 'Demoed by a car you could see', what: 'You were blown up by someone coming from in front of you.', fix: 'Jump or turn when a car drives straight at you.', live: 'demos' },
};
const KEYS = Object.keys(HABITS), FOCUS = 'coach-focus';
export const focus = { get: () => { try { const k = localStorage.getItem(FOCUS); return HABITS[k] ? k : null; } catch { return null; } }, set: k => { try { k ? localStorage.setItem(FOCUS, k) : localStorage.removeItem(FOCUS); } catch { /* storage can be blocked */ } } };
const one = v => v < 10 ? v.toFixed(1) : String(Math.round(v)), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const usable = g => g.h && g.oh && g.duration > 60, cnt = (g, k) => g.h[k]?.length ?? null;

/** What opponents do per five minutes, by team size, because a duel and a 3v3 are different games. */
function normal(games) {
  const rate = (gs, k) => { gs = gs.filter(g => g.oh[k] != null); const t = gs.reduce((a, g) => a + g.duration, 0); return t ? gs.reduce((a, g) => a + g.oh[k], 0) * 300 / t : null; };
  const all = {}, by = {}; for (const k of KEYS) { all[k] = rate(games, k); for (const n of [1, 2, 3, 4]) { const gs = games.filter(g => g.size === n); (by[n] ||= {})[k] = gs.length >= 5 ? rate(gs, k) : null; } }
  return (g, k) => (by[g.size]?.[k] ?? all[k] ?? 0) * g.duration / 300;
}
/** Habits in these games. What you repeat comes first, and of those, the ones most often followed by a goal against you. A game counts against you when it is at least one above what your opponents usually do. */
function measure(gs, expect) {
  return KEYS.map(k => {
    const list = gs.filter(g => cnt(g, k) != null), n = list.reduce((a, g) => a + cnt(g, k), 0), e = list.reduce((a, g) => a + expect(g, k), 0), t = list.reduce((a, g) => a + g.duration, 0) / 300;
    const hurt = list.reduce((a, g) => a + (g.hc?.[k]?.length || 0), 0), over = list.filter(g => cnt(g, k) >= expect(g, k) + 1), z = e ? (n - e) / Math.sqrt(e * 1.5) : 0;
    return { k, n, hurt, games: list.length, over: over.length, rate: t ? n / t : 0, them: t ? e / t : 0, z, repeat: over.length >= Math.min(2, list.length) && over.length > 0 && n > e * 1.15 };
  }).sort((a, b) => b.repeat - a.repeat || b.hurt - a.hurt || b.z - a.z);
}
/** The short version for My stats. Same games and same answer as the What to work on page. */
export function workOn(lib) {
  const all = lib.games.filter(usable), f = focus.get(), top = measure(all.slice(0, 20), normal(all)).filter(h => h.repeat).slice(0, 3);
  return `<div class="card"><h3 class="bad">What to work on</h3>${!all.length || !top.length ? '<p class="muted">Nothing needs changing right now.</p>' : `<p class="muted">Mistakes you repeated in your last ${Math.min(20, all.length)} games.</p>${top.map(h => `<div class="finding"><span><b>${HABITS[h.k].name}</b>${f === h.k ? ' <span class="tag gold">Your focus</span>' : ''} <span class="muted">${h.over} of ${h.games} games worse than normal</span><br>${HABITS[h.k].fix}</span></div>`).join('')}`}<p style="margin-bottom:0"><a class="btn" href="#/coach//habits">See the moments and pick a focus</a></p></div>`;
}
/** For the Live screen: your focus first, then the same list as What to work on. */
export function reminders(lib) {
  const gs = lib.games.filter(usable); if (!gs.length) return [];
  const last = gs.slice(0, 20), f = focus.get(), top = measure(last, normal(gs)).filter(h => h.repeat).map(h => h.k);
  return [...new Set([f, ...top].filter(Boolean))].slice(0, 3).map(k => ({ k, focus: k === f, ...HABITS[k] }));
}

const RADAR = [['shots', 'Shooting'], ['passes', 'Passing'], ['avg_speed', 'Speed'], ['small_pads', 'Small pads'], ['pct_zero_boost', 'Keeping boost'], ['pct_behind_ball', 'Staying behind the ball'], ['beaten', 'First to the ball'], ['saves', 'Saves']];
function radar(now, rest, all) {
  // 50 means the same as the players you face; higher is always better.
  const rows = RADAR.map(([k, label]) => {
    const pool = all.filter(g => has(g.opp, k)).map(g => per5(g.opp, k)), better = STATS[k][2] < 0 ? -1 : 1;
    const rank = gs => { const v = gs.filter(g => has(g.me, k)).map(g => { const x = per5(g.me, k); return 100 * pool.reduce((a, p) => a + ((x - p) * better > 0 ? 1 : x === p ? .5 : 0), 0) / pool.length; }); return v.length && pool.length ? mean(v) : null; };
    return { k, label, a: rank(now), b: rank(rest) };
  }).filter(r => r.a != null && r.b != null);
  if (rows.length < 3) return '<p class="muted">Not enough games for this yet.</p>';
  const R = 105, at = (i, v) => { const t = 2 * Math.PI * i / rows.length - Math.PI / 2; return [Math.cos(t) * R * v / 100, Math.sin(t) * R * v / 100]; }, ring = v => `<polygon points="${rows.map((_, i) => at(i, v).map(x => x.toFixed(1)).join()).join(' ')}"`;
  const poly = (key, c) => `<polygon points="${rows.map((r, i) => at(i, r[key]).map(x => x.toFixed(1)).join()).join(' ')}" fill="${c}" fill-opacity="${key === 'a' ? .16 : 0}" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`;
  return `<div class="radar"><div><div class="legend"><span><i style="background:var(--blue)"></i>These games</span><span><i style="background:var(--orange)"></i>Your other games</span><span>Dashed: the players you face</span></div>
    <svg viewBox="-200 -135 400 270" role="img" aria-label="These games compared with your other games">${[25, 75, 100].map(v => `${ring(v)} fill="none" stroke="var(--grid)"/>`).join('')}${ring(50)} fill="none" stroke="var(--ink2)" stroke-dasharray="4 4"/>${rows.map((r, i) => { const [x, y] = at(i, 113); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${Math.abs(x) < 8 ? 'middle' : x > 0 ? 'start' : 'end'}">${r.label}</text>`; }).join('')}${poly('b', 'var(--orange)')}${poly('a', 'var(--blue)')}${rows.map((r, i) => { const [x, y] = at(i, r.a); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="var(--blue)" stroke="var(--surface)" stroke-width="2"/>`; }).join('')}</svg></div>
    <div>${rows.map(r => { const d = r.a - r.b; return `<button class="rrow" data-r="${r.k}"><span>${r.label}</span><b>${fmt(r.k, average(now, 'me', r.k), 1)}</b><small>usually ${fmt(r.k, average(rest, 'me', r.k), 1)}</small><em class="chip ${d >= 8 ? 'w' : d <= -8 ? 'l' : ''}">${d >= 8 ? 'Better' : d <= -8 ? 'Worse' : 'About usual'}</em></button>`; }).join('')}</div></div><div id="rdrill"></div>`;
}

function routeMap(gs) {
  const legs = new Map(), stops = new Map(), pt = (s, m) => { const [x, y, b] = s.split(',').map(Number); return [x * m, y * m, b]; };
  for (const g of gs) { const m = g.team ? -1 : 1; for (const [leg, n] of Object.entries(g.routes || {})) { const [a, b] = leg.split('>').map(s => pt(s, m)), key = `${a}>${b}`; const o = legs.get(key) || { a, b, n: 0 }; o.n += n; legs.set(key, o); for (const p of [a, b]) stops.set(String(p), p); } }
  const list = [...legs.values()].sort((a, b) => b.n - a.n), top = list[0]?.n || 1, shown = list.filter(l => l.n > 1 || gs.length < 3).slice(0, 45).reverse(), f = field(false);
  if (!list.length) return '<p class="muted">No boost routes recorded.</p>';
  const name = p => `${p[2] ? 'big' : 'small'} pad ${p[1] < -1500 ? 'near your goal' : p[1] > 1500 ? 'near their goal' : 'in midfield'}`;
  return `<svg viewBox="${viewBox(f)}" role="img" aria-label="Your boost routes">${outline(f)}${shown.map(({ a, b, n }) => { const mx = (a[1] + b[1]) / 2 + (b[0] - a[0]) * .12, my = -(a[0] + b[0]) / 2 + (b[1] - a[1]) * .12, d = `M${a[1]} ${-a[0]}Q${mx.toFixed()} ${my.toFixed()} ${b[1]} ${-b[0]}`; return `<g class="leg" data-tip="From the ${name(a)}\nto the ${name(b)}\n${plural(n, 'time')}"><path d="${d}" fill="none" stroke="transparent" stroke-width="220"/><path d="${d}" fill="none" stroke="var(--blue)" stroke-width="${(20 + 130 * n / top).toFixed()}" stroke-linecap="round" opacity="${(.2 + .7 * n / top).toFixed(2)}"/></g>`; }).join('')}${[...stops.values()].map(([x, y, b]) => `<circle cx="${y}" cy="${-x}" r="${b ? 170 : 85}" fill="var(--surface)" stroke="var(--ink2)" stroke-width="35"/>`).join('')}</svg>`;
}

const state = { scope: '', shots: 'me', trend: '' };
/** The voice coach, a joke you have to ask for. On 6mans the page can't hear your match, so it points at the app. */
function voice() {
  const box = $('#voicebox'); if (!box) return;
  if (!SITE) return voiceCard(box);
  box.innerHTML = `${PITCH}<div class="row"><a class="btn" href="#/live">See the app</a></div></div>`;
}
export function coachPage(app, lib, scope) {
  if (scope === 'voice') scope = '';
  const all = lib.games.filter(usable), ses = sessions(all).reverse();
  if (!all.length) { app.innerHTML = `<h1>What to work on</h1><div class="card empty">${SITE ? 'This needs a replay. <a href="#/live/add"><u>Add one</u></a> of a match you played.' : 'This needs saved replays. Save one in Rocket League and it appears here.'}</div><div id="voicebox"></div>`; voice(); return; }
  const expect = normal(all), id = ses.some(s => String(s[0].epoch) === scope) ? scope : 'last20', chosen = id === 'last20' ? all.slice(0, 20).reverse() : ses.find(s => String(s[0].epoch) === id), behind = gaps(all.filter(g => g.me && g.opp), false);
  const wide = id === 'last20', habits = measure(chosen, expect), rest = all.filter(g => !chosen.includes(g)), mine = Object.fromEntries(measure(rest, expect).map(h => [h.k, h]));
  const bad = habits.filter(h => h.repeat).slice(0, 3), good = [...habits].sort((a, b) => a.z - b.z).filter(h => h.z < -.8 && h.them >= .3)[0], f = focus.get(), wins = chosen.filter(won).length;
  if (!HABITS[state.trend]) state.trend = f || bad[0]?.k || 'empty';
  const card = (h, i) => `<div class="card habit"><div class="dh"><h3>${i + 1}. ${HABITS[h.k].name}</h3>${f === h.k ? '<span class="tag gold">Your focus</span>' : ''}</div><p class="big-n"><b>${h.over} of ${h.games}</b> games worse than normal</p>${h.hurt ? `<p class="hurt"><b>${h.hurt === h.n ? (h.n === 1 ? 'It was' : 'Each was') : `${h.hurt} of ${h.n} ${h.hurt === 1 ? 'was' : 'were'}`}</b> followed by a goal against you within 6 seconds</p>` : ''}<p>${HABITS[h.k].what}</p>
    <div class="cmp"><span><b>${one(h.rate)}</b>These games</span>${rest.length ? `<span><b>${one(mine[h.k].rate)}</b>Your other games</span>` : ''}<span><b>${one(h.them)}</b>Players you face</span></div><p class="do"><b>Do this:</b> ${HABITS[h.k].fix}</p>
    <div class="row"><button data-moments="${h.k}">Show the moments</button><button data-focus="${h.k}">${f === h.k ? 'Stop focusing' : 'Make it my focus'}</button></div></div>`;
  const cell = (g, k) => { const n = cnt(g, k), e = expect(g, k); if (n == null) return '<td class="hc">-</td>'; const lvl = n >= e + 1 ? Math.min(3, 1 + Math.floor((n - e - 1) / Math.max(1, e * .6))) : 0;
    return `<td class="hc"><button class="h${lvl}" data-cell="${k}" data-g="${esc(g.id)}"${n ? '' : ' disabled'} data-tip="${HABITS[k].name}: ${n}\nPlayers you face: about ${one(e)} in a game this long${n ? '\nClick for the moments' : ''}">${n}</button></td>`; };

  app.innerHTML = `<div class="top"><div><h1>What to work on</h1><span class="muted">Mistakes you repeat, compared with the players you face. Numbers are for a five-minute game.</span></div><select id="scope" aria-label="Games">${[`<option value="last20"${wide ? ' selected' : ''}>Last 20 games</option>`, ...ses.map(s => `<option value="${s[0].epoch}"${s === chosen ? ' selected' : ''}>${when(s[0].epoch)} (${plural(s.length, 'game')})</option>`)].join('')}</select></div>
    ${f ? focusCard(f) : ''}
    <h2>${bad.length ? `${wide ? 'In your last 20 games' : 'This session'}, work on ${bad.length === 1 ? 'this' : 'these'}` : 'Nothing needs changing right now'}</h2>
    <p class="muted">${plural(chosen.length, 'game')}, ${wins} won. ${chosen.length < 3 ? 'With so few games, take this lightly. ' : ''}${bad.length ? 'Pick one to focus on: changing one thing at a time works best.' : 'You did nothing clearly more often than the players you face.'}</p>
    ${bad.length ? `<div class="grid three">${bad.map(card).join('')}</div>` : ''}${good ? `<p class="note" style="margin-top:16px"><b>Going well:</b> ${HABITS[good.k].name.toLowerCase()} happened ${one(good.rate)} times a game. The players you face do it ${one(good.them)} times.</p>` : ''}
    <div id="moments"></div>
    ${behind.length ? `<h2>Numbers where they beat you</h2><p class="muted">Across all your games, against the players you face. Click one to see it game by game.</p><div class="grid three" id="behind">${behind.map(({ k }) => `<div class="card">${duel(all, k, TIPS[k])}</div>`).join('')}</div>` : ''}
    <h2>Which games it happened in</h2><p class="muted">Each number is how many times it happened. The stronger the blue, the further above normal. Click a number for the moments.</p>
    <div class="scroll"><table class="heatgrid" data-fixed><thead><tr><th>Playstyle</th>${chosen.map((g, i) => `<th><a href="#/replay/${esc(g.id)}/results" data-tip="${when(g.epoch)}\n${esc(g.playlist)}, ${won(g) ? 'win' : won(g) === false ? 'loss' : 'no result'} ${g.score[g.team]} - ${g.score[1 - g.team]}\nClick to open">${i + 1}<i class="${won(g) ? 'win' : 'loss'}">${won(g) ? 'W' : won(g) === false ? 'L' : '-'}</i></a></th>`).join('')}</tr></thead><tbody>${habits.map(h => `<tr><td><button class="plain" data-trend="${h.k}" data-tip="${HABITS[h.k].what}\nClick to see it over your sessions">${HABITS[h.k].name}</button></td>${chosen.map(g => cell(g, h.k)).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="card" id="trendcard" style="margin-top:16px"></div>
    <div class="grid two" style="margin-top:32px"><div class="card wide2"><div class="dh"><h3>Shot map</h3><div class="seg" id="shotseg">${[['me', 'Mine'], ['team', 'My team'], ['them', 'Against us']].map(([k, t]) => `<button data-s="${k}">${t}</button>`).join('')}</div></div><div id="shotbox"></div></div>
    <div class="card wide2"><h3>Your boost routes</h3><p class="muted">Thicker means you drove it more often. Your goal is on the left.</p>${routeMap(chosen)}</div></div>
    ${plays()}
    <div id="kicks" style="margin-top:32px"></div>
    <div id="voicebox" style="margin-top:32px"></div>
    ${rest.length ? `<h2>These games against your usual</h2><div class="card"><p class="muted" style="margin-top:0">Further out is better. Click a row to see it game by game.</p>${radar(chosen, rest, all)}</div>` : ''}`;

  function plays() {
    const tag = g => `<small>${won(g) ? 'Win' : won(g) === false ? 'Loss' : 'Game'} ${g.score[g.team]} - ${g.score[1 - g.team]}</small>`, row = (g, t, main, note) => `<a class="play" href="#/replay/${esc(g.id)}/${t}"><b>${clock(t)}</b><span>${main}${note ? `<small>${note}</small>` : ''}</span>${tag(g)}</a>`;
    const all4 = f => chosen.flatMap(f), cost = all4(g => (g.cost || []).map(([t, d]) => ({ g, t, d }))).sort((a, b) => a.d - b.d).slice(0, 6), best = all4(g => (g.best || []).map(([t, d]) => ({ g, t, d }))).sort((a, b) => b.d - a.d).slice(0, 4);
    const lost = all4(g => (g.shots || []).filter(s => !s[1] && s[8] === 'goal' && s[9] != null).map(s => ({ g, t: s[10], x: s[9] }))).sort((a, b) => a.x - b.x), missed = all4(g => (g.shots || []).filter(s => s[0] && s[8] !== 'goal' && s[9] >= .35).map(s => ({ g, t: s[10], x: s[9], h: s[12], out: s[8] }))).sort((a, b) => b.x - a.x).slice(0, 6);
    const per = (gs, f) => { gs = gs.filter(g => g.under); const t = gs.reduce((a, g) => a + g.duration, 0); return t ? gs.reduce((a, g) => a + f(g), 0) * 300 / t : 0; }, soft = lost.reduce((a, s) => a + 1 - s.x, 0), saved = chosen.reduce((a, g) => a + (g.saved || 0), 0), stat = (v, t) => `<span><b>${v}</b>${t}</span>`;
    return `<h2>Plays worth rewatching</h2><p class="muted">Click any play to watch it from your car. The percentages are estimates learned from past replays. ${why('threat')}</p><div class="grid two">
      <div class="card"><h3>Touches that cost you most</h3><p class="muted">How much threat your touch gave them. Threat is the chance of a goal in the next 5 seconds, in points out of 100.</p>${cost.map(x => row(x.g, x.t, `Swung it <b class="loss">${-x.d} points</b> their way`)).join('') || '<p class="muted">None of your touches did real damage.</p>'}</div>
      <div class="card"><h3>Your defence</h3><div class="cmp" style="margin:0 0 12px">${stat(one(saved), 'Goals your saves prevented')}${stat(`${one(soft)} of ${lost.length}`, 'Goals against that were stoppable')}${stat(`${Math.round(per(chosen, g => g.under[0]))} s`, `Under pressure per game (usually ${Math.round(per(rest, g => g.under[0]))} s)`)}</div><p class="muted">Goals against you, easiest to stop first.</p>${lost.slice(0, 6).map(x => row(x.g, x.t, `Shots like this go in <b>${Math.round(100 * x.x)}%</b> of the time`)).join('') || '<p class="muted">No goals against you.</p>'}</div>
      <div class="card"><h3>Good chances you missed</h3><p class="muted">Best chances first.</p>${missed.map(x => row(x.g, x.t, `A <b>${Math.round(100 * x.x)}%</b> chance, ${x.out}`, x.h > x.x + .04 ? `Shots like it at 95 km/h go in ${Math.round(100 * x.h)}% of the time` : '')).join('') || '<p class="muted">You didn\'t waste any big chances.</p>'}</div>
      <div class="card"><h3>Your best touches</h3><p class="muted">Do more of these.</p>${best.map(x => row(x.g, x.t, `Swung it <b class="win">${x.d} points</b> your way`)).join('') || '<p class="muted">Nothing stood out in these games.</p>'}</div></div>`;
  }
  function focusCard(k) {
    const gs = all.filter(g => cnt(g, k) != null), now = measure(gs.slice(0, 10), expect).find(h => h.k === k), was = measure(gs.slice(10, 40), expect).find(h => h.k === k), r = was.rate ? now.rate / was.rate : 1;
    const [c, t] = gs.length < 15 ? ['', 'Too early to tell'] : now.rate <= now.them * .9 ? ['w', 'Better than the players you face'] : r <= .8 ? ['w', 'Getting better'] : r >= 1.25 ? ['l', 'Getting worse'] : ['', 'About the same'];
    return `<div class="card focus"><div><small>Your focus</small><h2>${HABITS[k].name}</h2><p>${HABITS[k].fix}</p></div><div class="cmp"><span><b>${one(now.rate)}</b>Last 10 games</span>${was.games ? `<span><b>${one(was.rate)}</b>The ${was.games} before</span>` : ''}<span><b>${one(now.them)}</b>Players you face</span></div><div><span class="chip ${c}">${t}</span><button data-focus="${k}">Stop focusing</button></div></div>`;
  }
  const moments = (k, gs) => { const list = gs.filter(g => cnt(g, k)); $('#moments').innerHTML = `<div class="card" style="margin-top:16px"><div class="dh"><h3>${HABITS[k].name}: the moments</h3><button data-close>Close</button></div><p class="muted">Click a time to watch it in 3D from your car. Red: a goal against you came within 6 seconds.</p>${list.map(g => `<div class="mrow"><span><b class="${won(g) ? 'win' : 'loss'}">${won(g) ? 'Win' : won(g) === false ? 'Loss' : 'Game'} ${g.score[g.team]} - ${g.score[1 - g.team]}</b> <small>${when(g.epoch)}</small></span><span>${g.h[k].map(t => `<a class="btn${g.hc?.[k]?.includes(t) ? ' hurt' : ''}" href="#/replay/${esc(g.id)}/${t}">${clock(t)}</a>`).join('')}</span></div>`).join('') || '<p class="muted">It didn\'t happen in these games.</p>'}</div>`; $('#moments').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const trend = () => {
    const k = state.trend, list = ses.slice(0, 12).reverse().map(s => ({ s, h: measure(s, expect).find(h => h.k === k) })), top = Math.max(...list.flatMap(x => [x.h.rate, x.h.them]), .1), them = mean(list.map(x => x.h.them));
    $('#trendcard').innerHTML = `<div class="dh"><h3>Over your last ${list.length} sessions</h3><select id="tsel" aria-label="Playstyle change">${KEYS.map(x => `<option value="${x}"${x === k ? ' selected' : ''}>${HABITS[x].name}</option>`).join('')}</select></div><p class="muted">${HABITS[k].what} Times per five-minute game. Dashed line: players you face. Click a bar to open that session.</p>
      <div class="cols" style="--n:${list.length}">${list.map(({ s, h }) => `<button class="${s === chosen ? 'on' : ''}" data-ses="${s[0].epoch}" data-tip="${when(s[0].epoch)}\n${plural(s.length, 'game')}\n${one(h.rate)} per game, players you face ${one(h.them)}"><b>${one(h.rate)}</b><i><u style="height:${100 * h.rate / top}%"></u></i><small>${new Date(s[0].epoch * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' })}</small><small>${plural(s.length, 'game')}</small></button>`).join('')}<em style="top:${24 + 140 * (1 - them / top)}px"></em></div>`;
    $('#tsel').onchange = e => { state.trend = e.target.value; trend(); };
  };
  const shots = () => {
    const who = state.shots, list = chosen.flatMap(g => (g.shots || []).filter(s => who === 'me' ? s[0] : who === 'team' ? s[1] : !s[1]).map(([mine, us, x, y, z, tx, ty, tz, out, xg, rt, speed]) => { const m = g.team ? -1 : 1; return { x: x * m, y: y * m, tx: tx * m, ty: ty * m, out, xg, rt, speed, side: us ? 0 : 1, who: mine ? 'You' : us ? 'Teammate' : 'Opponent', at: at(rt, new Date(g.epoch * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })), go: `href="#/replay/${esc(g.id)}/${rt}"` }; }));
    const goals = list.filter(s => s.out === 'goal').length, worth = list.reduce((a, s) => a + (s.xg || 0), 0), d = goals - worth, name = { me: 'You', team: 'Your team', them: 'They' }[who];
    document.querySelectorAll('#shotseg button').forEach(b => b.classList.toggle('on', b.dataset.s === who));
    $('#shotbox').innerHTML = list.length ? `<p class="muted">${name} scored <b>${goals}</b> from ${plural(list.length, 'shot')}. Shots like these usually give about <b>${one(worth)}</b>, so ${Math.abs(d) < Math.max(1, Math.sqrt(worth) * .6) ? 'that is about right.' : d > 0 ? 'that is better than expected.' : who === 'them' ? 'you got off lightly.' : 'there were goals left on the table.'}</p>${shotLab(list, field(false), { ends: goalLines(field(false)) })}<p class="muted">Your team attacks to the right. ${why('shots', 'How is the chance worked out?')}</p>` : '<p class="muted">No shots in these games.</p>';
  };
  voice(); trend(); shots(); kickoffs($('#kicks'), chosen, all);
  $('#scope').onchange = e => { location.hash = `#/coach/${e.target.value}/habits`; };
  app.onclick = e => {
    const at = s => e.target.closest(s), m = at('[data-moments]'), c = at('[data-cell]'), fo = at('[data-focus]'), t = at('[data-trend]'), s = at('[data-ses]'), seg = at('[data-s]'), r = at('[data-r]'), b = at('#behind [data-k]');
    if (b && !at('a')) toggle(b, perGame(all, b.dataset.k));
    if (m) moments(m.dataset.moments, chosen);
    if (c) moments(c.dataset.cell, chosen.filter(g => g.id === c.dataset.g));
    if (at('[data-close]')) $('#moments').innerHTML = '';
    if (fo) { focus.set(focus.get() === fo.dataset.focus ? null : fo.dataset.focus); if (focus.get()) state.trend = focus.get(); const y = scrollY; coachPage(app, lib, id); scrollTo(0, y); }
    if (t) { state.trend = t.dataset.trend; trend(); $('#trendcard').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    if (s) location.hash = `#/coach/${s.dataset.ses}/habits`;
    if (seg) { state.shots = seg.dataset.s; shots(); }
    if (r) { const box = $('#rdrill'), same = r.classList.contains('on'); app.querySelectorAll('.rrow.on').forEach(x => x.classList.remove('on')); box.innerHTML = same ? '' : `<div class="drill"><h3>${STATS[r.dataset.r][0]}</h3><p class="muted">${TIPS[r.dataset.r] || ''}</p>${perGame(all, r.dataset.r)}</div>`; if (!same) r.classList.add('on'); }
  };
}
