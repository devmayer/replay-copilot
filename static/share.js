// A picture of one session to post: record, run, totals and the stat that stood out. Drawn here, nothing is uploaded.
import { $, won } from './util.js';

const W = 1080, H = 1240, C = { good: '#39d98a', bad: '#ff8792', ink: '#f1f3f8', soft: '#bcc1d2', blue: '#4db2ff', orange: '#ff9f43' };
/** o: { name, ses (oldest first), run, note } */
export function draw(o) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), big = getComputedStyle(document.documentElement).getPropertyValue('--display') || 'Bahnschrift, "Arial Narrow", sans-serif', plain = 'Inter, "Segoe UI", system-ui, sans-serif';
  const say = (t, x, y, size, color = C.ink, align = 'left', font = plain, weight = 600, max) => { c.font = `${weight} ${size}px ${font}`; c.fillStyle = color; c.textAlign = align; c.fillText(t, x, y, max); return c.measureText(t).width; };
  c.fillStyle = '#16181d'; c.fillRect(0, 0, W, H);
  for (const [x, y, col] of [[0, 0, '#1d5b8f'], [W, H, '#8a4d17']]) { const g = c.createRadialGradient(x, y, 0, x, y, 820); g.addColorStop(0, col); g.addColorStop(1, `${col}00`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  const gs = o.ses, w = gs.filter(won).length, l = gs.filter(g => won(g) === false).length, sum = k => gs.reduce((a, g) => a + (g.me?.[k] || 0), 0), first = new Date(gs[0].epoch * 1000), min = Math.round((gs.at(-1).epoch + gs.at(-1).duration - gs[0].epoch) / 60);
  say(o.name, 64, 104, 46, C.ink, 'left', plain, 700, 620); say(`${first.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${first.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, ${min >= 60 ? `${Math.floor(min / 60)} h ` : ''}${min % 60} min`, 64, 152, 30, C.soft, 'left', plain, 500);
  say([...new Set(gs.map(g => `${g.size}v${g.size}`))].join(', '), W - 64, 104, 34, C.soft, 'right');
  c.save(); c.translate(64, 370); c.transform(1, 0, -.18, 1, 0, 0); let x = say(String(w), 0, 0, 220, C.good, 'left', big, 700); x += say('–', x + 14, 0, 220, C.soft, 'left', big, 700) + 28; say(String(l), x, 0, 220, C.bad, 'left', big, 700); c.restore();
  if (w + l) { say(`${Math.round(100 * w / (w + l))}%`, W - 64, 310, 92, C.ink, 'right', plain, 700); say('WIN RATE', W - 64, 360, 28, C.soft, 'right'); }
  let at = 0; const pts = [0, ...gs.map(g => at += won(g) == null ? 0 : won(g) ? 1 : -1)], hi = Math.max(...pts, 1), lo = Math.min(...pts, -1), px = i => 74 + i * (W - 148) / (pts.length - 1), py = v => 630 - (v - lo) / (hi - lo) * 190;
  c.strokeStyle = '#ffffff40'; c.lineWidth = 2; c.setLineDash([8, 10]); c.beginPath(); c.moveTo(64, py(0)); c.lineTo(W - 64, py(0)); c.stroke(); c.setLineDash([]); c.strokeStyle = C.soft; c.lineWidth = 5; c.lineJoin = 'round'; c.beginPath(); pts.forEach((v, i) => i ? c.lineTo(px(i), py(v)) : c.moveTo(px(i), py(v))); c.stroke();
  gs.forEach((g, i) => { c.fillStyle = won(g) == null ? C.soft : won(g) ? C.good : C.bad; c.beginPath(); c.arc(px(i + 1), py(pts[i + 1]), gs.length > 25 ? 7 : 12, 0, 7); c.fill(); });
  const shots = sum('shots'), goals = sum('goals'), tiles = [[o.run, 'win streak'], [goals, 'goals'], [sum('assists'), 'assists'], [sum('saves'), 'saves'], [shots, 'shots'], [shots ? `${Math.round(100 * goals / shots)}%` : '–', 'shots scored'], [gs.filter(g => g.mvp).length, 'MVPs'], [sum('demos'), 'demos']], tw = (W - 128 - 60) / 4;
  tiles.forEach(([v, t], i) => { const X = 64 + (i % 4) * (tw + 20), Y = 700 + Math.floor(i / 4) * 170; c.fillStyle = '#0d0f13b0'; c.strokeStyle = '#ffffff26'; c.lineWidth = 2; c.beginPath(); c.roundRect(X, Y, tw, 150, 16); c.fill(); c.stroke(); say(String(v), X + tw / 2, Y + 78, 58, C.ink, 'center', plain, 700); say(t.toUpperCase(), X + tw / 2, Y + 122, 23, C.soft, 'center'); });
  if (o.note) { c.strokeStyle = C.blue; c.fillStyle = '#4db2ff1f'; c.lineWidth = 3; c.beginPath(); c.roundRect(64, 1060, W - 128, 78, 16); c.fill(); c.stroke(); say(o.note, W / 2, 1110, 32, C.ink, 'center', plain, 600, W - 180); }
  say('REPLAY COPILOT', W - 64, H - 40, 32, C.soft, 'right', big, 700); return cv;
}
export async function shareDialog(o) {
  await document.fonts?.ready; const cv = draw(o), d = document.createElement('dialog'); d.className = 'sharebox'; d.setAttribute('aria-label', 'Share this session');
  d.innerHTML = '<div class="dh"><h3>Share this session</h3><button data-x aria-label="Close">Close</button></div><div class="row"><button class="main" data-copy>Copy image</button><button data-save>Download image</button><span class="muted" role="status"></span></div>'; d.firstChild.after(cv); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `${o.name}'s session as a picture`);
  const blob = () => new Promise(r => cv.toBlob(r, 'image/png')), say = t => { $('[role=status]', d).textContent = t; };
  d.onclick = async e => {
    if (e.target === d || e.target.closest('[data-x]')) d.close();
    if (e.target.closest('[data-copy]')) try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); say('Copied. Paste it into Discord.'); } catch { say('Copying was blocked. Use Download instead.'); }
    if (e.target.closest('[data-save]')) { const a = document.createElement('a'); a.href = URL.createObjectURL(await blob()); a.download = `session-${new Date(o.ses[0].epoch * 1000).toLocaleDateString('en-CA')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  };
  d.onclose = () => d.remove(); addEventListener('hashchange', () => d.close(), { once: true }); document.body.append(d); d.showModal();
}
