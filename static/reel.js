// Highlights: plays a match's goals, big saves and best hits one after another in the 3D view.
import { esc } from './util.js';

const BEFORE = 5, AFTER = 1.6;
export function clips(r) {
  const name = id => r.players.find(p => p.id === id)?.name || 'Someone', out = r.events.filter(e => e.k === 'goal').map(e => ({ at: e.rt, who: e.p, say: `Goal by ${name(e.p)}`, more: `${Math.round(e.speed * .036)} km/h, ${e.score.join(' - ')}` }));
  const add = c => { if (!out.some(o => Math.abs(o.at - c.at) < 6)) out.push(c); };
  (r.shots || []).filter(s => s.by && s.xg >= .4).sort((a, b) => b.xg - a.xg).slice(0, 4).forEach(s => add({ at: s.rt + .5, who: s.by, say: `Big save by ${name(s.by)}`, more: `about ${Math.round(s.xg * 100)}% to go in` }));
  (r.hits || []).filter(h => h[2] >= 40).sort((a, b) => b[2] - a[2]).slice(0, 3).forEach(h => add({ at: h[1], who: h[0], say: `Great hit by ${name(h[0])}`, more: `+${h[2]}% threat` }));
  return out.sort((a, b) => a.at - b.at);
}
/** Returns { start, stop }. It ends by itself if someone moves the slider away or leaves. */
export function reel(box, viewer, r, order, changed) {
  const list = clips(r); let i = -1, timer = 0, cap = null, last = 0;
  const stop = () => { clearInterval(timer); timer = 0; cap?.remove(); cap = null; changed(false); };
  const go = n => {
    if (n >= list.length) { viewer.play(false); return stop(); }
    i = n; const c = list[i]; viewer.camera(String(order.indexOf(c.who))); viewer.seek(last = Math.max(0, c.at - BEFORE), true);
    cap.innerHTML = `<small>Highlight ${i + 1} of ${list.length}</small><b>${esc(c.say)}</b><span>${esc(c.more)}</span><button data-next>${i + 1 < list.length ? 'Next' : 'Finish'}</button><button data-stop>Stop</button>`;
  };
  return { count: list.length, stop, start() {
    if (timer) return stop(); if (!list.length) return;
    cap = document.createElement('div'); cap.className = 'reelcap'; box.append(cap); changed(true);
    cap.onclick = e => { if (e.target.closest('[data-next]')) go(i + 1); if (e.target.closest('[data-stop]')) stop(); };
    go(0);
    timer = setInterval(() => { const t = viewer.time, c = list[i]; if (!box.isConnected || t < last - 1.5 || t > c.at + AFTER + 8) return stop(); last = Math.max(last, t); if (t > c.at + AFTER) go(i + 1); }, 150);
  } };
}
