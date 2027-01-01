// In Replay Copilot: pick from your recent matches, after an optional Epic sign-in. What to know comes before the sign-in.
import { esc, get, send } from './util.js';
import { EPIC } from './epicmark.js';

const at = s => new Date(s * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const PLACE = { site: '6mans.com', ball: 'ballchasing' };

const intro = s => `<h3>Get your recent replays from Epic</h3>${s.warned ? '<p class="bad" role="alert">Rocket League sent a warning about your account, so this was turned off and you were signed out. Open the game and read any message there before you use it again.</p>' : ''}
  <p>The app fetches your last 20 replays directly from Epic, even ones you never saved. <b>You pick what uploads to 6mans.com and ballchasing.</b></p>
  <p class="muted">You don't need this. Replays you save in the game are still sent without it.</p><button data-read>${EPIC}Before you connect</button>`;

const risk = `<h3>${EPIC}Before you connect Epic</h3>
  <p>This is unofficial and not supported. The code was taken from open-source GitHub repos, and ours is going to be published as open source too if anyone would like to look.</p>
  <details><summary>What the app does with your sign-in</summary><p>You sign in on Epic's own website, so the app never sees your password. The sign-in is saved encrypted on this PC, locked to your Windows account, and never sent to 6mans.com. The app only asks for your match history, only when you press a button, and never while Rocket League is open. Disconnect removes it from this PC.</p></details>
  <label class="row"><input type="checkbox" data-ok> I understand this is unofficial and not supported</label>
  <div class="row"><button class="main" data-connect disabled>${EPIC}Connect Epic</button><button data-back>Cancel</button></div>`;

const code = s => `<h3>${EPIC}Sign in to Epic</h3><p>Open Epic's page, check it names the right account, and press <b>Confirm</b>.</p>
  <p class="muted">Use the Epic account you play Rocket League on, or the one linked to it. The page may say Rocket League is asking.</p>
  <div class="row"><a class="btn main" href="${esc(s.code.page)}" target="_blank" rel="noopener noreferrer">${EPIC}Open Epic's page</a><button data-do="cancel">Cancel</button></div><p class="muted" role="status">Waiting for you to approve it.</p>`;

/** One line until it's asked for: nobody needs the whole list in the way all the time. */
const folded = `<div class="dh"><h3>${EPIC}Your recent matches from Epic</h3><span class="row"><button data-open>Pick matches to upload</button><button data-hide>Hide this</button></span></div>`;
const joined = `<p>${EPIC}Epic is connected. There's nothing to pick now: your recent matches will be one click away on the main page.</p><button data-do="off">Disconnect Epic</button>`;

const sentTo = m => Object.entries(m.sent).map(([w, x]) => `<span class="light ${x.state === 'sent' ? 'ok' : 'warn'}">${x.state === 'sent' ? `On ${PLACE[w]}` : `${PLACE[w]}: ${esc(x.text)}`}</span>`).join('');
const row = (m, on) => `<label class="prow${m.ready ? '' : ' off'}"><input type="checkbox" data-id="${esc(m.id)}"${on ? ' checked' : ''}${m.ready ? '' : ' disabled'}>
  <span><b>${esc(m.mode)}</b> <span class="muted">${esc(m.map)}</span></span><span class="num">${m.won === null ? '' : m.won ? 'Win ' : 'Loss '}${m.score.join('–')}</span><span class="muted">${esc(m.line)}</span><span class="muted">${at(m.at)}</span>
  <span>${m.ready ? sentTo(m) : '<span class="muted">No replay yet</span>'}</span></label>`;

export function pickerCard(box) {
  let last = null, reading = false, open = false, drawn = '', to = null, wrong = ''; const ticked = new Set();
  const act = (say, more = {}) => async () => { wrong = ''; try { last = await send('picker', { do: say, ...more }); } catch (x) { wrong = x.message; } drawn = ''; draw(); };

  function matches(s, places) {
    const rows = s.matches, can = rows.filter(m => m.ready), wait = s.busy || s.playing;
    for (const id of ticked) if (!can.some(m => m.id === id)) ticked.delete(id);
    to = to || new Set(places);
    for (const w of to) if (!places.includes(w)) to.delete(w);
    const off = x => x ? ' disabled' : '', fresh = can.filter(m => [...to].some(w => m.sent[w]?.state !== 'sent'));
    return `<div class="dh"><h3>Get your recent replays from Epic</h3><span class="row"><button data-shut>Fold this away</button><button data-do="off">Disconnect Epic</button></span></div>
      ${s.playing ? '<p class="muted">Close Rocket League to use this. Asking while it\'s open could kick you out of a match.</p>' : '<p>These come directly from Epic: your last 20 matches, even ones you never saved. <b>You pick what uploads, and where.</b></p>'}
      ${places.length ? `<div class="row"><span>Send to</span>${places.map(w => `<label><input type="checkbox" data-to="${w}"${to.has(w) ? ' checked' : ''}> ${PLACE[w]}</label>`).join('')}</div><p class="muted">Who can see them follows what you picked above for each place.</p>`
      : `<p>There's nowhere to send them yet. Press <b>Setup</b> at the top to connect 6mans.com or ballchasing.</p>`}
      <div class="row"><button class="${ticked.size ? '' : 'main'}" data-import${off(wait || !to.size || s.listed && rows.length && !fresh.length)}>Upload all new ones</button>
        <button data-do="look"${off(wait)}>${rows.length ? 'Refresh the list' : 'Pick which ones'}</button></div>
      ${rows.length ? `<div class="plist">${rows.map(m => row(m, ticked.has(m.id))).join('')}</div>
        <div class="row"><button class="${ticked.size ? 'main' : ''}" data-send${off(wait || !ticked.size || !to.size)}>Send ${ticked.size || ''} ticked</button><button data-all${off(wait)}>${ticked.size === can.length ? 'Untick all' : 'Tick all'}</button></div>` : ''}`;
  }

  function draw() {
    const s = last; if (!s) return;
    const say = `${s.busy ? '<progress></progress>' : ''}${s.busy || !s.on || open || document.body.dataset.step ? `<p role="status">${esc(s.say)}</p>` : ''}${wrong || s.bad ? `<p class="bad" role="alert">${esc(wrong || s.bad)}</p>` : ''}`;
    const step = document.body.dataset.step, hide = !step && !s.code && !s.busy && (s.on ? !open && localStorage.getItem('no-epic-card') : !s.warned && !reading);
    const html = hide ? '' : s.code ? code(s) + say : s.on ? (step ? joined : open ? matches(s, s.places) : folded) + say : (reading || step && !s.warned ? risk : intro(s)) + say;
    if (html === drawn && !!html === !!box.innerHTML) return; drawn = html;
    if (hide) { box.innerHTML = ''; return; }
    const list = box.querySelector('.plist')?.scrollTop || 0, held = document.activeElement?.dataset?.id;
    box.innerHTML = `<div class="card setup picker${s.on && !step && !open ? ' one' : ''}">${html}</div>`;
    const all = (k, f) => box.querySelectorAll(k).forEach(f), on = (k, f) => all(k, b => b.onclick = () => { b.disabled = true; f(); });
    if (box.querySelector('.plist')) box.querySelector('.plist').scrollTop = list;
    if (held) box.querySelector(`[data-id="${held}"]`)?.focus({ preventScroll: true });
    on('[data-open]', () => { open = true; draw(); }); on('[data-shut]', () => { open = false; draw(); }); on('[data-hide]', () => { localStorage.setItem('no-epic-card', '1'); draw(); });
    on('[data-read]', () => { reading = true; draw(); }); on('[data-back]', () => { reading = false; wrong = ''; draw(); });
    all('[data-ok]', b => b.onchange = () => { box.querySelector('[data-connect]').disabled = !b.checked; });
    on('[data-connect]', () => { if (box.querySelector('[data-ok]').checked) act('connect', { accepted: true })().then(() => { if (!wrong) reading = false; }); });
    all('[data-do]', b => b.onclick = () => { b.disabled = true; act(b.dataset.do)(); });
    all('[data-id]', b => b.onchange = () => { ticked[b.checked ? 'add' : 'delete'](b.dataset.id); draw(); });
    all('[data-to]', b => b.onchange = () => { to[b.checked ? 'add' : 'delete'](b.dataset.to); draw(); });
    on('[data-all]', () => { const can = s.matches.filter(m => m.ready), full = ticked.size === can.length; ticked.clear(); if (!full) can.forEach(m => ticked.add(m.id)); draw(); });
    on('[data-import]', act('all', { to: [...to || []] }));
    on('[data-send]', () => act('send', { ids: [...ticked], to: [...to] })().then(() => { if (!wrong) { ticked.clear(); draw(); } }));
  }
  const look = async () => { try { last = await (await get('/api/picker')).json(); draw(); } catch { /* the app was closed: the light at the top says so */ } };
  addEventListener('setup-step', draw); look(); setInterval(look, 2000);
}
