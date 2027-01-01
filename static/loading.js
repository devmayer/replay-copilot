// Loading bars that follow the real download, so they only move when something has arrived.
import { esc, at } from './util.js';

/** Draws a bar in `box` and returns set(share 0..1, words). */
export function loadingBar(box, words) {
  box.innerHTML = `<div class="loadbox" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(words)}"><div class="dh"><b>${esc(words)}</b><span>0%</span></div><i class="lbar"><u></u></i></div>`;
  const el = box.firstElementChild, [name, pct, bar] = [el.querySelector('b'), el.querySelector('span'), el.querySelector('u')]; let top = 0;
  return (share, say) => { top = Math.max(top, Math.min(1, share)); const n = Math.round(100 * top); bar.style.width = `${n}%`; pct.textContent = `${n}%`; el.setAttribute('aria-valuenow', n); if (say) name.textContent = say; };
}
/** Fetches a whole file as bytes, calling part(share) as it arrives. The server sends the unpacked size in X-Size. */
export async function download(url, part) {
  const r = await fetch(at(url));
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || `Request failed (${r.status})`), { status: r.status });
  const size = +r.headers.get('X-Size') || 0; if (!part || !size || !r.body) { const b = await r.arrayBuffer(); part?.(1); return b; }
  const out = new Uint8Array(size), from = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await from.read(); if (done) break; if (n + value.length > size) throw new Error('The download did not match its size. Try again.'); out.set(value, n); n += value.length; part(n / size); }
  if (n !== size) throw new Error('The download stopped early. Try again.');
  return out.buffer;
}
export const readJson = async (url, part) => JSON.parse(new TextDecoder().decode(await download(url, part)));
/** Lets the browser draw before heavy work starts. A hidden page never paints, so don't wait for long. */
export const painted = () => new Promise(done => { const t = setTimeout(done, 60); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); done(); })); });
