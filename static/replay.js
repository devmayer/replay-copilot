import { chaosPads } from './chaos.js';
import { reel } from './reel.js';
import { swingTag } from './swings.js';
import { $, esc, place, SITE, clock, STATS, HELP, fmt, get, send, saveCsv, lineChart } from './util.js';
import { download, readJson, loadingBar, painted } from './loading.js';
import { HABITS } from './coach.js';
import { shotLab, goalLines, at } from './shots.js';
import { why } from './how.js';

export const GROUPS = {
  official: ['o_epic_saves', 'o_clears', 'o_centers', 'o_aerial_hits', 'o_first_touches', 'o_crossbar_hits', 'o_bicycle_hits', 'o_juggle_hits', 'o_flip_resets', 'o_pool_shots', 'o_high_fives', 'o_low_fives'],
  core: ['score', 'shots', 'goals', 'shooting_pct', 'assists', 'saves', 'on_ball', 'demos', 'deaths'],
  mechanics: ['touches', 'first_touches', 'aerial_touches', 'high_aerials', 'hard_hits', 'clears', 'centers', 'passes', 'whiffs', 'beaten', 'fifties', 'fifty_wins', 'fifty_losses'],
  advanced: ['psychos', 'flip_resets', 'air_dribbles', 'double_taps', 'ceiling_shots', 'flicks', 'carries', 'speed_flips', 'half_flips', 'wavedashes', 'bumps', 'bumped', 'kickoff_touches', 'kickoff_misses'],
  boost: ['bpm', 'avg_boost', 'pct_zero_boost', 'pct_full_boost', 'boost_collected', 'boost_stolen', 'big_pads', 'small_pads', 'big_stolen', 'small_stolen', 'boost_supersonic', 'overfill', 'overfill_stolen'],
  positioning: ['held', 'pct_def_third', 'pct_neu_third', 'pct_off_third', 'pct_behind_ball', 'pct_ahead_ball', 'pct_facing_ball', 'pct_closest', 'pct_farthest', 'pct_first_man', 'pct_most_back', 'longest_first_man', 'dist_ball', 'dist_ball_poss', 'dist_ball_noposs', 'dist_mates'],
  movement: ['avg_speed', 'distance', 'pct_slow', 'pct_boost_speed', 'pct_supersonic', 'boost_supersonic', 'pct_ground', 'pct_low_air', 'pct_high_air'],
  demos: ['demos', 'demos_def', 'demos_off', 'deaths', 'deaths_def', 'deaths_off'],
};
const color = t => t ? 'var(--orange)' : 'var(--blue)';

export async function loadFrames(id, part) {
  const buf = await download(`/api/replay/${id}/frames`, part);
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  if (!head.pack) return { ...head, data: new Int16Array(buf, 4 + n) };
  // Packed by worker.py on 6mans: one column at a time, as changes, low bytes first.
  const S = head.stride, all = head.n * S, lo = new Uint8Array(buf, 4 + n, all), hi = new Uint8Array(buf, 4 + n + all, all), data = new Int16Array(all);
  for (let c = 0, k = 0; c < S; c++) for (let i = 0, v = 0; i < head.n; i++, k++) { v = (v + lo[k] + (hi[k] << 8)) << 16 >> 16; data[i * S + c] = v; }
  return { ...head, data };
}

export function table(ps, keys, me) {
  const max = Object.fromEntries(keys.map(k => [k, Math.max(...ps.map(p => p.s[k]), 0)]));
  return `<div class="scroll"><table><thead><tr><th>Player</th>${keys.map(k => `<th${HELP[k] ? ` class="tipped" data-tip="${esc(HELP[k])}"` : ''}>${STATS[k][0]}</th>`).join('')}</tr></thead><tbody>${ps.map(p => `<tr${p.id === me ? ' class="mine"' : ''}><td><i class="dot t${p.team}"></i><span class="${p.id === me ? 'isme' : ''}">${esc(p.name)}</span></td>${keys.map(k => `<td>${fmt(k, p.s[k])}<div class="meter"><i class="t${p.team}" style="width:${max[k] ? 100 * p.s[k] / max[k] : 0}%"></i></div></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function stacks(title, ps, parts) {
  return `<div class="card"><h3>${title}</h3><div class="legend">${parts.map(([, l], i) => `<span><i class="o${i + 1}"></i>${l}</span>`).join('')}</div>${ps.map(p => `<div class="sline"><span><i class="dot t${p.team}"></i>${esc(p.name)}</span><div class="stack">${parts.map(([k, l], i) => p.s[k] > 0 ? `<i class="o${i + 1}" style="flex:${p.s[k]}" data-tip="${esc(p.name)}\n${l}: ${p.s[k].toFixed(1)}%"></i>` : '').join('')}</div></div>`).join('')}</div>`;
}
function split(title, parts) {
  const tot = parts.reduce((a, p) => a + p[1], 0) || 1;
  return `<div class="card"><h3>${title}</h3><div class="legend">${parts.map(([l, v, c]) => `<span><i class="${c}" ${c ? '' : 'style="background:var(--blue)"'}></i>${l} ${Math.round(100 * v / tot)}%</span>`).join('')}</div><div class="stack">${parts.filter(p => p[1]).map(([l, v, c]) => `<i class="${c}" style="flex:${v};${c ? '' : 'background:var(--blue)'}" data-tip="${l}: ${clock(v)} (${Math.round(100 * v / tot)}%)"></i>`).join('')}</div></div>`;
}

const GLYPH = {
  goal: (x, y, c) => `<path d="M${x - 5} ${y - 6}L${x + 7} ${y}L${x - 5} ${y + 6}Z" fill="${c}" stroke="var(--surface)" stroke-width="2"/>`,
  shot: (x, y) => `<path d="M${x - 3} ${y - 5}L${x + 3} ${y}L${x - 3} ${y + 5}" fill="none" stroke="var(--ink)" stroke-width="2"/>`,
  save: (x, y) => `<circle cx="${x}" cy="${y}" r="4.5" fill="var(--ink)" stroke="var(--surface)" stroke-width="2"/>`,
  assist: (x, y) => `<circle cx="${x}" cy="${y}" r="4" fill="var(--surface)" stroke="var(--ink)" stroke-width="2"/>`,
  demo: (x, y) => `<path d="M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}" stroke="var(--ink)" stroke-width="2"/>`,
  death: (x, y) => `<rect x="${x - 2}" y="${y - 7}" width="4" height="14" rx="1" fill="var(--bad)"/>`,
};
const NAMES = { goal: 'Goal', shot: 'Shot', save: 'Save', assist: 'Assist', demo: 'Demo', death: 'Demoed' };
function timeline(r, ps) {
  const W = 1000, L = 130, R = 16, RH = 38, T = 26, H = T + RH * ps.length + 26, dur = Math.max(r.duration, 1);
  const x = t => L + (W - L - R) * t / dur, name = id => ps.find(p => p.id === id)?.name || 'Unknown';
  let g = '', lastX = -99;
  ps.forEach((p, i) => { const y = T + RH * (i + .5); g += `<text x="${L - 12}" y="${y + 4}" text-anchor="end">${esc(p.name.slice(0, 18))}</text><line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${color(p.team)}" stroke-width="6" opacity=".3"/>`; });
  for (let t = 0; t <= dur; t += 60) g += `<text x="${x(t)}" y="${H - 6}" text-anchor="middle">${clock(t)}</text>`;
  for (const e of r.events.filter(e => e.k === 'goal')) {
    const gx = x(e.t); g += `<line x1="${gx}" x2="${gx}" y1="${T - 4}" y2="${H - 24}" stroke="${color(e.team)}" stroke-dasharray="3 3"/>`;
    if (gx - lastX > 34) { g += `<text x="${gx}" y="14" text-anchor="middle">${e.score[0]} - ${e.score[1]}</text>`; lastX = gx; }
  }
  const mark = (e, k, id, extra = '') => {
    const i = ps.findIndex(p => p.id === id); if (i < 0) return '';
    const gx = x(e.t), y = T + RH * (i + .5) + (k === 'goal' || k === 'assist' ? 11 : 0);
    return `<g class="mark" data-seek="${e.rt}" data-tip="${clock(e.t)} ${NAMES[k]}: ${esc(name(id))}${esc(extra)}"><circle cx="${gx}" cy="${y}" r="10" fill="transparent"/>${GLYPH[k](gx, y, color(e.team))}</g>`;
  };
  for (const e of r.events) {
    if (e.k === 'demo') g += mark(e, 'demo', e.p, `\nDemoed ${name(e.v)}`) + mark(e, 'death', e.v, `\nBy ${name(e.p)}`);
    else g += mark(e, e.k, e.p, e.k === 'goal' ? `\n${Math.round(e.speed * .036)} km/h` : '');
  }
  const key = Object.keys(GLYPH).map(k => `<span><svg style="display:inline-block;width:16px;height:16px;vertical-align:-3px" viewBox="0 0 16 16">${GLYPH[k](8, 8, 'var(--ink)')}</svg> ${NAMES[k]}</span>`).join('');
  return `<div class="card"><div class="legend">${key}<span>Click an event to watch it</span></div><div style="overflow-x:auto"><svg style="min-width:640px" viewBox="0 0 ${W} ${H}" role="img" aria-label="Game timeline">${g}</svg></div></div>`;
}

// Field drawings put the blue goal on the left.
export const field = (hoops, big) => hoops ? { x: 2967, y: 3581, c: 0, gw: 700, gd: 0 } : big ? { x: 4736, y: 5888, c: 1152, gw: 893, gd: 880, big } : { x: 4096, y: 5120, c: 1152, gw: 893, gd: 880 };
/** The field a game was played on: the 4v4 arenas are bigger. */
export const fieldOf = r => field(r.mode === 'Hoops', /4v4[ _]Arena/i.test(r.map || ''));
export function outline(f) {
  const { x, y, c, gw, gd } = f;
  return `<path d="M${-y + c} ${-x}H${y - c}L${y} ${-x + c}V${-gw}h${gd}v${2 * gw}h${-gd}V${x - c}L${y - c} ${x}H${-y + c}L${-y} ${x - c}V${gw}h${-gd}v${-2 * gw}h${gd}V${-x + c}ZM0 ${-x}V${x}" fill="none" stroke="var(--axis)" stroke-width="40"/><circle r="920" fill="none" stroke="var(--axis)" stroke-width="40"/>`;
}
export const viewBox = f => `${-f.y - f.gd - 60} ${-f.x - 60} ${2 * (f.y + f.gd + 60)} ${2 * (f.x + 60)}`;
function padMap(r, p, pads, f) {
  const got = r.pickups[p.id] || {};
  const max = Math.max(1, ...Object.values(got));
  return `<div class="card"><h3><i class="dot t${p.team}"></i>${esc(p.name)}</h3><svg viewBox="${viewBox(f)}" role="img" aria-label="Boost pickups by ${esc(p.name)}">${outline(f)}${pads.map(([x, y, big]) => {
    const n = got[`${x},${y},${big}`] || 0, base = big ? 170 : 80;
    return `<circle cx="${y}" cy="${-x}" r="${base + (n ? 330 * Math.sqrt(n / max) : 0)}" fill="${n ? color(p.team) : 'var(--axis)'}" fill-opacity="${n ? .75 : .6}" data-tip="${big ? 'Big' : 'Small'} pad: ${n} pickup${n === 1 ? '' : 's'}"/>`;
  }).join('')}</svg></div>`;
}
function heat(canvas, fr, off, f, rgb) {
  const W = 130, H = Math.round(W * (f.x + 60) / (f.y + f.gd + 60)), grid = new Float32Array(W * H), sx = W / (2 * (f.y + f.gd + 60)), rad = 4;
  for (let i = 0; i < fr.n; i++) {
    const o = i * fr.stride + off, x = fr.data[o]; if (!fr.live[i] || x === -32768) continue;
    const cx = (fr.data[o + 1] + f.y + f.gd + 60) * sx, cy = (-x + f.x + 60) * sx;
    for (let a = Math.max(0, Math.ceil(cy - rad)); a <= Math.min(H - 1, cy + rad); a++) for (let b = Math.max(0, Math.ceil(cx - rad)); b <= Math.min(W - 1, cx + rad); b++) grid[a * W + b] += Math.exp(-((a - cy) ** 2 + (b - cx) ** 2) / 5);
  }
  // Cap at the 99th percentile so kickoff spots do not wash out the rest.
  const cap = [...grid].filter(v => v > .01).sort((a, b) => a - b); const top = cap[Math.floor(cap.length * .99)] || 1;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(W, H);
  grid.forEach((v, i) => { img.data.set([...rgb, 255 * Math.sqrt(Math.min(1, v / top))], i * 4); });
  ctx.putImageData(img, 0, 0);
}
const heatCard = (id, title, f) => `<div class="card"><h3>${title}</h3><div style="position:relative"><canvas class="heat" id="${id}" role="img" aria-label="Heatmap"></canvas><svg style="position:absolute;inset:0;height:100%;pointer-events:none" viewBox="${viewBox(f)}">${outline(f)}</svg></div></div>`;

function csv(r) {
  const keys = Object.keys(r.players[0].s);
  saveCsv(`replay-${r.id}.csv`, [['player', 'id', 'team', 'car', ...keys], ...r.players.map(p => [p.name, p.id, p.team ? 'orange' : 'blue', p.car || p.hitbox, ...keys.map(k => p.s[k])])]);
}

/** The result in words and both teams' scoreboards, shared by saved replays and live matches. */
export function result(r, ps, me) {
  const parties = [...new Set(ps.map(p => p.party).filter(Boolean))];
  const mine = ps.find(p => p.id === me), won = mine && r.winner != null ? r.winner === mine.team : null, KEYS = ['score', 'goals', 'assists', 'saves', 'shots'];
  const board = t => `<div class="team t${t}"><div class="thead"><span>${t ? 'Orange' : 'Blue'}${mine?.team === t ? ' (your team)' : ''}</span><b>${r.score[t]}</b></div><table><thead><tr><th></th>${KEYS.map(k => `<th>${STATS[k][0]}</th>`).join('')}</tr></thead><tbody>${ps.filter(p => p.team === t).map(p => `<tr data-look="${esc(p.id)}"${p.id === me ? ' class="mine"' : ''}><td><b>${p.id === me ? 'You' : esc(p.name)}</b>${SITE ? `<span data-rank="${esc(p.id)}" data-size="${ps.length / 2}"></span>` : ''}${p.mvp ? ' <span class="tag gold">MVP</span>' : ''}<span class="sub">${esc(p.car || (p.hitbox ? `${p.hitbox} hitbox` : { epic: 'Epic', steam: 'Steam', playstation: 'PlayStation', xbox: 'Xbox', switch: 'Switch' }[p.platform] || ''))}${p.platform === 'local' ? ' · bot or guest' : ''}${p.party ? ` · party ${parties.indexOf(p.party) + 1}` : ''}</span></td>${KEYS.map(k => `<td>${p.s[k]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const headline = won == null ? `${r.winner == null ? 'No winner' : `${r.winner ? 'Orange' : 'Blue'} won`} ${r.score.join(' - ')}` : `You ${won ? 'won' : 'lost'} ${r.score[mine.team]} - ${r.score[1 - mine.team]}`;
  return { won, headline, boards: `<div class="boards">${board(0)}${board(1)}</div>` };
}

export async function renderReplay(app, id, me, current, changed, startAt) {
  const bar = loadingBar(app, 'Loading replay'), got = [0, 0], step = i => v => { got[i] = v; if (current()) bar(.1 * got[0] + .5 * got[1]); };
  const [{ createViewer, loadModels }, r, fr] = await Promise.all([import('./viewer.js'), readJson(`/api/replay/${encodeURIComponent(id)}`, step(0)), loadFrames(encodeURIComponent(id), step(1))]);
  if (!current()) return null;
  if (fieldOf(r).big) chaosPads(r, fr);
  await loadModels(r.players, fieldOf(r), v => { if (current()) bar(.6 + .35 * v, 'Loading the stadium and cars'); }); if (!current()) return null;
  bar(.95, 'Building the 3D view'); await painted(); if (!current()) return null;
  const ps = [...r.players].sort((a, b) => a.team - b.team || b.s.score - a.s.score), f = fieldOf(r);
  const NAV = [['match', 'Match'], ['compare', 'Player stats'], ['boost', 'Boost'], ['position', 'Positioning'], ['speed', 'Speed'], ['settings', 'Camera settings']];
  const sec = (k, t, html) => `<section id="s-${k}"><h2>${t}</h2>${html}</section>`;
  const { won, headline, boards } = result(r, ps, me);
  const own = ps.find(p => p.id === me)?.h, mineH = own && Object.keys(HABITS).filter(k => own[k]?.length).map(k => `<div class="mrow"><span><b>${HABITS[k].name}</b> <small>${own[k].length}</small></span><span>${own[k].map(t => `<button data-exact="${t - 4}" data-mine="1" class="btn">${clock(t)}</button>`).join('')}</span></div>`).join('') + [['Touches that cost you', t => t <= -8, 1], ['Your best touches', t => t >= 8, -1]].map(([name, test, way]) => { const list = (r.hits || []).filter(h => h[0] === me && h[2] != null && test(h[2])).sort((a, b) => way * (a[2] - b[2])).slice(0, 5); return list.length ? `<div class="mrow"><span><b>${name}</b> <small>change in threat</small></span><span>${list.map(h => `<button data-exact="${h[1] - 4}" data-mine="1" class="btn">${clock(h[1])} <small>${h[2] > 0 ? '+' : ''}${h[2]}</small></button>`).join('')}</span></div>` : ''; }).join('');
  const shots = (r.shots || []).map(s => ({ x: s.from[0], y: s.from[1], tx: s.to[0], ty: s.to[1], out: s.out, xg: s.xg, rt: s.rt, speed: s.speed, side: s.team, who: s.p === me ? 'You' : ps.find(p => p.id === s.p)?.name || '', at: at(s.rt), go: `data-exact="${s.rt - 3}"` }));
  const my = ps.find(p => p.id === me)?.s, tile = (v, label, tip) => `<div${tip ? ` data-tip="${tip}"` : ''}><b>${v}</b><span>${label}</span></div>`;
  const quick = my?.boost_supersonic == null ? '' : `<h2>Your speed and boost</h2><div class="topspeed four">${tile(`${Math.round((my.pct_supersonic || 0) * r.duration / 100)} s`, `supersonic (${Math.round(my.pct_supersonic || 0)}%)`, 'Time at top speed.')}${tile(Math.round(my.boost_supersonic), 'boost used while supersonic', "Boosting while supersonic can't make you any faster, so let go and save it.")}${tile(Math.round(my.small_pads || 0), 'small pads')}${tile(Math.round(my.big_pads || 0), 'big boosts')}</div>`;
  const goals = r.events.filter(e => e.k === 'goal'), mine = ps.some(p => p.id === me);
  const cams = [['steering', 'Steering sensitivity'], ['fov', 'FOV'], ['height', 'Height'], ['angle', 'Angle'], ['distance', 'Distance'], ['stiffness', 'Stiffness'], ['swivel_speed', 'Swivel speed'], ['transition_speed', 'Transition speed']];

  app.innerHTML = `<div class="stage"><div id="view"></div>
  <aside class="drawer" id="drawer" aria-label="Match details" hidden><div class="dhead"><div class="seg" id="rtabs">${NAV.map(([k, t]) => `<button data-go="${k}">${t}</button>`).join('')}</div><button id="dclose" aria-label="Close the stats">Close</button></div><div class="dbody">
  <div class="top"><div><h1 class="${won == null ? '' : won ? 'win' : 'loss'}" id="headline">${headline}${r.overtime ? ' in overtime' : ''}${r.forfeit ? ' by forfeit' : ''}</h1>${swingTag(r, ps.find(p => p.id === me)?.team)}${ps.filter(p => p.s.psychos).map(p => `<span class="tag gold" data-tip="Off their own backboard and the length of the field">Psycho by ${p.id === me ? 'you' : esc(p.name)}</span>`).join('')} <span class="muted">${esc(r.playlist)} · ${esc(place(r.map))} · ${new Date(r.epoch * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · ${clock(r.duration)} played</span><div class="title">${SITE ? `${r.site ? SITE.example ? esc(r.title) : `<a class="btn" href="/match/${r.site}">Open 6mans match #${r.site}</a>` : '<span class="muted" id="whosees"></span>'}<span id="rtitle" hidden></span>` : `${r.title ? 'Saved as: ' : ''}<span id="rtitle">${esc(r.title)}</span>`}</div></div>
    <details class="more"><summary class="btn">More</summary><div>${SITE ? `${r.site ? '<button id="share">Copy link to this moment</button>' : ''}<button id="csv">Export CSV</button>${r.site || SITE.example ? '' : '<span id="mine" hidden><label>Who can see this game<select id="how"><option value="me">Only you</option><option value="unlisted">Unlisted: people with the link</option><option value="public">Public: in Everyone\'s games</option></select></label><button id="link">Copy link</button><button id="gone">Remove this game</button></span>'}` : `<button id="rename">Rename</button><a class="btn" href="/api/replay/${esc(r.id)}/file" download="${esc(r.id)}.replay">Download replay</a><button id="csv">Export CSV</button><button id="bc">Upload to ballchasing</button><button id="remove">Remove from library</button>`}</div></details></div><p class="muted" id="shared" role="status"></p>
  <div id="bcbox"></div>
  <div class="panel" data-panel="match">${boards}<p class="muted">Click a player to follow them in the 3D replay.</p>${quick}${SITE || id.startsWith('live-') ? '' : '<div id="ranks"></div><div id="pnotes"></div>'}
  <h2>Who did what, and when</h2>${timeline(r, ps)}
  <div class="card" style="margin-top:16px"><div class="dh"><h3>Through the match</h3><div class="seg" id="stripseg"><button data-strip="boost">Boost</button><button data-strip="speed">Speed</button><button data-strip="side">Past the ball</button></div></div><p class="muted" id="striptext"></p><div class="strips" id="strips"></div></div>
  ${mineH ? `<h2>What to change from this match</h2><div class="card">${mineH}</div>` : ''}
  ${shots.length ? `<h2>Shots</h2><div class="card">${shotLab(shots, f, { ends: goalLines(f) })}<p class="muted">${why('shots', 'How is the chance worked out?')}</p></div>` : ''}
  ${goals.length ? `<h2>Goals</h2><p class="muted" id="ingame" role="status">Watch shows the goal here in 3D.${SITE ? '' : ' In game opens it in Rocket League itself, 5 seconds before the ball goes in.'}</p><div class="row card" id="remote" hidden><b>In Rocket League</b><button data-do="pause" data-v="1">Pause</button><button data-do="pause" data-v="">Play</button><button data-do="skip" data-v="-5">Back 5 s</button><button data-do="skip" data-v="5">Forward 5 s</button><select data-do="speed" aria-label="Speed"><option value="1">Normal speed</option><option value="0.5">Half speed</option><option value="0.25">Quarter speed</option><option value="2">Double speed</option></select><select data-do="view" aria-label="Camera"><option value="" disabled selected>Camera</option>${ps.map(p => `<option value="${esc(p.id)}">${p.id === me ? 'You' : esc(p.name)}</option>`).join('')}<option value="ball">Ball</option><option value="fly">Free camera</option><option value="director">Director</option></select><button data-do="hud" data-v="">Hide display</button><button data-do="hud" data-v="1">Show display</button></div><div class="scroll"><table><thead><tr><th>Scorer</th><th>Time</th><th>Score</th><th>Speed</th><th class="l">What happened</th><th></th></tr></thead><tbody>${goals.map(e => `<tr><td><i class="dot t${e.team}"></i>${esc(ps.find(p => p.id === e.p)?.name || 'Unknown')}</td><td><button class="plain" data-seek="${e.rt}" aria-label="Watch the goal at ${clock(e.t)}"><u>${clock(e.t)}</u></button></td><td>${e.score.join(' - ')}</td><td>${Math.round(e.speed * .036)} km/h</td><td class="l muted wrap">${e.clock?.[1] ? '<span class="tag gold">Overtime</span> ' : ''}${e.tags.includes('psycho') ? '<span class="tag gold">Psycho</span> ' : ''}${esc(e.tags.filter(t => t !== 'psycho').join(', '))}</td><td><button data-seek="${e.rt}">Watch</button> ${SITE ? '' : `<button data-game="${e.rt}" data-by="${esc(e.p || '')}">In game</button>`}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${sec('ball', 'Who had the ball', `<div class="grid">${ps.some(p => p.s.held != null) ? split('Possession: who touched it last', [['Blue', ps.find(p => !p.team)?.s.held || 0, ''], ['Orange', ps.find(p => p.team)?.s.held || 0, 't1']]) + split('Time on ball', [...ps].sort((a, b) => a.team - b.team || b.s.on_ball - a.s.on_ball).map(p => [p.id === me ? 'You' : p.name, p.s.on_ball || 0, p.team ? 't1' : ''])) : ''}${split('Clear control', [['Blue', r.possession.team_zero || 0, ''], ['Neither', r.possession.neutral || 0, 'neu'], ['Orange', r.possession.team_one || 0, 't1']])}${split('Pressure: which half the ball is in', [['Blue half', r.ball_half.team_zero_side || 0, ''], ['Midfield', r.ball_half.neutral || 0, 'neu'], ['Orange half', r.ball_half.team_one_side || 0, 't1']])}</div>`)}</div>
  <div class="panel" data-panel="compare"><p class="muted">Point at a column title to see what it means.</p>${sec('core', 'Main stats', table(ps, GROUPS.core, me))}${sec('mechanics', 'Mechanics', (ps.some(p => p.s.o_clears != null) ? table(ps, GROUPS.official, me) : '<p class="muted">Epic saves, crossbar hits and similar counters are only in replays recorded since Rocket League\'s September 2026 update.</p>') + '<h2>Detected from movement</h2><p class="muted">Worked out from car and ball movement, so treat these as estimates.</p>' + table(ps, GROUPS.mechanics, me) + '<div style="height:16px"></div>' + table(ps, GROUPS.advanced, me))}${sec('demos', 'Demos', table(ps, GROUPS.demos, me))}</div>
  <div class="panel" data-panel="boost"><p class="muted">Point at a column title to see what it means.</p>${sec('boost', 'Boost', table(ps, GROUPS.boost, me) + `<div class="grid" style="margin-top:16px">${stacks('Time at each boost level', ps, [['pct_b0_25', '0-25'], ['pct_b25_50', '25-50'], ['pct_b50_75', '50-75'], ['pct_b75_100', '75-100']])}</div><h2>Boost over time</h2><p class="muted">Click a chart to watch that moment in 3D.</p><div class="grid">${ps.map((p, i) => `<div class="card"><h3><i class="dot t${p.team}"></i>${esc(p.name)}</h3><div id="bo${i}"></div></div>`).join('')}</div>`)}${sec('pickups', 'Boost pickup maps', `<p class="muted">Blue goal on the left. Bigger circles mean more pickups.</p><div class="grid">${ps.map(p => padMap(r, p, fr.pads, f)).join('')}</div>`)}</div>
  <div class="panel" data-panel="position"><p class="muted">Point at a column title to see what it means.</p>${sec('positioning', 'Positioning', table(ps, GROUPS.positioning, me) + `<div class="grid" style="margin-top:16px">${stacks('Time in each third', ps, [['pct_def_third', 'Defensive'], ['pct_neu_third', 'Neutral'], ['pct_off_third', 'Offensive']])}</div>`)}${sec('heatmaps', 'Heatmaps', `<p class="muted">Brighter means more time spent there. Blue goal on the left.</p><div class="grid">${heatCard('h-ball', 'Ball', f)}${ps.map((p, i) => heatCard(`h${i}`, `<i class="dot t${p.team}"></i>${esc(p.name)}`, f)).join('')}</div>`)}</div>
  <div class="panel" data-panel="speed"><p class="muted">Point at a column title to see what it means.</p>${sec('movement', 'Speed and movement', table(ps, GROUPS.movement, me) + `<div class="grid" style="margin-top:16px">${stacks('Speed', ps, [['pct_slow', 'Slow'], ['pct_boost_speed', 'Boost speed'], ['pct_supersonic', 'Supersonic']])}${stacks('Height', ps, [['pct_ground', 'Ground'], ['pct_low_air', 'Low air'], ['pct_high_air', 'High air']])}</div>`)}</div>
  <div class="panel" data-panel="settings">${sec('settings', 'Camera and settings', `<div class="scroll"><table><thead><tr><th>Player</th>${cams.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${ps.map(p => `<tr><td><i class="dot t${p.team}"></i>${esc(p.name)}</td>${cams.map(([k]) => `<td>${(k === 'steering' ? p.steering : p.camera?.[k]) != null ? +(k === 'steering' ? p.steering : p.camera[k]).toFixed(2) : '-'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)}</div>
  <p class="muted">The camera starts free. Drag to turn it, drag with the right button to slide, use the wheel to zoom, and fly with W A S D (Q and E go down and up). Pick a player in the camera list to see the match from behind their car. Dragging lets go again.</p><p class="muted">Keys: Space plays, arrow keys skip 5 seconds, comma and full stop step one frame, 1-9 follow a player, 0 returns to the broadcast view, F is full screen. The two rows under the timeline glow brighter the closer Blue or Orange is to scoring, which is estimated from past replays. The yellow line is where the ball goes if nobody touches it.</p></div></aside></div>`;
  // The 3D view fills everything under the site's own header, however tall that is.
  const stage = $('.stage'), head = document.querySelector('header'), fit = () => stage.style.setProperty('--head', `${head.offsetHeight}px`), watchHead = new ResizeObserver(fit); watchHead.observe(head); fit(); document.body.classList.add('watching');
  const drawer = on => { $('#drawer').hidden = !on; stage.classList.toggle('open', on); $('#stats')?.setAttribute('aria-expanded', on); };
  // Beside the stats the 3D view stays visible. On a narrow screen the stats cover it, so they make way.
  const reveal = () => { if (innerWidth < 1000) drawer(false); };

  heat($('#h-ball'), fr, 0, f, [0, 168, 136]);
  ps.forEach((p, i) => heat($(`#h${i}`), fr, 3 + 8 * fr.players.indexOf(p.id), f, p.team ? [231, 102, 36] : [51, 140, 237]));
  let charted = false;
  const boostCharts = () => ps.forEach((p, i) => {
    const off = 3 + 8 * fr.players.indexOf(p.id);
    const vals = [], ts = [], real = [], step = Math.max(1, Math.floor(fr.n / 500));
    for (let j = 0; j < fr.n; j += step) if (fr.live[j]) { const o = j * fr.stride + off; ts.push(fr.play[j] / 1000); real.push(fr.t[j] / 1000); vals.push(fr.data[o] === -32768 ? null : (fr.data[o + 7] & 255) / 2.55); }
    if (vals.length > 1) lineChart($(`#bo${i}`), [{ name: 'Boost', color: color(p.team), values: vals }], { height: 140, min: 0, max: 100, pick: j => { if (!viewer) return; viewer.seek(real[j], true); viewer.camera(String(fr.players.indexOf(p.id))); reveal(); }, format: v => String(Math.round(v)), labels: j => clock(ts[j]), xticks: [0, Math.floor(ts.length / 2), ts.length - 1].map(j => [j, clock(ts[j])]) });
  });

  const show = k => { app.querySelectorAll('[data-panel]').forEach(x => { x.hidden = x.dataset.panel !== k; }); app.querySelectorAll('#rtabs button').forEach(b => b.classList.toggle('on', b.dataset.go === k)); $('.dbody').scrollTop = 0; if (k === 'boost' && !charted) { charted = true; boostCharts(); } };
  show('match');

  let viewer = null;
  try { viewer = createViewer($('#view'), r, fr, f, me); } catch (e) { $('#view').innerHTML = /webgl/i.test(e.message)
    ? '<div class="empty"><p><b>3D is turned off in this browser right now.</b></p><p>Restart the browser to bring it back, or check that "Use graphics acceleration" is on in its settings. All the stats for this game still work.</p></div>'
    : `<div class="empty">The 3D view could not start: ${esc(e.message)}</div>`; }
  $('#view').insertAdjacentHTML('beforeend', `<div class="tools"><button id="reel">Highlights</button><button id="camera" aria-pressed="false">Camera</button><button data-flip="plates">Players</button><button data-flip="map">Map</button></div>`);
  stage.insertAdjacentHTML('beforeend', `<button id="stats" aria-expanded="${!$('#drawer').hidden}" aria-controls="drawer" aria-label="Stats"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Stats</span></button>`);
  $('#stats').onclick = () => drawer($('#drawer').hidden); $('#dclose').onclick = () => { drawer(false); $('#stats').focus(); };
  app.querySelectorAll('[data-flip]').forEach(b => { const o = viewer?.option(b.dataset.flip); if (!o) { b.hidden = true; return; } const mark = () => b.setAttribute('aria-pressed', o.checked); o.addEventListener('change', mark); mark(); b.onclick = () => o.click(); });
  if (viewer) { $('#camera').onclick = () => viewer.panel(); $('#view').addEventListener('campanel', e => { $('#camera').setAttribute('aria-pressed', e.detail); if (!e.detail) $('#camera').focus(); }); } else $('#camera').hidden = true;
  if ($('#ranks')) import('./ranks.js').then(m => m.matchRanks($('#ranks'), r, ps, me));
  if ($('#pnotes')) import('./notes.js').then(m => m.matchNotes($('#pnotes'), ps, me));
  const show3d = viewer && reel($('#view'), viewer, r, fr.players, on => { const b = $('#reel'); if (b) b.textContent = on ? 'Stop highlights' : 'Highlights'; });
  if (show3d?.count) { $('#reel').title = `Plays ${show3d.count} goals, big saves and best hits`; $('#reel').onclick = () => show3d.start(); } else $('#reel').hidden = true;
  if ($('#mine')) get(`/api/own/${r.id}`).then(x => x.json()).then(x => {
    const seen = h => { const w = $('#whosees'); if (w) w.textContent = { me: 'Only you can see this game', unlisted: 'Unlisted: opens with the link', public: "Public: in Everyone's games" }[h]; };
    if (!x.mine || !$('#mine')) { if ($('#whosees')) $('#whosees').textContent = 'Shared by another player'; return; }   // only its owner can change it
    seen(x.how);
    const how = $('#how'), say = t => { $('#shared').textContent = t; }; $('#mine').hidden = false; how.value = x.how; $('#link').hidden = x.how === 'me';
    how.onchange = async () => { const was = x.how; try { x.how = (await send(`own/${r.id}/share`, { how: how.value })).how; seen(x.how); $('#link').hidden = x.how === 'me'; say({ me: 'Only you can open this game now.', unlisted: 'Anyone in the beta with the link can open this game now.', public: "This game is in Everyone's games now." }[x.how]); changed(); } catch (e) { how.value = was; say(e.message); } };
    $('#link').onclick = async () => { const link = `${location.origin}/lab#/replay/${r.id}`; try { await navigator.clipboard.writeText(link); say('Link copied.'); } catch { say(link); } };
  }).catch(() => {});
  if ($('#gone')) $('#gone').onclick = async e => {
    const b = e.target; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Yes, remove it'; return; }
    b.disabled = true; try { await send(`own/${r.id}/remove`, {}); await changed(); location.hash = '#/'; } catch (x) { b.disabled = false; $('#shared').textContent = x.message; }
  };
  if ($('#share')) $('#share').onclick = async () => { $('.more', app).open = false; const link = `${location.origin}/lab#/replay/${r.id}/${((viewer?.time || 0) + 4).toFixed(1)}`; try { await navigator.clipboard.writeText(link); $('#shared').textContent = 'Copied. It opens at this second, for anyone with access.'; } catch { $('#shared').textContent = link; } };
  const watchAt = (t, follow) => { if (!viewer) return; if (follow && mine) viewer.camera(String(fr.players.indexOf(me))); viewer.seek(Math.max(0, t), true); reveal(); };
  // One strip per player: darker is more. Each block is an equal slice of the match.
  const strips = kind => {
    const N = 110, text = { boost: 'Stronger blue means more boost in the tank.', speed: 'Stronger blue means faster.', side: 'Stronger blue means more time past the ball, where you cannot defend.' }[kind], idx = []; for (let i = 0; i < fr.n; i++) if (fr.live[i]) idx.push(i);
    $('#striptext').textContent = `${text} Click a block to watch it.`; app.querySelectorAll('[data-strip]').forEach(b => b.classList.toggle('on', b.dataset.strip === kind));
    $('#strips').innerHTML = ps.map(p => {
      const o = 3 + 8 * fr.players.indexOf(p.id), way = p.team ? -1 : 1; let g = '';
      for (let b = 0; b < N; b++) {
        const part = idx.slice(Math.floor(b * idx.length / N), Math.floor((b + 1) * idx.length / N)); let sum = 0, n = 0;
        for (let q = 0; q < part.length; q++) { const a = part[q] * fr.stride, c = a + o; if (fr.data[c] === -32768) continue;
          if (kind === 'boost') { sum += (fr.data[c + 7] & 255) / 2.55; n++; } else if (kind === 'side') { if (fr.data[a] !== -32768) { sum += fr.data[c + 1] * way > fr.data[a + 1] * way + 100 ? 100 : 0; n++; } }
          else { const e = part[q + 1]; if (e !== part[q] + 1) continue; const d = e * fr.stride + o, dt = (fr.t[e] - fr.t[part[q]]) / 1000; if (fr.data[d] === -32768 || dt <= 0) continue; const v = Math.hypot(fr.data[d] - fr.data[c], fr.data[d + 1] - fr.data[c + 1], fr.data[d + 2] - fr.data[c + 2]) / dt; if (v < 3000) { sum += v * .036; n++; } } }
        if (!n) continue; const v = sum / n, top = kind === 'speed' ? 83 : 100;
        g += `<rect class="mark" x="${b * 10}" width="9" height="26" rx="1" fill="var(--blue)" fill-opacity="${(.06 + .94 * Math.min(1, v / top)).toFixed(2)}" data-exact="${fr.t[part[0]] / 1000}" data-who="${esc(p.id)}" data-tip="${esc(p.id === me ? 'You' : p.name)}, ${clock(fr.play[part[0]] / 1000)}\n${kind === 'boost' ? `${Math.round(v)} boost` : kind === 'speed' ? `${Math.round(v)} km/h` : `${Math.round(v)}% past the ball`}"/>`;
      }
      return `<div><span class="${p.id === me ? 'isme' : ''}"><i class="dot t${p.team}"></i>${p.id === me ? 'You' : esc(p.name)}</span><svg viewBox="0 0 ${N * 10} 26" preserveAspectRatio="none" role="img" aria-label="${kind} through the match">${g}</svg></div>`;
    }).join('');
  };
  strips('boost');
  // Graph points link to /results: the score and stats come first, with the 3D view beside them.
  if (startAt === 'results' || !viewer) drawer(true);
  else if (startAt && viewer) requestAnimationFrame(() => watchAt(+startAt - 4, true));
  const bcBox = () => {
    const b = r.ballchasing || {}, link = b.id && `<a class="btn" href="https://ballchasing.com/replay/${encodeURIComponent(b.id)}" target="_blank" rel="noopener noreferrer">Open on ballchasing</a>`;
    $('#bcbox').innerHTML = `<div class="card bc"><div class="dh"><h3>Upload to ballchasing.com</h3><button data-bcx>Close</button></div>${b.id ? `<p>This match is on ballchasing.</p>${link}` : b.ready ? `<p>This sends the replay file, with every player's name in it, to ballchasing.com under your account.</p><div class="row"><label>Who can see it <select id="bcv"><option value="private">Only me</option><option value="unlisted">Anyone with the link</option><option value="public">Everyone</option></select></label><button data-bcgo>Upload this match</button></div>` : `<p>To turn this on, make a free API key at <b>ballchasing.com/upload</b>, then save it in a text file named <b>ballchasing-key.txt</b> inside this app's <b>data</b> folder. Reload this page afterwards.</p><p class="muted">Nothing is ever uploaded unless you press the button for that match.</p>`}<p id="bcsay" role="status"></p></div>`;
  };
  if (!SITE) $('#bc').onclick = () => { $('.more', app).open = false; bcBox(); $('#bcbox').scrollIntoView({ block: 'center' }); };
  const bcSend = async b => { const say = $('#bcsay'), visibility = $('#bcv').value; b.disabled = true; say.className = ''; say.textContent = 'Uploading...';
    try { const x = await send('ballchasing', { id: r.id, visibility }); r.ballchasing = { ready: true, id: x.id }; bcBox(); $('#bcsay').textContent = x.already ? 'It was already there, so nothing changed.' : 'Uploaded.'; } catch (err) { say.className = 'bad'; say.textContent = err.message; b.disabled = false; } };
  $('#csv').onclick = () => csv(r);
  if (!SITE) $('#rename').onclick = e => {
    const h = $('#rtitle', app), old = h.textContent; $('.more', app).open = false; const input = document.createElement('input'); input.type = 'search'; input.value = old; input.setAttribute('aria-label', 'Replay title');
    h.replaceChildren(input); input.focus(); input.select(); e.target.disabled = true;
    const done = async save => { if (!input.isConnected) return; const v = input.value.trim(); h.textContent = save && v ? v : old; e.target.disabled = false; if (save && v && v !== old) { await send('title', { id: r.id, title: v }); changed(); } };
    input.onkeydown = k => { if (k.key === 'Enter') done(true); if (k.key === 'Escape') done(false); }; input.onblur = () => done(true);
  };
  if (!SITE) $('#remove').onclick = async () => { await send('hide', { replays: [r.id] }); await changed(); location.hash = '#/'; };
  const openInGame = async b => {
    const all = app.querySelectorAll('[data-game]'), say = (t, bad) => { const s = $('#ingame'); if (s) { s.textContent = t; s.classList.toggle('bad', !!bad); } };
    all.forEach(x => { x.disabled = true; }); say('Opening the replay in Rocket League. This can take a few seconds...');
    try { await send('ingame', { id: r.id, time: +b.dataset.game, player: mine ? me : b.dataset.by }); say('Playing in Rocket League. Switch to the game to watch.'); $('#remote').hidden = false; }
    catch (err) { say(err.message, true); }
    all.forEach(x => { x.disabled = false; });
  };
  const remote = async (what, value) => { const s = $('#ingame'); try { await send('control', { do: what, value }); s.classList.remove('bad'); } catch (err) { s.textContent = err.message; s.classList.add('bad'); } };
  app.querySelectorAll('select[data-do]').forEach(x => { x.onchange = () => remote(x.dataset.do, x.value); });
  app.onclick = e => {
    const press = e.target.closest('button[data-do]'), exact = e.target.closest('[data-exact]'), strip = e.target.closest('[data-strip]');
    if (press) remote(press.dataset.do, press.dataset.v);
    if (strip) strips(strip.dataset.strip);
    if (exact) { watchAt(+exact.dataset.exact, exact.dataset.mine); if (exact.dataset.who && viewer) viewer.camera(String(fr.players.indexOf(exact.dataset.who))); }
    if (e.target.closest('[data-bcx]')) $('#bcbox').innerHTML = '';
    if (e.target.closest('[data-bcgo]')) bcSend(e.target.closest('[data-bcgo]'));
    const go = e.target.closest('[data-go]'), seek = e.target.closest('[data-seek]');
    const inGame = e.target.closest('[data-game]');
    if (inGame) openInGame(inGame);
    const look = e.target.closest('[data-look]');
    if (look && viewer) { viewer.camera(String(fr.players.indexOf(look.dataset.look))); reveal(); }
    if (go) show(go.dataset.go);
    if (seek && viewer) { viewer.seek(+seek.dataset.seek - 5, true); if (seek.closest('.drawer')) reveal(); }
  };
  return () => { watchHead.disconnect(); document.body.classList.remove('watching'); show3d?.stop(); viewer?.dispose(); };
}
