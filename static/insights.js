// Sessions, clutch, tilt and teammate stats. The rules and noise tests are ported from Grindlog
// (https://github.com/riddheshMarkandeya/Grindlog, MIT, see vendor/grindlog.LICENSE), reading replays instead of the live Stats API.
import { perGame, toggle } from './drill.js';
import { versus, mountShare, goalMap } from './versus.js';
import { shareDialog } from './share.js';
import { flow, swing, swings, swingTag } from './swings.js';
import { $, esc, SITE, clock, mean, STATS, fmt, pips, won, when, per5, has, sd } from './util.js';

const GAP = 1800, NOISE_Z = 2.5, MIN_N = 10, SESSION_MIN = 5;
const wl = () => ({ w: 0, l: 0 }), add = (r, win) => win ? r.w++ : r.l++, n = r => r.w + r.l;
const pct = r => n(r) ? Math.round(100 * r.w / n(r)) + '%' : '-', rec = r => `${r.w} - ${r.l}`;
const s = (k, word) => `${k} ${word}${k === 1 ? '' : word.endsWith('s') ? 'es' : 's'}`;
const mode = g => `${g.playlist === 'Private' ? 'Private ' : ''}${g.mode === 'Soccar' ? '' : g.mode + ' '}${g.size}v${g.size}`;
const record = gs => gs.reduce((r, g) => { if (won(g) != null) add(r, won(g)); return r; }, wl());
const tile = (t, v, sub, k) => `<div class="card tile"${k ? ` data-k="${k}" role="button" tabindex="0" data-tip="Click to see it game by game"` : ''}><span class="muted">${t}</span><b>${v}</b><span class="muted">${sub}</span></div>`;
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const bySum = (gs, f) => gs.reduce((a, g) => a + f(g), 0);

export function twoRates(a, b) { // z of one win rate against another
  const na = n(a), nb = n(b); if (!na || !nb) return 0;
  const p = (a.w + b.w) / (na + nb), se = Math.sqrt(p * (1 - p) * (1 / na + 1 / nb)); return se ? (a.w / na - b.w / nb) / se : 0;
}
const tToZ = (t, df) => t * (1 - 1 / (4 * df)) / Math.sqrt(1 + t * t / (2 * df));

/** Oldest first; a new session starts after 30 minutes without a game. */
export function sessions(games) {
  const out = []; let end = -Infinity;
  for (const g of [...games].sort((a, b) => a.epoch - b.epoch)) {
    if (g.epoch - end > GAP) out.push([]);
    out.at(-1).push(g); end = Math.max(end, g.epoch + g.duration);
  }
  return out;
}
function runs(gs) {
  const best = { w: 0, l: 0 }; let last = null, k = 0;
  for (const g of gs) { const r = won(g); if (r == null) continue; k = r === last ? k + 1 : 1; last = r; const key = r ? 'w' : 'l'; best[key] = Math.max(best[key], k); }
  return best;
}

export const between = (a, b) => a[2] ? b[1] - a[1] : b[2] ? a[1] + b[1] : a[1] - b[1];

const SCAN = ['score', 'goals', 'assists', 'saves', 'shots', 'demos', 'deaths', 'aerial_touches', 'whiffs', 'beaten', 'bcpm', 'pct_zero_boost', 'small_pads', 'avg_speed', 'pct_supersonic', 'pct_behind_ball'];
/** What differed clearly from your usual in the 30 days before, comparing each game type with itself. */
function stoodOut(ses, all) {
  const from = ses[0].epoch, before = all.filter(g => g.me && g.duration > 60 && g.epoch < from && g.epoch >= from - 30 * 86400), group = list => { const m = {}; list.forEach(g => (m[mode(g)] ||= []).push(g)); return m; };
  const now = group(ses.filter(g => g.me && g.duration > 60)), base = group(before), used = Object.keys(now).filter(k => (base[k]?.length || 0) >= MIN_N), total = used.reduce((a, k) => a + now[k].length, 0);
  if (total < SESSION_MIN) return { total, list: [] };
  const list = SCAN.map(k => {
    // Games recorded live lack some stats, so count only those that have this one.
    const pick = list => list.filter(g => has(g.me, k)).map(g => per5(g.me, k)), sets = used.map(m => [pick(now[m]), pick(base[m])]).filter(([a, b]) => a.length && b.length >= MIN_N), total = sets.reduce((x, [a]) => x + a.length, 0);
    if (total < SESSION_MIN) return { k, z: 0 };
    let diff = 0, v = 0, perDf = 0, usual = 0, here = 0;
    for (const [a, b] of sets) { const w = a.length / total, part = w * w * sd(b) ** 2 * (1 / a.length + 1 / b.length); diff += w * (mean(a) - mean(b)); here += w * mean(a); usual += w * mean(b); v += part; perDf += part * part / (b.length - 1); }
    return { k, here, usual, z: v ? tToZ(diff / Math.sqrt(v), v * v / perDf) : 0 };
  }).filter(x => Math.abs(x.z) >= NOISE_Z).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 3);
  return { total, list };
}
const mates = (gs, me) => { const m = new Map(); for (const g of gs) for (const p of g.players) if (p.team === g.team && p.id !== me) (m.get(p.id) || m.set(p.id, { p, gs: [] }).get(p.id)).gs.push(g); return [...m.values()].sort((a, b) => b.gs.length - a.gs.length); };
const playlists = gs => { const m = {}; gs.forEach(g => m[g.playlist] = (m[g.playlist] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([p, k]) => `${esc(p)}${k > 1 ? ` (${k})` : ''}`).join(', '); };
const line = p => ({ score: p.b[0], goals: p.b[1], assists: p.b[2], saves: p.b[3], shots: p.b[4] });
const LINE = ['score', 'goals', 'assists', 'saves', 'shots'];

export function sessionPage(app, lib, id) {
  const games = lib.games.filter(g => g.team != null), all = sessions(games);
  if (!id) {
    app.innerHTML = `<h1>By session</h1><p class="muted">Each row is one sitting: games with less than 30 minutes between them. Click one for a recap.</p>${all.length ? `<div class="matches">${[...all].reverse().map(x => { const r = record(x); return `<div class="ses ${r.w > r.l ? 'w' : r.l > r.w ? 'l' : ''}" data-ses="${x[0].epoch}"><div class="about"><a href="#/sessions/${x[0].epoch}"><b>${when(x[0].epoch)}</b></a><span>${playlists(x)}</span></div><div class="sc">${r.w} won, ${r.l} lost</div><div>${pips(x)}${x.map(g => swingTag(g)).join('')}</div></div>`; }).join('')}</div>` : '<div class="card empty">No games yet.</div>'}`;
    app.onclick = e => { if (e.target.closest('a')) return; const r = e.target.closest('[data-ses]'); if (r) location.hash = `#/sessions/${r.dataset.ses}`; }; return;
  }
  const i = all.findIndex(x => String(x[0].epoch) === id), ses = all[i];
  if (!ses) { app.innerHTML = '<div class="card empty">Session not found.</div>'; return; }
  const r = record(ses), run = runs(ses), out = stoodOut(ses, games), team = mates(ses, lib.me).filter(m => m.gs.length > 1);
  const goals = goalMap(ses), lots = ses.some(g => g.size > 1), nav = (x, t) => x ? `<a class="btn" href="#/sessions/${x[0].epoch}">${t}</a>` : '';
  app.innerHTML = `<h1>Session, ${when(ses[0].epoch)}</h1><div class="row"><a class="btn" href="#/sessions">All sessions</a>${nav(all[i - 1], 'Previous')}${nav(all[i + 1], 'Next')}<button class="main" id="sharebtn">Share this session</button></div>
    <p class="formline">${pips(ses)}</p><div class="tiles">${tile('Won - lost', rec(r), `${pct(r)} won`)}${tile('Played', clock(bySum(ses, g => g.duration)), s(ses.length, 'game'))}${tile('Longest runs', `${run.w} / ${run.l}`, 'wins / losses')}${tile('MVPs', ses.filter(g => g.mvp).length, 'games')}${tile('Comebacks / throws', `${swings(ses).comeback} / ${swings(ses).throw}`, 'from 3 or more goals')}${tile('Goals', bySum(ses, g => g.me.goals), `${bySum(ses, g => g.me.shots)} shots`, 'goals')}${tile('Saves', bySum(ses, g => g.me.saves), `${bySum(ses, g => g.me.assists)} assists`, 'saves')}</div><div id="tiledrill"></div>
    <h2>What stood out</h2><div class="card">${out.list.map(x => { const better = STATS[x.k][2] * x.z; return `<div class="finding" data-k="${x.k}" role="button" tabindex="0"><b>${STATS[x.k][0]} <span class="${better > 0 ? 'win' : better < 0 ? 'loss' : 'muted'}">${x.z > 0 ? 'higher' : 'lower'} than usual</span></b><span>${fmt(x.k, x.here, 1)} <span class="muted">usually ${fmt(x.k, x.usual, 1)}</span></span></div>`; }).join('') || `<p class="muted" style="margin:0">${out.total < SESSION_MIN ? 'Not enough comparable games: this needs five in the session, and ten of the same type in the 30 days before.' : 'Nothing beyond your normal swings.'}</p>`}</div>
    <p class="muted">Compared with your games of the same type in the 30 days before. Counts are per five minutes. Click a stat to see it game by game.</p>
    ${goals || lots ? `<div class="grid ${goals && lots ? 'gsplit' : ''}">${goals ? `<section><h2>Where the goals came from</h2>${goals}</section>` : ''}<section id="sshare"></section></div>` : ''}
    <h2>Games</h2>${table(['Played', 'Playlist', 'Result', 'Score', 'Goals', 'Assists', 'Saves', 'Shots', 'How it went'], ses.map(g => { const f = flow(g), win = won(g), notes = []; if (g.overtime) notes.push('overtime'); const sw = swing(g); if (sw) notes.push(sw.kind === 'comeback' ? `<b class="win">comeback</b> from ${sw.at}` : `<b class="loss">throw</b>, lost a ${sw.at} lead`); if (f?.late != null) notes.push(`decided with ${f.late} s left`); if (g.forfeit) notes.push('forfeit');
      return `<tr class="link" data-id="${esc(g.id)}"><td><a href="#/replay/${esc(g.id)}">${when(g.epoch)}</a></td><td>${esc(g.playlist)}</td><td class="${win ? 'win' : 'loss'}">${win == null ? (g.live ? 'Unknown' : 'Draw') : win ? 'Win' : 'Loss'}${g.mvp ? ' · MVP' : ''}</td><td>${g.score[g.team]} - ${g.score[1 - g.team]}</td>${['goals', 'assists', 'saves', 'shots'].map(k => `<td>${g.me[k]}</td>`).join('')}<td>${notes.join(', ') || '-'}</td></tr>`; }))}
    ${team.length ? `<h2>Teammates</h2>${table(['Player', 'Games', 'Record', 'Win rate'], team.map(m => { const x = record(m.gs); return `<tr class="link" data-player="${esc(m.p.id)}"><td><a href="#/players/${encodeURIComponent(m.p.id)}">${esc(m.p.name)}</a></td><td>${m.gs.length}</td><td>${rec(x)}</td><td>${pct(x)}</td></tr>`; }))}` : ''}`;
  if ($('#sshare')) mountShare($('#sshare'), ses, lib.me);
  const top = out.list.find(x => STATS[x.k][2] * x.z > 0), first = lib.games.find(g => g.team != null)?.players.find(p => p.id === lib.me)?.name;
  $('#sharebtn').onclick = () => shareDialog({ name: first || 'My session', ses, run: run.w, note: top && `${STATS[top.k][0]}: ${fmt(top.k, top.here, 1)}, usually ${fmt(top.k, top.usual, 1)}` });
  const upTo = games.filter(g => g.epoch <= ses.at(-1).epoch);
  app.onclick = e => {
    const k = e.target.closest('[data-k]');
    if (k?.matches('.tile')) { const box = $('#tiledrill'), same = k.classList.contains('on'); app.querySelectorAll('.tile.on').forEach(x => x.classList.remove('on')); box.innerHTML = same ? '' : `<div class="card" style="margin-top:12px"><h3>${STATS[k.dataset.k][0]} per game</h3>${perGame(upTo, k.dataset.k)}</div>`; if (!same) k.classList.add('on'); }
    else if (k) toggle(k, perGame(upTo, k.dataset.k));
    const x = e.target.closest('tr.link'); if (x && !e.target.closest('a')) location.hash = x.dataset.id ? `#/replay/${x.dataset.id}` : `#/players/${encodeURIComponent(x.dataset.player)}`; };
}

export function playerPage(app, lib, id, showReplays) {
  const games = lib.games.filter(g => g.team != null && g.players.some(p => p.id === id)), them = g => g.players.find(p => p.id === id);
  if (!games.length || id === lib.me) { app.innerHTML = `<div class="card empty">${SITE && id.startsWith('discord:') ? `<p>You haven't played a game with a replay together yet.</p><a class="btn" href="/player/${esc(id.slice(8))}">Back to their 6Mans profile</a>` : 'Player not found in your games.'}</div>`; return; }
  const withs = games.filter(g => them(g).team === g.team), against = games.filter(g => them(g).team !== g.team);
  const modes = {}; withs.forEach(g => (modes[mode(g)] ||= []).push(g));
  const compare = Object.entries(modes).sort((a, b) => b[1].length - a[1].length).map(([m, gs]) => {
    const ids = new Set(gs.map(g => g.id)), rest = lib.games.filter(g => g.team != null && mode(g) === m && !ids.has(g.id)), a = record(gs), b = record(rest), z = twoRates(a, b);
    const total = k => bySum(gs, g => g.players.filter(p => p.team === g.team).reduce((x, p) => x + line(p)[k], 0)), share = (k, f) => { const t = total(k); return t ? Math.round(100 * bySum(gs, f) / t) + '%' : '-'; };
    const say = n(a) < MIN_N || n(b) < MIN_N ? 'Too few games to compare win rates.' : Math.abs(z) < NOISE_Z ? 'The win-rate difference is within normal swings.' : `You win clearly ${z > 0 ? 'more' : 'less'} with them.`;
    return `<h3 style="margin-top:20px">${esc(m)}</h3>${table(['Per game', 'You, with them', 'You, without them', 'Them, with you', 'Your share of the team', 'Their share'], [`<tr><td>Win rate</td><td>${pct(a)} <span class="muted">(${rec(a)})</span></td><td>${pct(b)} <span class="muted">(${rec(b)})</span></td><td></td><td></td><td></td></tr>`, ...LINE.map(k => `<tr><td>${STATS[k][0]}</td><td>${fmt(k, mean(gs.map(g => g.me[k])), 1)}</td><td>${rest.length ? fmt(k, mean(rest.map(g => g.me[k])), 1) : '-'}</td><td>${fmt(k, mean(gs.map(g => line(them(g))[k])), 1)}</td><td>${share(k, g => g.me[k])}</td><td>${share(k, g => line(them(g))[k])}</td></tr>`)])}<p class="muted">${say}</p>`;
  }).join('');
  const name = them(games[0]).name;
  app.innerHTML = `<h1 class="vname"><span id="vface"></span>${esc(name)}</h1><div class="row"><a class="btn" href="#/players">All players</a>${SITE ? `<a class="btn" href="/player/${esc(id.replace('discord:', ''))}">6Mans profile</a>` : ''}<button id="showgames">Show ${s(games.length, 'replay')}</button></div>
    ${SITE ? '<div id="six"></div>' : ''}<div id="versus"></div>
    ${withs.length ? `<h2>Playing together</h2><p class="muted">"Without them" is your other games of the same type.</p>${compare}` : ''}
    ${against.length ? `<h2>Against each other</h2>${table(['Per game', 'You', 'Them'], LINE.map(k => `<tr><td>${STATS[k][0]}</td><td>${fmt(k, mean(against.map(g => g.me[k])), 1)}</td><td>${fmt(k, mean(against.map(g => line(them(g))[k])), 1)}</td></tr>`))}` : ''}`;
  $('#showgames').onclick = () => showReplays(id); versus($('#versus'), lib, id);
}
