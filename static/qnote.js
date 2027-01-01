// On 6mans and in the app: a small note in Replay Copilot's menu when a queue is filling up or your match is ready, so nobody misses one.
import { esc } from './util.js';

const box = document.querySelector('#qnote'), title = () => document.title.replace(/^Match found! /, '');
let hidden = null, end = 0, began = 0, skew = 0, base = '', busy = false, again = false;
const DOING = { ready: 'Waiting for the others', live: 'In play' };

function draw(d) {
  const m = d.match, mine = d.queues.find(q => q.mine), q = mine || d.queues.filter(x => x.n).sort((a, b) => b.n / b.size - a.n / a.size)[0], found = m?.phase === 'ready' && !m.ready;
  if (hidden && !d.queues.some(x => x.id === hidden && x.n)) hidden = null;   // it emptied, so the next time counts as news
  end = found && m.deadline || 0; began = m?.phase === 'live' && m.since || 0; skew = d.now - Date.now() / 1000;
  const was = box.dataset.say || '', put = (cls, to, head, text, shut) => {
    if (was === cls + to + text) return; box.dataset.say = cls + to + text; box.className = cls; box.hidden = false;
    box.innerHTML = `<a href="${base}${to}"${base ? ' target="_blank" rel="noopener"' : ''}><i aria-hidden="true"></i><b>${esc(head)}</b><span>${esc(text)}</span><time></time></a>${shut ? '<button type="button" aria-label="Hide this">&times;</button>' : ''}`;
    if (shut) box.querySelector('button').onclick = () => { hidden = shut; box.hidden = true; box.dataset.say = ''; };
  };
  if (found) put('found', '/', 'Match found!', 'Ready up');
  else if (m) put('on', `/match/${m.id}`, `Match #${m.id}`, DOING[m.phase] || 'Needs you');
  else if (q && (mine || q.id !== hidden)) put(mine ? 'on' : '', '/', q.name, mine ? `You're in, ${q.n}/${q.size}` : `${q.n}/${q.size} in queue`, mine ? 0 : q.id);
  else { box.hidden = true; box.dataset.say = ''; }
  tick();
}
/** Counts down to the end of the ready check, and says so in the tab's name. In a match, it counts up. */
function tick() {
  const now = Date.now() / 1000 + skew, left = Math.max(0, Math.round(end ? end - now : now - began)), t = box.querySelector('time');
  if (t) t.textContent = end || began ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '';
  const name = title(); document.title = end && Math.floor(Date.now() / 1000) % 2 ? `Match found! ${name}` : name;
}
async function look() {
  if (busy) { again = true; return; }
  busy = true; try { const r = await fetch('/api/waiting'); if (r.ok) draw(await r.json()); } catch { /* the next change asks again */ }
  busy = false; if (again) { again = false; look(); }
}
if (box) setInterval(() => { if (end || began) tick(); }, 1000);
if (box && document.querySelector('#who')) new EventSource('/api/events').onmessage = look;
/** In the app, which does the listening itself. Links open 6mans.com in the browser. */
export function listen() {
  const see = async () => { try { const r = await fetch('/api/waiting'); if (!r.ok) return; const d = await r.json(); base = d.url; draw(d); } catch { box.hidden = true; box.dataset.say = ''; end = began = 0; } };
  see(); setInterval(see, 1500);
}
