// Drawings made from the live feed: where the ball was hit, and where goals went in.
import { esc, clock } from './util.js';
/** Half the field's width and length. 4v4 has a bigger field, measured from real matches. */
const size = (hoops, big, list) => hoops ? [2966, 3581] : big || list.some(h => Math.abs(h[2]) > 4150 || Math.abs(h[3]) > 5200) ? [4736, 5888] : [4096, 5120];
const time = c => c ? `${c[1] ? '+' : ''}${clock(c[0])}` : '';

/** Your goal is always on the left. t = your team, by(id) finds a player. */
export function hitMap(hits, t, hoops, meId, by) {
  const [X, Y] = size(hoops, false, hits), mirror = t ? -1 : 1;
  return `<svg viewBox="${-Y - 900} ${-X - 60} ${2 * Y + 1800} ${2 * X + 120}" role="img" aria-label="Ball hits on the field"><rect x="${-Y}" y="${-X}" width="${2 * Y}" height="${2 * X}" rx="700" fill="none" stroke="var(--axis)" stroke-width="40"/><line x1="0" x2="0" y1="${-X}" y2="${X}" stroke="var(--axis)" stroke-width="30"/><circle r="900" fill="none" stroke="var(--axis)" stroke-width="30"/><rect x="${-Y - 850}" y="-893" width="850" height="1786" fill="none" stroke="var(--${t ? 'orange' : 'blue'})" stroke-width="50"/><rect x="${Y}" y="-893" width="850" height="1786" fill="none" stroke="var(--${t ? 'blue' : 'orange'})" stroke-width="50"/>${hits.map(h => `<circle cx="${h[3] * mirror}" cy="${-h[2] * mirror}" r="${70 + h[5] * 1.1}" fill="var(--${h[1] ? 'orange' : 'blue'})" fill-opacity=".7" stroke="${h[0] === meId ? 'var(--ink)' : 'var(--surface)'}" stroke-width="${h[0] === meId ? 45 : 20}" data-tip="${esc(h[0] === meId ? 'You' : by(h[0])?.name || '')}\n${h[5]} km/h${h[4] > 700 ? ', in the air' : ''}\n${time(h[6])} on the clock"/>`).join('')}</svg>`;
}
/** Where shots were taken from, as heat: amber for one, red where they pile up. Your goal is always on the left, so your team's are on the right. */
export function shotMap(shots, t, hoops, meId, by, big) {
  const [X, Y] = size(hoops, big, shots), mirror = t ? -1 : 1, S = 256, pts = shots.map(h => [h[3] * mirror, -h[2] * mirror, h]); let cells = '';
  for (let x = -Y; x < Y; x += S) for (let y = -X; y < X; y += S) {
    let d = 0; for (const p of pts) d += Math.exp(-((x + S / 2 - p[0]) ** 2 + (y + S / 2 - p[1]) ** 2) / (2 * 620 ** 2));
    const v = 1 - Math.exp(-1.15 * d); if (v > .07) cells += `<rect x="${x}" y="${y}" width="${S + 8}" height="${S + 8}" fill="hsl(${Math.round(Math.max(0, 48 - 72 * v))} 95% ${Math.round(56 - 8 * v)}%)" fill-opacity="${(.08 + .8 * v).toFixed(2)}"/>`;
  }
  return `<svg viewBox="${-Y - 900} ${-X - 60} ${2 * Y + 1800} ${2 * X + 120}" role="img" aria-label="Where shots were taken from"><defs><clipPath id="sm-c"><rect x="${-Y}" y="${-X}" width="${2 * Y}" height="${2 * X}" rx="700"/></clipPath><filter id="sm-b" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="130"/></filter></defs><g clip-path="url(#sm-c)"><g filter="url(#sm-b)">${cells}</g></g><rect x="${-Y}" y="${-X}" width="${2 * Y}" height="${2 * X}" rx="700" fill="none" stroke="var(--axis)" stroke-width="40"/><line x1="0" x2="0" y1="${-X}" y2="${X}" stroke="var(--axis)" stroke-width="30"/><circle r="900" fill="none" stroke="var(--axis)" stroke-width="30"/><rect x="${-Y - 850}" y="-893" width="850" height="1786" fill="none" stroke="var(--${t ? 'orange' : 'blue'})" stroke-width="50"/><rect x="${Y}" y="-893" width="850" height="1786" fill="none" stroke="var(--${t ? 'blue' : 'orange'})" stroke-width="50"/>${pts.map(([x, y, h]) => `<circle cx="${x}" cy="${y}" r="105" fill="var(--${h[1] ? 'orange' : 'blue'})" stroke="${h[0] === meId ? 'var(--ink)' : 'var(--surface)'}" stroke-width="${h[0] === meId ? 50 : 26}" data-tip="${esc(h[0] === meId ? 'You' : by(h[0])?.name || '')}\n${h[5]} km/h${h[4] > 700 ? ', in the air' : ''}\n${time(h[6])} on the clock"/>`).join('')}</svg>`;
}
/** The goal mouth as the shooter sees it, one dot per goal. */
export function goalMouth(goals, name) {
  return `<svg viewBox="-1000 -760 2000 860" role="img" aria-label="Where the goals went in"><path d="M-893 0V-643H893V0" fill="none" stroke="var(--ink2)" stroke-width="22"/><path d="M-1000 0H1000" stroke="var(--axis)" stroke-width="12"/>${goals.map(g => `<circle cx="${Math.max(-800, Math.min(800, g.at[0] * (g.at[1] > 0 ? -1 : 1)))}" cy="${-Math.max(92, Math.min(560, g.at[2]))}" r="92" fill="var(--${g.team ? 'orange' : 'blue'})" stroke="var(--surface)" stroke-width="14" data-tip="${name(g.p)}\n${Math.round(g.speed * .036)} km/h\n${time(g.clock)} on the clock"/>`).join('')}</svg>`;
}
