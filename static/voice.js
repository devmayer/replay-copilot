// The voice coach: plays one short recording of yours at a time while you play. A line you haven't recorded stays silent.
import { $, esc, get, post } from './util.js';

const KEY = 'voice-coach';
/** Each line: when it's played, and the script for each way to say it. */
export const LINES = {
  start: ['Kickoff', ['Here we go. Play your game.', "Let's go. Good first touch.", 'New game. Keep it simple.']],
  empty: ['You keep running out of boost', ["You're running dry. Take the small pads.", 'No boost. Small pads on the way back.', 'Save a little boost. Stop at twenty.']],
  touch: ['You have not touched the ball for a while', ['Find your way back into the play.', 'Get behind the ball and be ready.', "You've been out of it. Rotate back in."]],
  slow: ['You are driving slowly', ['Pick up the pace. Flip for speed.', 'Keep moving. Wide turns.']],
  full: ['You are sitting on a full tank', ['Full tank. Use it.', "You've got boost. Go challenge."]],
  demos: ['You keep getting demoed', ["They're hunting you. Jump when they come.", 'Watch for the bump. Look around.']],
  mygoal: ['You score', ['Great goal.', "That's you. Lovely finish.", 'Clean. Do it again.']],
  ourgoal: ['A teammate scores', ['Good goal. Stay switched on.', 'Nice one, team.', "That's how you do it."]],
  conceded: ['They score', ['Shake it off. Next kickoff.', "It's fine. Reset and breathe.", 'Forget that one. Plenty of time.']],
  dry: ['They score while you had no boost', ['You had no boost there. Pads before you go back.', 'Empty tank on that one. Top up earlier.', 'Grab pads on your way back next time.']],
  save: ['You make a save', ['Great save.', 'Big save. Now clear it out.', 'Nice stop.']],
  epic: ['You make an epic save', ['What a save!', 'Unreal save.']],
  push: ['One minute left and you are not ahead', ['One minute left. Throw everything at it.', 'Last minute. Go get that goal.']],
  minute: ['One minute left and you are ahead', ['One minute left. Stay calm.', 'Last minute. No silly dives.']],
  overtime: ['Overtime', ['Overtime. Be patient, one chance is enough.', 'Next goal wins. Take the safe play.']],
  win: ['You win', ['Good win. Well played.', "That's the win. Nice work.", 'Get in. On to the next one.']],
  loss: ['You lose', ['Tough one. Water, then go again.', 'Unlucky. One thing to fix, then next game.', 'Close that one out. Fresh start next game.']],
};
const FIRST = new Set(['overtime', 'win', 'loss', 'epic']), PACE = { quiet: 40, normal: 20, chatty: 9 };
const S = { on: false, volume: .9, pace: 'normal', off: [] }; try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* storage can be blocked */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* not kept */ } };
let clips = new Set(), sound = null, last = 0, turn = {}, playing = null; const said = {}, loaded = new Map();
const context = () => { sound ||= new AudioContext(); if (sound.state === 'suspended') sound.resume(); return sound; };
export async function loadClips() { try { clips = new Set((await (await get('/api/voice')).json()).clips); } catch { clips = new Set(); } }

/** Where the talking starts, and how much louder or quieter it must be to match the other lines. */
export function trim(buffer) {
  const d = buffer.getChannelData(0), W = Math.max(1, Math.round(buffer.sampleRate * .02)), rms = []; let peak = 1e-6;
  for (let i = 0; i + W <= d.length; i += W) { let s = 0; for (let k = i; k < i + W; k++) { s += d[k] * d[k]; peak = Math.max(peak, Math.abs(d[k])); } rms.push(Math.sqrt(s / W)); }
  const top = [...rms].sort((a, b) => b - a).slice(0, Math.ceil(rms.length / 5)), loud = top.reduce((a, b) => a + b, 0) / (top.length || 1) || 1e-6;
  return { from: Math.max(0, rms.findIndex(v => v > loud * .12) * .02 - .08), gain: Math.min(4, .1 / loud, .95 / peak) };
}
async function clip(name) {
  if (!loaded.has(name)) loaded.set(name, get(`/api/voice/${name}`).then(r => r.arrayBuffer()).then(b => context().decodeAudioData(b)).then(buffer => ({ buffer, ...trim(buffer) })));
  const c = context(), src = c.createBufferSource(), gain = c.createGain(); const c2 = await loaded.get(name); src.buffer = c2.buffer; gain.gain.value = S.volume * c2.gain; src.connect(gain).connect(c.destination); playing = src; src.start(0, c2.from);
}
export const hush = () => { try { playing?.stop(); } catch { /* already over */ } };
function utter(k, i) { hush(); clip(`${k}-${i}`).catch(() => {}); }
/** Plays a line unless it's off, not recorded, too soon after the last one, or was played recently. Returns whether it played. */
const mine = k => LINES[k][1].map((_, i) => i).filter(i => clips.has(`${k}-${i}`));
export function say(k, now = Date.now()) {
  if (!S.on || S.off.includes(k) || !LINES[k]) return false;
  const gap = PACE[S.pace] * 1000; if (!FIRST.has(k) && (now - last < gap || now - (said[k] ?? -1e9) < gap * 3)) return false;
  const from = mine(k); if (!from.length) return false;
  turn[k] = ((turn[k] ?? -1) + 1) % from.length; // the ways to say it take turns
  last = said[k] = now; utter(k, from[turn[k]]); return true;
}

/** Turns what the live screen gets into lines. Call it with every update. */
export function listener() {
  let id = null, seen = new Set(), was = null;
  return (b, meId, warning) => {
    const mark = x => `${x.k}|${x.p}|${x.v}|${x.clock}|${x.label}`, me = b.players.find(p => p.id === meId), fresh = b.log.filter(x => !seen.has(mark(x)));
    if (b.id !== id) { id = b.id; seen = new Set(b.log.map(mark)); was = { over: b.over, clock: b.clock, playing: b.playing, begun: b.played > 5 }; return; }
    fresh.forEach(x => seen.add(mark(x))); if (!me) return;
    if (b.over && !was.over) { const d = b.score[me.team] - b.score[1 - me.team]; if (d) say(d > 0 ? 'win' : 'loss'); }
    else if (!b.over) {
      if (b.clock[1] && !was.clock[1]) say('overtime');
      for (const x of fresh) {
        const who = b.players.find(p => p.id === x.p);
        if (x.k === 'goal' && who) { const had = b.against.at(-1)?.you?.[meId]; say(who.id === meId ? 'mygoal' : who.team === me.team ? 'ourgoal' : had && had.boost < 5 ? 'dry' : 'conceded'); }
        else if (x.k === 'save' && x.p === meId) say(/epic/i.test(x.label) ? 'epic' : 'save');
      }
      if (b.playing && !was.playing && !was.begun) { say('start'); was.begun = true; }
      if (!b.clock[1] && b.clock[0] <= 60 && was.clock[0] > 60 && b.clock[0] > 50) say(b.score[me.team] > b.score[1 - me.team] ? 'minute' : 'push');
      if (warning) say(warning);
    }
    was = { over: b.over, clock: b.clock, playing: b.playing, begun: was.begun };
  };
}

/** What you see until you ask for it. The caller adds the button and closes the card. */
export const PITCH = `<div class="card voicecard hire"><h3>Voice coach</h3><p>A voice in your ear that's very interested in your boost. Never played a match, never whiffed one either.</p><p class="muted">It says short spoken lines during your matches, like "No boost. Small pads on the way back." It's off unless you hire it, and you can fire it at any time.</p>`;
/** The on/off switch and the recorder. */
export function voiceCard(box) {
  let open = false, rec = null; const wait = () => { rec?.stop(); };
  const draw = () => {
    if (!S.on) { box.innerHTML = `${PITCH}<div class="row"><button data-v="on" class="main">Hire the coach</button></div></div>`; return; }
    const all = Object.values(LINES).reduce((n, l) => n + l[1].length, 0);
    box.innerHTML = `<div class="card voicecard"><div class="dh"><h3>Voice coach: hired</h3><button data-v="on">Fire the coach</button></div><p class="muted">${clips.size ? `Plays one of your recordings at the right moment while you play. ${clips.size} of ${all} lines recorded; the rest stay silent.` : 'Record short lines in your own voice, and the coach plays one at the right moment while you play. Nothing is recorded yet, so it stays silent.'}</p>
      <div class="row"><label>How often <select data-v="pace">${[['quiet', 'Rarely'], ['normal', 'Now and then'], ['chatty', 'Often']].map(([v, t]) => `<option value="${v}"${S.pace === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Volume <input type="range" data-v="volume" min="0.1" max="1" step="0.1" value="${S.volume}"></label><button data-v="lines">${open ? 'Hide the lines' : 'Record your lines'}</button></div><p class="bad" role="status"></p>
      ${open ? `<div class="vlines">${Object.entries(LINES).map(([k, [when, ways]]) => `<div class="vline"><label class="opt"><input type="checkbox" data-line="${k}"${S.off.includes(k) ? '' : ' checked'}> <b>${when}</b></label>${ways.map((t, i) => { const n = `${k}-${i}`, has = clips.has(n); return `<div><span>${esc(t)}${has ? ' <span class="tag gold">Recorded</span>' : ''}</span>${has ? `<button data-hear="${n}">Play</button>` : ''}<button data-rec="${n}">${has ? 'Record again' : 'Record'}</button>${has ? `<button data-del="${n}">Remove</button>` : ''}</div>`; }).join('')}</div>`).join('')}</div>` : ''}</div>`;
  };
  const tell = t => { $('[role=status]', box).textContent = t; };
  box.onchange = e => { const v = e.target.dataset.v, l = e.target.dataset.line; if (l) S.off = e.target.checked ? S.off.filter(x => x !== l) : [...S.off, l]; else if (v) S[v] = v === 'volume' ? +e.target.value : e.target.value; keep(); };
  box.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const { v, hear, rec: r, del } = b.dataset; e.stopPropagation(); context();
    if (v === 'on') { S.on = !S.on; keep(); if (!S.on) hush(); draw(); }
    if (v === 'lines') { open = !open; draw(); }
    if (hear) { const [k, i] = hear.split('-'); utter(k, +i); }
    if (del) { await post(`/api/voice/${del}`, new Blob([])); clips.delete(del); loaded.delete(del); draw(); }
    if (r) {
      if (rec) return wait();
      let mic; try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return tell("The browser didn't allow the microphone. Allow it in the address bar and try again."); }
      const parts = []; rec = new MediaRecorder(mic); b.textContent = 'Stop'; b.classList.add('main'); rec.ondataavailable = x => parts.push(x.data); const limit = setTimeout(wait, 8000);
      rec.onstop = async () => { clearTimeout(limit); mic.getTracks().forEach(t => t.stop()); rec = null; const x = await post(`/api/voice/${r}`, new Blob(parts)); if (x.ok) { clips.add(r); loaded.delete(r); draw(); utter(r.split('-')[0], +r.split('-')[1]); } else tell("That recording couldn't be saved."); }; rec.start();
    }
  };
  draw(); loadClips().then(() => { if (box.isConnected) draw(); });
}
