// The live second screen: what is happening in your match right now, and one plain warning at a time.
import { $, esc, clock, get, send, average, won } from './util.js';
import { reminders } from './coach.js';
import { shotMap } from './hits.js';
import { graph } from './graph.js';
import { deck } from './layout.js';
import { voiceCard, listener, hush } from './voice.js';

const KEY = 'live-warnings', TIMES = { hold: 5000 };
/** Low and full boost only warn while it's still true, not after you've refilled or used it.
 *  Each warning: name, when it shows, headline, advice. d = your last minute of driving, u = your usual. */
const WARN = [
  { k: 'empty', name: 'Out of boost', test: (d, u) => d.boost <= 20 && d.empty >= Math.max(30, u.empty * 1.6), say: d => [`Out of boost ${d.empty}% of the last minute`, 'Drive over small pads on the way back.'] },
  { k: 'touch', name: 'Out of the play', test: (d, u, p) => p.last != null && p.last >= 40, say: (d, p) => [`No touch for ${p.last} seconds`, 'You may be out of position. Get back behind the ball.'] },
  { k: 'slow', name: 'Driving slowly', test: (d, u) => d.slow >= Math.max(65, u.slow + 20), say: d => [`Slow ${d.slow}% of the last minute`, 'Keep moving. Flip to gain speed.'] },
  { k: 'full', name: 'Sitting on full boost', test: d => d.boost >= 90 && d.full >= 25, say: d => [`Full tank ${d.full}% of the last minute`, 'Use it: challenge or speed up.'] },
  { k: 'demos', name: 'Getting demoed', test: (d, u, p) => p.deaths >= 3, say: (d, p) => [`Demoed ${p.deaths} times`, 'Watch for cars coming at you, and jump.'] },
];
/** The cards, and where they start. A column is [width, [card, height], ...]. Everyone can change this with Edit layout. */
const CARDS = { pl: 'Roster', ball: 'Possession', chart: 'Graph', me: 'Your boost', map: 'Shots', ev: 'Events', mind: 'What to work on', film: '3D view' };
const LAYOUTS = {
  wide: { Balanced: [[1.25, ['pl', 1.25], ['map', 1]], [1.25, ['chart', 1.25], ['ball', 1]], [.9, ['me', 1.6], ['ev', .75], ['mind', .6]]], Roster: [[1.7, ['pl', 1.6], ['ball', 1]], [1, ['chart', 1], ['me', 1.25], ['ev', .7]]], 'Big graph': [[2, ['chart', 1.7], ['ball', 1]], [1.1, ['pl', 1.1], ['me', 1.25], ['ev', .55]]], Simple: [[1, ['ball', 1]], [1, ['me', 1]]] },
  mid: { Balanced: [[1, ['pl', 1.2], ['ball', 1], ['ev', .7]], [1, ['chart', 1], ['me', 1.25], ['map', .8]]], 'Big graph': [[1, ['chart', 1.4], ['pl', 1.1], ['ball', .9]]], Simple: [[1, ['ball', 1], ['me', 1]]] },
  widefilm: { Balanced: [[2, ['film', 2.3], ['chart', 1]], [1.1, ['pl', 1.45], ['ball', 1.15], ['me', 1.05]]], '3D only': [[1, ['film', 1]]] },
  midfilm: { Balanced: [[1, ['film', 1.8], ['pl', 1.1], ['chart', .9]]], '3D only': [[1, ['film', 1]]] },
};
const QUICK = ['127.0.0.1', 'localhost'].includes(location.hostname);
const ROLL = 30, EVENT = { goal: ['G', 'Goal'], save: ['S', 'Save'], shot: ['•', 'Shot'], demo: ['D', 'Demo'] }, FROM = { steam: 'Steam', epic: 'Epic', playstation: 'PlayStation', xbox: 'Xbox', switch: 'Switch' };
const time = c => c ? `${c[1] ? '+' : ''}${clock(c[0])}` : '';

/** Updates the numbers and bars in place. Replacing them each time would restart their animation and swallow clicks. */
function fill(box, html) {
  const next = document.createElement('div'); next.innerHTML = html;
  const a = [...box.querySelectorAll('*')], b = [...next.querySelectorAll('*')];
  if (a.length !== b.length || a.some((x, i) => x.tagName !== b[i].tagName)) { box.innerHTML = html; return; }
  a.forEach((x, i) => { const y = b[i]; if (x.className !== y.className) x.className = y.className; if (x.style.cssText !== y.style.cssText) x.style.cssText = y.style.cssText; if (!y.childElementCount && x.textContent !== y.textContent) x.textContent = y.textContent; });
}

export function liveScreen(app, lib, onEnd) {
  let gone = false, demo = false, pace = 4, film = null, turn = 0, lobby = null, due = 0, busy = false, who = '', metric = 'held', key = '', hold = null, over = false, seenId = null;
  let off = new Set(); try { off = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* storage can be blocked */ }
  const mine = lib.games.filter(g => g.me && !g.live && g.duration > 60).slice(0, 100), usually = k => mine.length ? average(mine, 'me', k) || 0 : 0;
  const u = { empty: usually('pct_zero_boost'), full: usually('pct_full_boost'), slow: usually('pct_slow'), speed: usually('avg_speed') * .036, boost: usually('avg_boost') };
  app.innerHTML = `<div class="lv" data-tab="chart"><div class="lv-bar"><h1>Live match &amp; roster</h1><span id="l-say" class="muted" role="status"></span><div class="lv-focus" id="l-focus" hidden></div><button id="again">Play back my last match</button><select id="pace" aria-label="Playback speed" hidden>${[1, 2, 4].map(s => `<option value="${s}">${s}x</option>`).join('')}</select><button id="stopdemo" hidden>Stop playback</button><button id="l-lay">Edit layout</button><button id="l-open" aria-expanded="false" aria-controls="l-set">Settings</button><button id="big">Full screen</button></div><div id="l-edit" hidden></div>
    <div id="now"></div><div id="l-deck" hidden><div id="film" data-t="film" data-c="film" hidden></div></div>
    <aside id="l-set" aria-label="Settings" hidden><div class="dh"><h2>Settings</h2><button id="l-close">Close</button></div><div id="voice"></div><div id="l-lobby"></div>
    <div class="card"><h3>Warnings to show</h3>${WARN.map(w => `<label class="opt"><input type="checkbox" data-w="${w.k}"${off.has(w.k) ? '' : ' checked'}> ${w.name}</label>`).join('')}</div></aside></div>`; lib.voice ? voiceCard($('#voice')) : $('#voice').innerHTML = '<p class="muted">Looking for the voice coach? It moved to <a href="#/coach/voice"><u>Insights</u></a>.</p>';
  const root = $('.lv', app), panel = on => { $('#l-set').hidden = !on; $('#l-open').setAttribute('aria-expanded', on); (on ? $('#l-close') : $('#l-open')).focus(); };
  $('#l-open').onclick = () => panel($('#l-set').hidden); $('#l-close').onclick = () => panel(false); root.onkeydown = e => { if (e.key === 'Escape' && !$('#l-set').hidden) { e.stopPropagation(); panel(false); } };
  root.addEventListener('lobby', e => { lobby = e.detail; key = ''; }); // everyone's rank, on the PC that can look them up
  const hear = listener(), box = $('#l-deck'); let gr = null, span = null, chosen = new Set(), seenRanks = {}; if (!lib.voice) import('./rankcards.js').then(async m => { const all = await m.latest(); seenRanks = { all, m }; key = ''; }).catch(() => {});
  const cards = deck(box, CARDS, () => { if (cards.editing()) cards.tools($('#l-edit'), () => edit(false)); });
  function edit(on) { cards.edit(on); root.classList.toggle('editlay', on); $('#l-edit').hidden = !on; $('.lv-bar', root).hidden = on; if (on) cards.tools($('#l-edit'), () => edit(false)); else $('#l-lay').focus(); }
  $('#l-lay').onclick = () => edit(true);
  /** How often you've met each player, and how it went. */
  const met = {}; for (const g of lib.games) { if (g.team == null || won(g) == null) continue; for (const p of g.players) { if (p.id === lib.me) continue; const m = met[p.id] ||= { with: [0, 0], vs: [0, 0] }; m[p.team === g.team ? 'with' : 'vs'][won(g) ? 0 : 1]++; } }
  /** Picks the layout from the room there is: everything at once, or the lower part in tabs when it wouldn't be readable. */
  const fit = () => {
    const W = root.clientWidth, H = root.clientHeight, f = root.classList.contains('hasfilm'); if (!W) return;
    const mode = W < 680 ? 'phone' : W >= 1040 ? H >= (f ? 620 : 440) ? 'wide' : 'short' : H >= (f ? 800 : 620) ? 'mid' : 'short', tab = mode === 'short' || mode === 'phone' && (f || H < 620);
    root.dataset.fit = mode; root.classList.toggle('pltab', tab); const big = mode === 'wide' || mode === 'mid', shape = mode + (f ? 'film' : ''); $('#film').hidden = !f; $('#l-lay').hidden = !big || !$('#l-score');
    if (cards.editing() && !big) edit(false); cards.use(big && shape, LAYOUTS[shape]); if (cards.editing()) cards.tools($('#l-edit'), () => edit(false)); if (tab && !f && root.dataset.tab === 'film') root.dataset.tab = 'pl'; if (!tab && root.dataset.tab === 'pl') root.dataset.tab = f ? 'film' : 'chart';
  }, room = new ResizeObserver(fit); room.observe(root); fit();
  const now = $('#now'), mind = reminders(lib), rank = k => { const i = mind.findIndex(m => m.live === k); return i < 0 ? 9 : i; }, warns = [...WARN].sort((a, b) => rank(a.k) - rank(b.k)); // your own habits warn first
  $('#again').onclick = async e => { const mine = ++turn; try { const got = await send('playback', { speed: 1 }); if (gone) return; closeFilm(); pace = got.pace ? 1 : 4; $('#pace').hidden = !got.pace; $('#pace').value = pace; if (got.pace) showFilm(got.replay, mine); demo = true; key = ''; hold = null; $('#stopdemo').hidden = false; tick(); } catch (x) { e.target.textContent = x.message; } };
  $('#pace').onchange = async e => { const v = +e.target.value; try { await send('playback?pace', { speed: v }); pace = v; } catch { e.target.value = pace; } };
  $('#stopdemo').onclick = () => { turn++; closeFilm(); $('#pace').hidden = true; demo = false; key = ''; hold = null; $('#stopdemo').hidden = true; tick(); };
  $('#big').onclick = () => document.fullscreenElement ? document.exitFullscreen() : app.requestFullscreen?.().catch(() => {});

  // The saved replay of the same match, in 3D and in time with the numbers.
  function closeFilm() { film?.close(); film = null; const box = $('#film'); if (box) { box.innerHTML = ''; $('#l-say').textContent = ''; root.classList.remove('hasfilm'); if (root.dataset.tab === 'film') root.dataset.tab = 'chart'; fit(); } }
  async function showFilm(id, mine) {
    const box = $('#film'), say = t => { if (mine === turn && !gone) { closeFilm(); $('#l-say').textContent = t; } };
    if (!id) return say("No 3D: this match's replay wasn't saved.");
    root.classList.add('hasfilm'); root.dataset.tab = 'film'; fit();
    try { const f = await (await import('./film.js')).openFilm(box, id, b => b.me || lib.me, () => mine === turn && !gone); if (!f) return; if (mine !== turn || gone) f.close(); else film = f; } catch (e) { say(`The 3D view couldn't start: ${e.message}`); }
  }

  const TABS = [['pl', 'Roster'], ['ball', 'Ball'], ['film', '3D'], ['chart', 'Graph'], ['map', 'Hits'], ['ev', 'Events'], ...(mind.length ? [['mind', 'Work on']] : [])];
  root.classList.toggle('nomind', !mind.length);
  const goal = () => { const f = mind.find(m => m.focus), box = $('#l-focus'); box.hidden = !lib.games.length; box.innerHTML = f ? `<small>Your focus</small><b>${f.name}</b><span data-tip="${esc(f.fix)}">${f.fix}</span>` : '<small>Your focus</small><a href="#/coach//habits"><u>Pick one</u></a>'; }; goal();
  const shell = () => {
    now.innerHTML = `<div id="l-score"></div><div id="l-warn" role="status"></div><div class="seg" id="l-tabs">${TABS.map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}</div>`;
    box.querySelectorAll(':scope > .card').forEach(x => x.remove()); gr?.close(); box.hidden = false;
    box.insertAdjacentHTML('beforeend', `<div class="card" id="l-pl" data-t="pl" data-c="pl"><div class="dh"><h3 data-tip="Click a player to see only their hits, and to add a teammate to the graph.">Roster</h3><span class="muted" id="l-avg"></span></div><div id="l-players"></div></div>
    <div class="card" data-t="ball" data-c="ball"><div class="dh"><h3 data-tip="Possession is how much of the time each team touched the ball last. Time on ball counts from each touch until someone else gets to it, 3 seconds at most.">Possession</h3><span class="muted" id="l-recent"></span></div><div id="l-ball"></div></div>
    <div class="card" id="l-me" data-c="me"><h3>Your boost</h3><div id="l-tank"></div><h3 data-tip="The line is your usual. Click one to chart it.">Your last minute</h3><div id="l-min" class="fits"></div></div>
    <div class="card" data-t="chart" data-c="chart"><div class="dh"><h3 id="l-ct"></h3><div class="seg" id="l-metric"><button data-m="held">Possession</button><button data-m="boost">Boost</button><button data-m="speed">Speed</button></div></div><div id="l-chart"></div><p class="muted" id="l-span"></p></div>
    <div class="card" data-t="map" data-c="map"><div class="dh"><h3 data-tip="Your goal is on the left, so your team shoots to the right. Redder means more shots from there.">Where shots come from</h3><span class="muted" id="l-hits"></span></div><div id="l-map"></div></div>
    <div class="card" data-t="ev" data-c="ev"><h3>What happened</h3><div id="l-log" class="fits"></div></div>
    ${mind.length ? `<div class="card" id="l-mind" data-t="mind" data-c="mind"><div class="dh"><h3>What to work on</h3><a href="#/coach//habits"><u>See more</u></a></div><div class="fits">${mind.map(m => `<div class="finding"><span><b>${m.name}</b>${m.focus ? ' <span class="tag gold">Your focus</span>' : ''}<br>${m.fix}</span></div>`).join('')}</div></div>` : ''}`);
    gr = graph($('#l-chart')); trims.disconnect(); box.querySelectorAll('.fits').forEach(x => trims.observe(x)); fit();
  };
  /** Lists show as many whole rows as there is room for, newest first. */
  const trim = x => { x.classList.remove('tight', 'tiny'); const end = x.getBoundingClientRect().bottom + 1, top = x.querySelector('.topspeed'); if (top) for (const c of ['tight', 'tiny']) if (top.getBoundingClientRect().bottom > end) x.classList.add(c); const rows = [...x.children]; rows.forEach(r => { r.style.visibility = ''; }); rows.forEach((r, i) => { if (i && r.getBoundingClientRect().bottom > end) r.style.visibility = 'hidden'; }); };
  const trims = new ResizeObserver(all => all.forEach(x => trim(x.target)));
  app.onclick = e => {
    const tab = e.target.closest('button[data-tab]'), p = e.target.closest('[data-p]'), m = e.target.closest('[data-m]'), w = e.target.closest('[data-w]');
    if (tab) root.dataset.tab = tab.dataset.tab;
    if (p) { const x = p.dataset.p; who = who === x ? '' : x; chosen.has(x) ? chosen.delete(x) : chosen.add(x); key = ''; tick(); }
    if (m) { metric = m.dataset.m; span = null; key = ''; tick(); }
    if (w) { w.checked ? off.delete(w.dataset.w) : off.add(w.dataset.w); try { localStorage.setItem(KEY, JSON.stringify([...off])); } catch { /* not kept */ } hold = null; }
  };

  function draw(b) {
    if (!$('#l-score')) shell(); root.classList.toggle('playing', !b.over);
    const meId = b.me || lib.me, me = b.players.find(p => p.id === meId), d = b.driving[meId], t = me?.team ?? 0, name = p => p ? p.id === meId ? 'You' : esc(p.name) : 'Someone', by = id => b.players.find(p => p.id === id);
    $('#l-score').innerHTML = `<div class="ls"><div class="t${t}"><small>${me ? 'Your team' : 'Blue'}</small><b>${b.score[t]}</b></div><div class="lc"><b>${b.over ? 'Final' : time(b.clock)}</b><small>${esc(b.playlist)}${b.map ? ` · ${esc(b.map)}` : ''}${demo ? ` · playback at ${pace}x speed` : ''}</small></div><div class="t${1 - t}"><small>${me ? 'Them' : 'Orange'}</small><b>${b.score[1 - t]}</b></div></div>`;
    // One warning at a time, held for a few seconds so it doesn't flicker.
    const hit = !b.over && b.playing && d && me && d.seen >= 45 ? warns.find(w => !off.has(w.k) && w.test(d, u, me, demo)) : null;
    if (hit) { if (!hold || hold.k === hit.k || Date.now() - hold.at > TIMES.hold) hold = { k: hit.k, at: hold?.k === hit.k ? hold.at : Date.now(), say: hit.say(d, me) }; } else if (hold && Date.now() - hold.at > TIMES.hold) hold = null;
    hear(b, meId, hold && hit ? hold.k : null);
    const warn = b.over ? ['', 'Match over', `${b.score[t] > b.score[1 - t] ? 'You were ahead' : b.score[t] < b.score[1 - t] ? 'You were behind' : 'It was level'} at the end.`] : hold ? ['bad', ...hold.say] : !d ? ['', 'Waiting for your car', 'Your numbers appear once you are driving.'] : d.seen < 45 ? ['', 'Getting going', 'Warnings start after 45 seconds of play.'] : ['ok', 'Looking good', mind.length ? `Remember: ${mind[0].fix}` : 'Nothing to fix right now.'];
    $('#l-warn').className = warn[0]; $('#l-warn').innerHTML = `<b>${warn[1]}</b><span>${warn[2]}</span>`;
    const mates = b.players.filter(p => p.team === t && p.id !== meId && b.driving[p.id]);
    const tank = (p, x) => `<div class="tank"><span>${name(p)}</span><i><u class="${x.boost < 12 ? 'low' : ''}" style="width:${x.boost}%"></u></i><b>${x.boost}</b></div>`;
    fill($('#l-tank'), d ? `<div class="mine-tank">${tank(me, d)}</div>${mates.map(p => tank(p, b.driving[p.id])).join('')}` : '<p class="muted">Shown while you play.</p>');
    const meter = (m, label, v, usual, limit, text) => { const worse = v >= limit; return `<button class="meterrow" data-m="${m}"><span>${label}</span><i class="track"><u class="${worse ? 'badbar' : ''}" style="width:${Math.min(100, v)}%"></u><em style="left:${Math.min(100, usual)}%"></em></i><b>${text}</b></button>`; };
    fill($('#l-min'), d ? meter('boost', 'Out of boost', d.empty, u.empty, Math.max(30, u.empty * 1.6), `${d.empty}%`) + meter('boost', 'Full tank', d.full, u.full, 25, `${d.full}%`) + meter('speed', 'Driving slowly', d.slow, u.slow, Math.max(65, u.slow + 20), `${d.slow}%`) + (d.fast == null ? '' : `<div class="topspeed" data-tip="This whole match. Boosting while supersonic can't make you any faster, so let go and save it."><div><b>${Math.round(d.fast)} s</b><span>supersonic <i>(${d.fast_share}%)</i></span></div><div class="${d.fast_boost >= 100 ? 'warn' : ''}"><b>${d.fast_boost}</b><span>boost <i>used</i> while supersonic</span></div><div data-tip="Counted from your boost going up, so it can be off by a few. Taken when nearly full, a big pad looks like a small one."><b>${d.small}</b><span>small pads</span></div><div><b>${d.big}</b><span>big boosts</span></div></div>`) + `<p class="lead">${me?.last == null ? 'No touch yet.' : `Last touch ${me.last} s ago.`}</p>` : '<p class="muted">Shown while you play.</p>'); trim($('#l-min'));
    const mineHeld = h => h == null ? null : t ? 100 - h : h, share = (x, y) => { const d = [0, 1].map(s => (y?.[s] || 0) - (x?.[s] || 0)), sum = d[0] + d[1]; return sum > 1 ? 100 * d[t] / sum : null; }, tr = b.trace, lastRow = tr.at(-1);
    const held = mineHeld(b.held), lately = lastRow && share(tr[Math.max(0, tr.length - 1 - ROLL)]?.[2], lastRow[2]), most = Math.max(1, ...b.players.map(p => p.ball || 0));
    $('#l-recent').textContent = lately == null ? '' : `Last ${ROLL} seconds: ${Math.round(lately)}%`;
    fill($('#l-ball'), held == null ? '<p class="muted">Fills in once the ball is hit.</p>' : `<div class="poss"><b>${Math.round(held)}%</b><i class="t${1 - t}"><u class="t${t}" style="width:${held}%"></u></i><b>${100 - Math.round(held)}%</b></div><h4>Time on ball</h4>${[...b.players].sort((x, y) => (x.team !== t) - (y.team !== t) || (y.ball || 0) - (x.ball || 0)).map(p => `<div class="onball"><span>${name(p)}</span><i><u class="t${p.team}" style="width:${100 * (p.ball || 0) / most}%"></u></i><b>${Math.round(p.ball || 0)} s</b></div>`).join('')}`);
    // The slower parts only change once a second or when you click, and wait while you are pointing at a chart.
    const k = [b.id, b.played, b.log.length, (b.shots || []).length, who, metric, b.over, [...chosen]].join();
    if (k === key || box.querySelector('#l-map:hover') || gr.busy() || cards.dragging()) return; key = k;
    document.querySelectorAll('#l-metric button').forEach(x => x.classList.toggle('on', x.dataset.m === metric));
    chart(b, meId, t, name, by, share);
    const shots = (b.shots || []).filter(h => !who || h[0] === who);
    $('#l-hits').innerHTML = who && by(who) ? `${name(by(who))} only` : '';
    $('#l-hits').innerHTML ||= shots.length ? '' : 'No shots yet'; $('#l-map').innerHTML = shotMap(shots, t, b.hoops, meId, by, /Quads/.test(b.playlist));
    // A goal against you also says what you were doing.
    const then = x => { const y = x.k === 'goal' && by(x.p)?.team !== t && b.against.find(g => g.p === x.p && String(g.clock) === String(x.clock))?.you?.[meId]; return y ? `<small>You had <b class="${y.boost < 12 ? 'loss' : ''}">${y.boost} boost</b>, ${y.speed} km/h${y.touch == null ? '' : `, last touch ${y.touch} s before`}</small>` : ''; };
    $('#l-log').innerHTML = [...b.log].reverse().slice(0, 30).map(x => `<div class="finding"><span><i class="dot t${by(x.p)?.team ?? 0}"></i>${name(by(x.p))}: ${esc(x.label)}${x.v ? ` on ${name(by(x.v))}` : ''}${then(x)}</span><span class="muted">${time(x.clock)}</span></div>`).join('') || '<p class="muted">Shots, saves, goals and demos appear here.</p>'; trim($('#l-log'));
    const rk = lobby?.id === b.id ? lobby : null; $('#l-avg').textContent = rk?.say || '';
    const size = Math.min(3, Math.max(...[0, 1].map(x => b.players.filter(p => p.team === x).length))) || 2, LISTS = { 1: 'Ranked Duel', 2: 'Ranked Doubles', 3: 'Ranked Standard' };
    /** Their rank in this playlist now, or the last one this PC has seen. */
    const rankOf = p => { const r = rk?.ranks[p.id]; if (r) return { pic: r[3], short: r[0], mmr: r[1], tip: r[2] }; const old = seenRanks.all?.[p.id]?.[LISTS[size]]; return old ? { pic: seenRanks.m.dot(old[0]), short: seenRanks.m.short(old[0]), mmr: old[2], tip: `${seenRanks.m.full(old)}, last seen ${seenRanks.m.seen(old[3])}. It may have changed.` } : null; };
    const COLS = [['goals', 'Goals'], ['assists', 'Assists'], ['saves', 'Saves'], ['shots', 'Shots'], ['touches', 'Touches'], ['demos', 'Demos']];
    const row = p => { const r = rankOf(p), m = met[p.id], mate = p.team === t, rec = m && m[mate ? 'with' : 'vs'], any = rec && rec[0] + rec[1];
      return `<button type="button" class="ros t${p.team}${who === p.id ? ' on' : ''}" data-p="${esc(p.id)}" aria-pressed="${who === p.id}"><span class="rpic"${r ? ` data-tip="${esc(r.tip)}"` : ''}>${r?.pic || ''}</span><span class="rname"><b>${esc(p.name)}</b>${p.id === meId ? '<em class="tag gold">You</em>' : lib.games.length && !m ? '<em class="tag">New</em>' : ''}<small>${FROM[p.id.split(':')[0]] || 'Bot'}${any ? ` <span data-tip="Your record ${mate ? 'with' : 'against'} them, won - lost">${mate ? 'with' : 'against'} ${rec[0]} - ${rec[1]}</span>` : ''}</small></span><span class="rnum rscore"><b>${p.score}</b></span>${COLS.map(([k, n], i) => `<span class="rnum c${i}"><b>${p[k]}</b></span>`).join('')}<span class="rmmr">${r ? `<b>${r.mmr}</b>` : ''}</span></button>`; };
    $('#l-players').innerHTML = [t, 1 - t].map(x => `<div class="rteam"><h4 class="roshead"><span class="rname"><i class="dot t${x}"></i>${x ? 'Orange' : 'Blue'}${me && x === t ? ', your team' : ''}</span><span class="rnum rscore">Score</span>${COLS.map(([, n], i) => `<span class="rnum c${i}">${n}</span>`).join('')}${b.players.some(rankOf) ? '<span class="rmmr">MMR</span>' : ''}</h4>${[...b.players].filter(p => p.team === x).sort((p, q) => q.score - p.score).map(row).join('')}</div>`).join('');
    const list = $('#l-players'); list.classList.remove('slim'); if ([...list.querySelectorAll('.ros')].some(r => r.clientHeight < 31)) list.classList.add('slim');   // just the names when rows are short
  }
  /** One graph for the match: your team's possession, or boost and speed for you and the teammates you pick. */
  function chart(b, meId, t, name, by, share) {
    const tr = b.trace, held = metric === 'held', i = metric === 'boost' ? 0 : 1, mates = [...chosen].filter(p => p !== meId && b.driving[p] && by(p)), unit = v => held ? `${Math.round(v)}%` : metric === 'boost' ? String(Math.round(v)) : `${Math.round(v)} km/h`;
    $('#l-ct').textContent = held ? `Your team's possession` : metric === 'boost' ? 'Boost' : 'Speed';
    if (tr.length < 4) { $('#l-span').textContent = 'The graph fills in as you play.'; return; }
    const at = s => { let j = tr.findIndex(x => x[0] >= s); return j < 0 ? tr.length - 1 : j; }, COLORS = ['var(--orange)', '#b98aff', '#3fbf8f'];
    gr.set({ n: tr.length, keep: b.id + metric, area: true, label: held ? "Your team's possession through the match" : `${metric === 'boost' ? 'Boost' : 'Speed'} through the match`, min: 0, max: held || metric === 'boost' ? 100 : Math.max(85, ...tr.flatMap(x => Object.values(x[1]).map(v => v[1]))), format: unit, axis: v => String(Math.round(v)),
      series: held ? [{ name: `Last ${ROLL} seconds`, color: 'var(--blue)', values: tr.map((x, j) => j < 5 ? null : share(tr[Math.max(0, j - ROLL)][2], x[2])) }, { name: 'Whole match', color: 'var(--ink2)', dash: true, values: tr.map(x => share(null, x[2])) }] : [{ name: 'You', color: 'var(--blue)', values: tr.map(x => x[1][meId]?.[i] ?? null) }, ...mates.slice(0, 3).map((p, n) => ({ name: by(p).name, color: COLORS[n], values: tr.map(x => x[1][p]?.[i] ?? null) }))],
      lines: held ? [[50, 'Even']] : [], tick: j => clock(tr[j][0]), title: j => `${clock(tr[j][0])} into the match`,
      events: b.log.filter(x => EVENT[x.k] && x.t != null && x.k !== 'shot' && by(x.p)).map(x => ({ i: at(x.t), mark: EVENT[x.k][0], color: by(x.p).team ? 'var(--orange)' : 'var(--blue)', text: `${EVENT[x.k][1]}: ${by(x.p).id === meId ? 'You' : by(x.p).name}` })),
      range: (a, z) => { span = a == null ? null : [a, z]; say(); } });
    const say = () => {
      const s = $('#l-span'); if (!s) return; if (!span) { s.textContent = 'Drag across the graph to zoom in on a stretch.'; return; }
      const [a, z] = span.map(x => Math.min(x, tr.length - 1)), goals = b.log.filter(x => x.k === 'goal' && x.t >= tr[a][0] && x.t <= tr[z][0]), ours = goals.filter(x => by(x.p)?.team === t).length, p = share(tr[a][2], tr[z][2]), mine = tr.slice(a, z + 1).map(x => x[1][meId]).filter(Boolean), avg = n => mine.length ? Math.round(mine.reduce((q, v) => q + v[n], 0) / mine.length) : null;
      s.innerHTML = `<b>${clock(tr[a][0])} to ${clock(tr[z][0])}</b>: ${ours} - ${goals.length - ours} in goals${p == null ? '' : `, ${Math.round(p)}% possession`}${avg(0) == null ? '' : `, ${avg(0)} boost and ${avg(1)} km/h on average`}`;
    }; say();
  }
  async function tick() {
    busy = true; let wait = QUICK && !document.hidden ? 110 : 450; // behind the game it slows down, so the game keeps the processor
    try {
      const s = await (await get(`/api/live${demo ? '/demo' : ''}`)).json(); if (gone) return;
      if (s.board) { if (s.board.id !== seenId) { seenId = s.board.id; who = ''; chosen = new Set(); span = null; key = ''; hold = null; } draw(s.board); if (demo) film?.sync(s.board, pace); if (s.board.over && !over && !demo) onEnd?.(); over = s.board.over; }
      else if (!demo) { if (cards.editing()) edit(false); box.hidden = true; $('#l-lay').hidden = true; now.innerHTML = `<div class="card empty"><h2>${s.on ? 'Ready for your next match' : "Rocket League isn't open"}</h2><p>${s.on ? 'This screen fills in by itself when a match starts.' : 'Start the game and this screen connects by itself.'}</p><p>Want to see what it looks like? Press "Play back my last match".</p></div>`; }
      if (!s.board && !demo) wait = 1500;
    } catch (e) { if (gone) return; wait = 3000; console.warn('Live screen:', e.stack); }
    due = Date.now() + wait; busy = false;
  }
  const ticker = new Worker(new URL('./ticker.js', import.meta.url)); ticker.onmessage = () => { if (!busy && Date.now() >= due) tick(); };
  tick();
  return () => { gone = true; closeFilm(); trims.disconnect(); room.disconnect(); gr?.close(); ticker.terminate(); hush(); };
}
