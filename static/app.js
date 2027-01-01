import { $, esc, place, SITE, example, clock, STATS, HELP, pips, fmt, get, post, send, lineChart, won, when, per5, has, average } from './util.js';
import { sessionPage, playerPage, sessions } from './insights.js';
import { pressure } from './pressure.js';
import { livePage } from './live.js';
import { liveScreen } from './now.js';
import { getCoach } from './getcoach.js';
import { sections } from './sections.js';
import { workOn } from './coach.js';
import { duel, gaps } from './gaps.js';
import { howPage } from './how.js';
import { perGame, toggle, sortable } from './drill.js';
import { loadingBar, readJson } from './loading.js';
import { insightsPage } from './recap.js';
import { renderReplay } from './replay.js';
import { groupList, groupPage } from './groups.js';
import { swing, swings, swingTag } from './swings.js';
import { peoplePage } from './versus.js';
import { boardPage, banner, held, forgetBoard, face } from './board.js';

if (SITE && !location.hash) try { const back = sessionStorage.getItem('back'); sessionStorage.removeItem('back'); if (back) history.replaceState(null, '', back); } catch {}
const app = $('#app');
let lib = null, cleanup = null, token = 0;
const filters = { playlist: '', result: '', q: '', last: '0', stat: 'avg_boost', tab: 'overview' };
const HEAD = { overview: 'My stats', trends: 'Over time', clutch: 'Under pressure' };

const result = g => g.team == null ? '' : won(g) == null ? (g.live ? 'Unknown' : 'Draw') : won(g) ? 'Win' : 'Loss';
const day = e => new Date(e * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' });
const options = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const playlistOptions = () => {
  const c = {}; lib.games.forEach(g => c[g.playlist] = (c[g.playlist] || 0) + 1);
  const own = SITE && !SITE.example ? lib.games.filter(g => !g.site).length : 0; // on 6mans, their own games next to the 6mans ones
  return [['', 'All playlists'], ...(own && own < lib.games.length ? [['@6mans', `6mans matches (${lib.games.length - own})`], ['@own', `My other games (${own})`]] : []), ...Object.entries(c).sort((a, b) => b[1] - a[1]).map(([p, n]) => [p, `${p} (${n})`])];
};
const inList = g => !filters.playlist || (filters.playlist[0] === '@' ? !!g.site === (filters.playlist === '@6mans') : g.playlist === filters.playlist);
const sixCard = id => { if (SITE && !SITE.example) import('./six.js').then(m => m.sixRank($('#six'), id)); };
function bind(name, sel, redraw) { const el = $(sel); el.oninput = () => { filters[name] = el.value; redraw(); }; }

async function loadLibrary(part) {
  lib = await readJson('/api/library', typeof part === 'function' ? part : null);
  if (!SITE) $('#me').innerHTML = options(lib.top.map(p => [p.id, `${p.name} (${p.games})`]), lib.me);
}

function library() {
  app.innerHTML = `<h1>${SITE ? 'My games' : 'My games'}</h1><p class="muted">${SITE ? 'Your 6mans games, and any other replays you add' : 'Your games'}, newest first. Click one to watch it in 3D and see its stats.${SITE && !SITE.example ? ' The <a href="#/live"><u>Replay Copilot app</u></a> can send them here for you. <a href="#/how"><u>See what Replay Copilot can do</u></a>.' : ''}</p>${SITE ? `<div id="six"></div>${banner(lib)}` : '<div id="share6"></div><div id="epic"></div>'}<div class="row">
    <select id="f1" aria-label="Playlist">${options(playlistOptions(), filters.playlist)}</select>
    <select id="f2" aria-label="Result">${options([['', 'Wins and losses'], ['Win', 'Wins'], ['Loss', 'Losses'], ['comeback', 'Comebacks'], ['throw', 'Throws'], ['psycho', 'Psychos']], filters.result)}</select>
    <input id="f3" type="search" placeholder="Player, map or title" value="${esc(filters.q)}" aria-label="Search">
    <span id="count" class="muted"></span>${SITE && !SITE.example ? '<span class="grow"></span><a class="btn main" href="#/live/add">Add a game</a>' : ''}${lib.hidden ? `<button id="restore">Restore ${lib.hidden} removed</button>` : ''}</div>
    <div id="pick" class="row card" hidden><b id="picked"></b><select id="pg" aria-label="Group"></select><input id="pn" type="search" placeholder="New group name" aria-label="New group name"><button id="padd">Add to group</button><button id="prem">Remove from library</button></div>${!lib.games.length && SITE ? '' : lib.errors.length ? `<p class="muted">Could not read ${lib.errors.length} file${lib.errors.length === 1 ? '' : 's'}: ${lib.errors.map(e => esc(e.file)).join(', ')}</p>` : ''}<div id="list"></div>`;
  if (SITE) { held(lib.me); sixCard(lib.me); } else import('./epic.js').then(m => m.epicCard($('#epic')));
  if (!SITE) import('./sixmans.js').then(m => m.shareCard($('#share6')));
  const chosen = new Set();
  const pick = () => { $('#pick').hidden = !chosen.size; $('#picked').textContent = `${chosen.size} selected`; };
  if (!SITE) get('/api/groups').then(r => r.json()).then(gs => { if ($('#pg')) { $('#pg').innerHTML = options([['', 'New group'], ...gs.map(g => [g.id, g.name])], ''); $('#pg').onchange = e => { $('#pn').hidden = !!e.target.value; }; } });
  $('#padd').onclick = async () => { const group = $('#pg').value, name = $('#pn').value.trim(); if (!group && !name) return $('#pn').focus(); const r = await send('group-add', { group, name, replays: [...chosen] }); location.hash = `#/groups/${r.group}`; };
  $('#prem').onclick = async () => { await send('hide', { replays: [...chosen] }); await loadLibrary(); library(); };
  if (lib.hidden) $('#restore').onclick = async () => { await send('restore', {}); await loadLibrary(); library(); };
  const draw = () => {
    const q = filters.q.trim().toLowerCase();
    const rows = lib.games.filter(g => inList(g) && (!filters.result || result(g) === filters.result || swing(g)?.kind === filters.result || filters.result === 'psycho' && g.me?.psychos) &&
      (!q || [g.title, g.map, ...g.players.flatMap(p => [p.name, p.id])].join('\n').toLowerCase().includes(q)));
    const lv = rows.filter(g => g.live).length; $('#count').textContent = `${rows.length - lv} replay${rows.length - lv === 1 ? '' : 's'}${lv ? ` and ${lv} recorded live` : ''}`;
    const names = (g, t) => g.players.filter(p => p.team === t).map(p => `<span class="${p.id === lib.me ? 'isme' : ''}">${esc(p.id === lib.me ? 'You' : p.name)}</span>`).join(', ') || '-';
    const days = []; rows.forEach(g => { const d = new Date(g.epoch * 1000).toDateString(); if (days.at(-1)?.d !== d) days.push({ d, gs: [] }); days.at(-1).gs.push(g); });
    const row = g => { const t = g.team ?? 0, res = result(g), tone = { Win: 'w', Loss: 'l' }[res] || ''; return `
      <div class="match ${tone}" data-id="${esc(g.id)}"><input type="checkbox"${SITE ? ' hidden' : ''} data-pick="${esc(g.id)}" aria-label="Select match"${g.live ? ' disabled title="Recorded live: there is no replay file to group"' : ''}${chosen.has(g.id) ? ' checked' : ''}>
        <b class="res">${res || 'Watched'}</b><a class="sc" href="#/replay/${esc(g.id)}">${g.score[t]} - ${g.score[1 - t]}</a>
        <div class="who"><div><i class="dot t${t}"></i>${names(g, t)}</div><div><i class="dot t${1 - t}"></i>${names(g, 1 - t)}</div></div>
        <div class="about"><b>${esc(g.playlist)}${g.site ? ` #${g.site}` : ''}</b>${g.site && SITE && !SITE.example ? `<a class="ln" href="/match/${g.site}">6mans match page</a>` : ''}<span>${esc(place(g.map))} · ${new Date(g.epoch * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>
        <div class="tags">${swingTag(g)}${g.me?.psychos ? '<span class="tag gold" data-tip="You scored off your own backboard, the length of the field">Psycho</span>' : ''}${g.mvp ? '<span class="tag gold">MVP</span>' : ''}${g.overtime ? '<span class="tag">Overtime</span>' : ''}${g.forfeit ? '<span class="tag">Forfeit</span>' : ''}${g.live ? '<span class="tag">Live</span>' : ''}${lib.shared?.[g.id] && !g.site ? `<span class="tag">${lib.shared[g.id] === 'public' ? 'Public' : 'Unlisted'}</span>` : ''}</div></div>`; };
    $('#list').innerHTML = rows.length ? `${SITE ? '' : '<label class="pickall"><input type="checkbox" id="all"> Select all shown</label>'}${days.map(({ d, gs }) => { const w = gs.filter(won).length, l = gs.filter(g => won(g) === false).length; return `<h2 class="dayhead">${new Date(d).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}<span>${w} won, ${l} lost</span></h2><div class="matches">${gs.map(row).join('')}</div>`; }).join('')}`
      : `<div class="card empty">${lib.games.length ? 'No matches fit these filters.' : SITE ? `No games yet. <a href="#/live/add"><u>Add a replay</u></a> of any game you played, and it shows up here about a minute later.` : 'No matches yet. Save a replay in Rocket League, play a match while this is open, or drop .replay files here.'}</div>`;
  };
  $('#list').onchange = e => {
    const set = b => b.checked ? chosen.add(b.dataset.pick) : chosen.delete(b.dataset.pick);
    if (e.target.id === 'all') document.querySelectorAll('[data-pick]:enabled').forEach(b => { b.checked = e.target.checked; set(b); }); else set(e.target);
    pick();
  };
  $('#list').onclick = e => { if (e.target.matches('input') || e.target.closest('a, .pickall')) return; const r = e.target.closest('[data-id]'); if (r) location.hash = `#/replay/${r.dataset.id}`; };
  bind('playlist', '#f1', draw); bind('result', '#f2', draw); bind('q', '#f3', draw); draw();
}

const SETS = [['Attack', ['goals', 'shots', 'shooting_pct', 'assists']], ['Defence', ['saves', 'pct_behind_ball', 'beaten', 'deaths']], ['Boost', ['avg_boost', 'pct_zero_boost', 'small_pads', 'boost_stolen']], ['Speed', ['avg_speed', 'pct_supersonic', 'boost_supersonic', 'pct_slow', 'distance']]];

function stats(tab) {
  filters.tab = HEAD[tab] ? tab : 'overview';
  app.innerHTML = `<h1>${HEAD[filters.tab]}</h1><p class="muted">How you play compared with "them": the opponents in your own games.${SITE && lib.games.some(g => g.site) && lib.games.some(g => !g.site) ? ' This counts your 6mans games and the others you added. Pick "6mans matches" to see only those.' : ''}</p>
    <div class="row"><select id="f1" aria-label="Playlist">${options(playlistOptions(), filters.playlist)}</select>
    <select id="f2" aria-label="Range">${options([['0', 'All games'], ['20', 'Last 20 games'], ['50', 'Last 50 games'], ['100', 'Last 100 games']], filters.last)}</select></div>${SITE ? '<div id="six"></div>' : ''}<div id="mmr"></div><div id="body"></div>`;
  sixCard(lib.me);
  if (!SITE) import('./ranks.js').then(m => m.mmrCard($('#mmr'), lib.me, filters));
  const draw = () => {
    let gs = lib.games.filter(g => g.me && g.opp && g.duration > 60 && inList(g));
    if (+filters.last) gs = gs.slice(0, +filters.last);
    if (gs.length < 2) { $('#body').innerHTML = '<div class="card empty">Not enough games match these filters.</div>'; return; }
    const w = gs.filter(g => won(g)), l = gs.filter(g => won(g) === false), rate = w.length + l.length ? Math.round(100 * w.length / (w.length + l.length)) : 0;
    $('#body').onclick = e => {
      if (e.target.closest('a')) return;
      const k = e.target.closest('[data-k]'), p = e.target.closest('[data-pl]');
      if (k) toggle(k, perGame(gs, k.dataset.k));
      if (p) { filters.playlist = p.dataset.pl; $('#f1').value = p.dataset.pl; draw(); scrollTo(0, 0); }
    };
    ({ overview, trends, clutch: () => pressure($('#body'), lib.games.filter(g => g.team != null), gs) })[filters.tab]();

    function overview() {
      const good = gaps(gs, true);
      const form = gs.slice(0, 20).reverse(), fw = form.filter(g => won(g)).length;
      $('#body').innerHTML = `<div class="hero"><div class="ring" style="--p:${rate}"><b>${rate}%</b><span>win rate</span></div>
          <div><h2>You win ${rate >= 55 ? 'more than you lose' : rate <= 45 ? 'less than you lose' : 'about as often as you lose'}</h2><p>${w.length} wins and ${l.length} losses in ${gs.length} games. ${(s => `${s.comeback} comeback${s.comeback === 1 ? '' : 's'} and ${s.throw} throw${s.throw === 1 ? '' : 's'} from 3 or more goals.`)(swings(gs))}</p><p class="formline"><span>Last ${form.length} games, newest on the right: <b>${fw} won</b></span>${pips(form)}</p></div></div>
        <div class="grid two"><div class="card"><h3 class="good">What you do well</h3>${good.map(({ k }) => duel(gs, k)).join('') || '<p class="muted">Nothing stands out clearly in these games.</p>'}</div>${workOn(lib)}</div>
        <h2>You against them</h2><p class="muted">Numbers are for a five-minute game. "Better" and "Worse" only appear when the difference is bigger than normal ups and downs. Click any stat to see it game by game.</p>
        <div class="grid sets">${SETS.map(([t, ks]) => `<div class="card"><h3>${t}</h3>${ks.map(k => duel(gs, k)).join('')}</div>`).join('')}</div>${playlists()}`;
      if ($('.pl')) import('./rankcards.js').then(m => m.playlistRanks($('#body'), lib.me));
    }
    function trends() {
      $('#body').innerHTML = `<div class="card"><div class="row" style="margin-top:0"><b>Show</b><select id="f3" aria-label="Stat">${options(Object.keys(STATS).map(k => [k, STATS[k][0]]), filters.stat)}</select><span class="muted" id="what"></span></div>
        <div class="legend"><span><i style="background:var(--blue)"></i>You</span><span><i style="background:var(--orange)"></i>Them</span></div><div id="trend"></div><p class="muted" style="margin-bottom:0">Each point is the average of the ten games up to that date, so one odd game doesn't make it jump. Click a point to open the last of those matches.</p></div>`;
      const trend = () => {
        const k = filters.stat, t = [...gs].reverse(), start = Math.min(9, t.length - 1), roll = who => t.map((_, i) => i < start ? null : average(t.slice(Math.max(0, i - 9), i + 1), who, k)).slice(start);
        $('#what').textContent = (HELP[k] || '') + (STATS[k][2] < 0 ? ' Lower is better.' : '');
        const a = roll('me'), b = roll('opp'), n = a.length; if (!a.some(v => v != null)) { $('#trend').innerHTML = '<p class="muted">None of these games recorded this stat.</p>'; return; }
        lineChart($('#trend'), [{ name: 'You', color: 'var(--blue)', values: a }, { name: 'Them', color: 'var(--orange)', values: b }], { format: v => fmt(k, v, 1), labels: i => `Up to ${when(t[i + start].epoch)}`, pick: i => { location.hash = `#/replay/${t[i + start].id}/results`; }, xticks: n > 2 ? [0, Math.floor(n / 2), n - 1].map(i => [i, day(t[i + start].epoch)]) : [] });
      };
      bind('stat', '#f3', trend); trend();
    }
    function playlists() {
      const by = {}; gs.forEach(g => (by[g.playlist] ||= []).push(g));
      if (Object.keys(by).length < 2) return '';
      return `<h2>By playlist</h2><div class="grid two">${Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([p, x]) => { const d = x.filter(g => won(g) != null), y = d.filter(won).length, r = d.length ? Math.round(100 * y / d.length) : 0; return `<div class="card pl" data-pl="${esc(p)}" role="button" tabindex="0" data-tip="Click to see only ${esc(p)}"><div class="dh"><h3>${esc(p)}</h3><span class="muted">${x.length} game${x.length === 1 ? '' : 's'}</span></div><div class="rate"><b>${r}%</b><i><u style="width:${r}%"></u></i><span>${y} won, ${d.length - y} lost</span></div><div class="mini">${['goals', 'assists', 'saves', 'shots'].map(k => `<span><b>${fmt(k, average(x, 'me', k), 1)}</b>${STATS[k][0]}</span>`).join('')}</div></div>`; }).join('')}</div><p class="muted">Goals, assists, saves and shots are for a five-minute game. Click a playlist to see your stats for just that one.</p>`;
    }
  };
  bind('playlist', '#f1', draw); bind('last', '#f2', draw); draw();
}

document.addEventListener('newgames', () => { lib = null; });   // read the list again next time
async function route() {
  const mine = ++token;
  cleanup?.(); cleanup = null; app.onclick = null;
  const [, page = '', id, at] = location.hash.split('/');
  document.body.classList.toggle('faint', page === 'board' || page === 'players'); // text sits right on the moving background there
  document.body.classList.toggle('fit', page === 'live' && !SITE); // the live screen fits the window, whatever its size
  scrollTo(0, 0); app.classList.remove('enter');
  try {
    if (SITE && !entered) { const beta = await import('./beta.js'); try { await get('/api/status'); beta.leaveLine(); } catch (e) { if (e.status !== 403 || SITE.example) throw e; example(); await get('/api/status'); await beta.exampleLine(app); } entered = true; document.body.classList.remove('waiting'); import('./rankcards.js').then(m => m.rankNames(app)); import('./qnote.js'); if (mine !== token) return; } // anyone who hasn't joined the beta gets the example games
    sections(page, id, at);
    if (SITE?.example && (page === 'join' || page === 'live')) { await (await import('./beta.js')).offer(app, page === 'live'); return; }
    if (SITE && page === 'live') { getCoach(app, id === 'add'); return; }
    if (SITE?.example && page === 'replay' && !id?.startsWith('EEEE')) { await (await import('./beta.js')).offer(app); return; } // a link someone sent them: real games need the beta
    if (page === 'how') { await howPage(app, id, () => mine === token); return; }
    if (!lib) await loadLibrary(loadingBar(app, 'Loading your matches'));
    if (page === 'replay' && id?.startsWith('live-')) await livePage(app, id, lib.me, () => mine === token, async () => { await loadLibrary(); location.hash = '#/'; });
    else if (page === 'replay') {
      const c = await renderReplay(app, id, lib.me, () => mine === token, loadLibrary, at);
      if (mine === token) cleanup = c; else c?.();
    } else if (page === 'groups') await (id ? groupPage(app, id, lib.me, () => mine === token) : groupList(app));
    else if (page === 'live') { cleanup = liveScreen(app, lib, loadLibrary); if (!SITE) import('./ranks.js').then(m => m.lobbyCard($('#l-lobby'), lib.me)); }
    else if (page === 'board' && SITE) await boardPage(app, lib.me, () => mine === token);
    else if (page === 'coach') { await insightsPage(app, lib, id, at, () => mine === token); if (mine !== token) return; }
    else if (page === 'sessions') { sessionPage(app, lib, id); if (!SITE) import('./ranks.js').then(m => mine === token && m.sessionRanks(app, sessions(lib.games.filter(g => g.team != null)), lib.me, id)); }
    else if (page === 'players' && id) playerPage(app, lib, decodeURIComponent(id), q => { Object.assign(filters, { q, playlist: '', result: '' }); location.hash = '#/'; }), SITE ? (sixCard(decodeURIComponent(id)), import('./rankcards.js').then(m => m.playerRank(app, decodeURIComponent(id)))) : Promise.all([import('./ranks.js'), import('./notes.js')]).then(async ([r, n]) => { await n.playerNote(app, decodeURIComponent(id)); r.playerRank(app, decodeURIComponent(id)); });
    else if (page === 'players') await peoplePage(app, lib, () => mine === token, await (await import('./rankcards.js')).cardRanks());
    else if (page === 'stats') stats(id);
    else library();
    if (mine === token) { app.classList.add('enter'); setTimeout(() => { if (mine === token) app.classList.remove('enter'); }, 900); }
  } catch (e) {
    if (mine !== token) return;
    app.innerHTML = `<div class="card empty">${SITE && e.status === 401 ? `<h1>Sign in to see replays and stats</h1><p>Sign in to look around with example games.</p><a class="btn" href="/auth/login?lab=1">Sign in with Discord</a>` : SITE && e.status === 403 ? `<h1>You don't have access any more</h1><p>${esc(e.message)}</p><a class="btn" href="/">Back to 6Mans</a>` : esc(e.message)}</div>`;
    if (SITE && e.status === 401 && location.hash.length > 2) try { sessionStorage.setItem('back', location.hash); } catch {} // signing in comes back to this page
  }
}

let count = null, entered = false;
async function poll() {
  if (SITE && !entered) { setTimeout(poll, 300); return; }
  let wait = 5000;
  try {
    const s = await (await get('/api/status')).json();
    if (SITE && s.name) { const w = $('#who'); w.hidden = false; w.href = `/player/${s.id}`; w.innerHTML = `${face({ people: { [s.id]: [s.name, s.avatar] } }, s.id)}<b>${esc(s.name)}</b>`; const out = $('#out'); out.hidden = false; out.onclick = async () => { await fetch('/auth/logout', { method: 'POST', headers: { 'X-Portal': '1' } }); location.href = '/'; }; }
    $('#status').textContent = SITE ? s.busy ? 'Reading a new game' : '' : s.busy ? `Reading replays: ${s.done} of ${s.total}` : s.live?.score ? `Recording live: ${s.live.score.join(' - ')}` : s.live ? 'Connected to Rocket League' : '';
    if (!SITE) $('#reading').hidden = !s.busy; if (s.busy && !SITE) { wait = 1000; $('#reading u').style.width = `${100 * s.done / Math.max(1, s.total)}%`; }
    if (count !== null && s.count + s.failed !== count) {
      forgetBoard(); await loadLibrary();
      // Redraw lists only, and never while a filter is being typed into.
      if (!/^#\/(replay|live)/.test(location.hash) && !app.contains(document.activeElement)) { const y = scrollY; await route(); scrollTo(0, y); }
    }
    count = s.count + s.failed;
  } catch { $('#status').textContent = !SITE ? 'The app has stopped. Run start.bat to reconnect.' : lib ? "Can't reach the site. Trying again." : ''; }
  setTimeout(poll, SITE ? 30000 : wait);
}

async function upload(files) {
  for (const f of files) if (f.name.toLowerCase().endsWith('.replay')) {
    $('#status').textContent = `Adding ${f.name}`;
    const r = await post(`/api/upload?name=${encodeURIComponent(f.name)}`, f);
    if (!r.ok) $('#status').textContent = `Could not add ${f.name}`;
  }
}
if (!SITE) $('#file').onchange = e => { upload([...e.target.files]); e.target.value = ''; };
let depth = 0;
addEventListener('dragenter', e => { if (!SITE && e.dataTransfer?.types.includes('Files')) { depth++; $('#drop').hidden = false; } });
addEventListener('dragleave', () => { if (depth && !--depth) $('#drop').hidden = true; });
addEventListener('dragover', e => { if (!SITE) e.preventDefault(); });
addEventListener('drop', e => { if (SITE) return; e.preventDefault(); depth = 0; $('#drop').hidden = true; upload([...e.dataTransfer.files]); });
if (!SITE) $('#me').onchange = async e => { await send('settings', { me: e.target.value }); await loadLibrary(); route(); };
sortable(app);
// Anything that acts like a button also works from the keyboard.
app.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); } });
addEventListener('hashchange', route);
route().then(poll).then(() => { // get the 3D engine once the page is up, so the first replay opens faster
  if (!navigator.connection?.saveData) (window.requestIdleCallback || setTimeout)(() => import('./viewer.js').catch(() => {}), { timeout: 4000 });
});

/* Header menus: open by click, tap, Enter or hover. Escape, a tap elsewhere or picking a page closes them. */
document.addEventListener("click", e => {
  const b = e.target.closest(".menubtn"), mine = b && b.parentElement, picked = e.target.closest(".menu .sub a");
  document.querySelectorAll(".menu").forEach(m => { const open = m === mine && !m.classList.contains("open"); m.classList.toggle("open", open); m.firstElementChild.setAttribute("aria-expanded", open); });
  if (picked) { const m = picked.closest(".menu"); m.classList.add("shut"); m.addEventListener("pointerleave", () => m.classList.remove("shut"), { once: true }); }
});
document.addEventListener("keydown", e => { const m = e.key === "Escape" && document.querySelector(".menu.open"); if (m) { m.classList.remove("open"); m.firstElementChild.setAttribute("aria-expanded", false); m.firstElementChild.focus(); } });
document.addEventListener("focusin", e => document.querySelectorAll(".menu.open").forEach(m => { if (!m.contains(e.target)) { m.classList.remove("open"); m.firstElementChild.setAttribute("aria-expanded", false); } }));
if (!SITE) { import('./epic.js').then(m => m.epicWarning()); import('./notes.js').then(m => m.noteAlert()); }
