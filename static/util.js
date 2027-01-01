export const $ = (s, el = document) => el.querySelector(s);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const n0 = v => Math.round(v).toLocaleString(), n1 = v => (+v).toFixed(1), n2 = v => (+v).toFixed(2);
const pct = v => n1(v) + '%', kmh = v => n0(v * .036) + ' km/h', m = v => n0(v / 100) + ' m', sec = v => n1(v) + ' s', km = v => n1(v / 1e5) + ' km';

// key: [label, formatter, better direction (+1 more is better, -1 less, 0 neutral), 1 = count that scales with game length]
export const STATS = {
  score: ['Score', n0, 1, 1], goals: ['Goals', n0, 1, 1], assists: ['Assists', n0, 1, 1], saves: ['Saves', n0, 1, 1], shots: ['Shots', n0, 1, 1],
  shooting_pct: ['Shooting %', pct, 1], demos: ['Demos', n0, 1, 1], deaths: ['Times demoed', n0, -1, 1],
  o_epic_saves: ['Epic saves', n0, 1, 1], o_clears: ['Clears', n0, 0, 1], o_centers: ['Centers', n0, 1, 1], o_aerial_hits: ['Aerial hits', n0, 1, 1], o_first_touches: ['Kickoff first touches', n0, 1, 1],
  o_crossbar_hits: ['Crossbar hits', n0, 0, 1], o_bicycle_hits: ['Bicycle hits', n0, 0, 1], o_juggle_hits: ['Juggle hits', n0, 0, 1], o_flip_resets: ['Flip resets', n0, 0, 1], o_pool_shots: ['Pool shots', n0, 0, 1], o_high_fives: ['High fives', n0, 0, 1], o_low_fives: ['Low fives', n0, 0, 1],
  touches: ['Touches', n0, 0, 1], aerial_touches: ['Aerial touches', n0, 1, 1], high_aerials: ['High aerials', n0, 1, 1], hard_hits: ['Hard hits', n0, 0, 1],
  first_touches: ['First touches (detected)', n0, 1, 1], clears: ['Clears (detected)', n0, 0, 1], centers: ['Centers (detected)', n0, 1, 1], passes: ['Passes', n0, 1, 1], whiffs: ['Whiffs', n0, -1, 1], beaten: ['Beaten to ball', n0, -1, 1],
  fifties: ['50/50s', n0, 0, 1], fifty_wins: ['50/50s won', n0, 1, 1], fifty_losses: ['50/50s lost', n0, -1, 1],
  psychos: ['Psychos', n0, 1, 1], flip_resets: ['Flip resets (detected)', n0, 0, 1], air_dribbles: ['Air dribbles', n0, 0, 1], double_taps: ['Double taps', n0, 0, 1], flicks: ['Flicks', n0, 0, 1], carries: ['Carries', n0, 0, 1],
  ceiling_shots: ['Ceiling shots', n0, 0, 1], speed_flips: ['Speed flips', n0, 0, 1], half_flips: ['Half flips', n0, 0, 1], wavedashes: ['Wavedashes', n0, 0, 1],
  bumps: ['Bumps', n0, 0, 1], bumped: ['Times bumped', n0, 0, 1], kickoff_touches: ['Kickoffs taken', n0, 0, 1], kickoff_misses: ['Kickoffs missed', n0, -1, 1],
  avg_boost: ['Average boost', n0, 0], bpm: ['Boost used / min', n0, 0], bcpm: ['Boost collected / min', n0, 1],
  pct_zero_boost: ['Time at 0 boost', pct, -1], pct_full_boost: ['Time at 100 boost', pct, -1],
  boost_collected: ['Collected', n0, 0, 1], boost_stolen: ['Boost stolen', n0, 1, 1], big_pads: ['Big pads', n0, 0, 1], small_pads: ['Small pads', n0, 1, 1],
  big_stolen: ['Big pads stolen', n0, 1, 1], small_stolen: ['Small pads stolen', n0, 1, 1], overfill: ['Overfill (wasted)', n0, -1, 1], overfill_stolen: ['Overfill from stolen', n0, 0, 1], boost_supersonic: ['Boost used while supersonic', n0, -1, 1],
  avg_speed: ['Average speed', kmh, 1], distance: ['Distance', km, 0, 1], pct_slow: ['Slow speed', pct, -1], pct_boost_speed: ['Boost speed', pct, 0], pct_supersonic: ['Supersonic', pct, 1],
  pct_ground: ['On ground', pct, 0], pct_low_air: ['Low air', pct, 0], pct_high_air: ['High air', pct, 0],
  pct_def_third: ['Def. third', pct, 0], pct_neu_third: ['Neutral third', pct, 0], pct_off_third: ['Off. third', pct, 0], pct_def_half: ['Def. half', pct, 0], pct_off_half: ['Off. half', pct, 0],
  pct_behind_ball: ['Behind ball', pct, 1], pct_ahead_ball: ['Ahead of ball', pct, -1], pct_facing_ball: ['Facing the ball', pct, 0], pct_closest: ['Closest to ball', pct, 0], pct_farthest: ['Farthest from ball', pct, 0],
  pct_first_man: ['First man', pct, 0], pct_most_back: ['Last back', pct, 0], longest_first_man: ['Longest first-man stint', sec, 0],
  held: ['Possession', pct, 1], on_ball: ['Time on ball', sec, 1, 1],
  dist_ball: ['Distance to ball', m, 0], dist_ball_poss: ['Dist. to ball, in possession', m, 0], dist_ball_noposs: ['Dist. to ball, no possession', m, 0], dist_mates: ['Distance to teammates', m, 0],
  demos_def: ['Inflicted, def. half', n0, 0, 1], demos_off: ['Inflicted, off. half', n0, 0, 1], deaths_def: ['Taken, def. half', n0, 0, 1], deaths_off: ['Taken, off. half', n0, 0, 1],
};
/** What each stat means, in plain words. Shown under stats and when pointing at a column title. */
export const HELP = {
  score: 'The points the game gives on its scoreboard.', goals: 'Goals you scored.', assists: 'Passes that led straight to a goal.', saves: 'Shots on your goal that you stopped.', shots: 'Touches that would have gone in.',
  shooting_pct: 'How many of your shots became goals.', demos: 'Cars you blew up.', deaths: 'Times you were blown up.', touches: 'Every time you hit the ball.', aerial_touches: 'Hits on the ball while you were in the air.', high_aerials: 'Hits high up, above the goal.',
  first_touches: 'Times you got to the ball before an opponent.', clears: 'Balls you sent away from your goal.', centers: 'Balls you put in front of their goal.', passes: 'Balls that reached a teammate.', whiffs: 'Swings at the ball that missed.', beaten: 'Times an opponent got to the ball just before you.',
  fifties: 'You and an opponent hit the ball at the same time.', fifty_wins: 'Same-time hits that went your way.', fifty_losses: 'Same-time hits that went their way.', hard_hits: 'Powerful hits.', kickoff_misses: 'Kickoffs where you never touched the ball.',
  avg_boost: 'How much boost you usually have in the tank, from 0 to 100.', bpm: 'Boost you burn each minute.', bcpm: 'Boost you pick up each minute.', pct_zero_boost: 'Time spent with an empty tank.', pct_full_boost: 'Time spent with a full tank. Too much means you could be using it.',
  boost_collected: 'All the boost you picked up.', boost_stolen: "Boost you took from the opponents' half.", big_pads: 'Full 100-boost pads you took.', small_pads: 'Small 12-boost pads you drove over.', overfill: 'Boost wasted by taking pads when nearly full.', boost_supersonic: 'Boost burned when you were already at top speed.',
  avg_speed: 'How fast you drive on average.', pct_slow: 'Time spent driving slowly.', pct_boost_speed: 'Time at medium to high speed.', pct_supersonic: 'Time spent at top speed.', distance: 'How far you drove.',
  pct_ground: 'Time on the ground.', pct_low_air: 'Time just off the ground.', pct_high_air: 'Time high in the air.', pct_behind_ball: 'Time between the ball and your own goal, where you can defend.', pct_ahead_ball: 'Time past the ball, where you cannot defend.', pct_facing_ball: 'Time with the front of your car pointing towards the ball.',
  pct_def_third: 'Time in the third nearest your goal.', pct_neu_third: 'Time in the middle third.', pct_off_third: 'Time in the third nearest their goal.', pct_first_man: 'Time as the teammate closest to the play.', pct_most_back: 'Time as the last defender.', pct_closest: 'Time as the closest teammate to the ball.', pct_farthest: 'Time as the farthest teammate from the ball.',
  psychos: 'Goals hit out of the air off your own backboard, the full length of the field.',
  held: 'How much of the time your team was the last to touch the ball.', on_ball: 'Seconds you had the ball: from each of your touches until someone else gets to it, 3 seconds at most.',
  dist_ball: 'How far you are from the ball on average.', dist_mates: 'How far you are from your teammates on average.',
};
/** Advice for a stat where you trail the players you face. */
export const TIPS = {
  goals: 'Take more shots, and look for the easy ones first.', assists: 'Look up before you shoot: a pass in front of goal is often better.', saves: 'Get back to goal earlier. It can also mean your team gives up fewer shots.', shots: 'Aim more of your hits at the goal.', deaths: 'Watch for cars driving at you, and jump.',
  aerial_touches: 'Practise getting up to the ball earlier.', first_touches: 'Move towards where the ball will land, not where it is.', passes: 'Look for a teammate before you hit it.', whiffs: 'Slow down a little before you hit the ball.', beaten: 'If you will be second, turn back and defend instead.',
  fifty_wins: 'Get your car right behind the ball when you both arrive together.', fifty_losses: 'Get your car right behind the ball when you both arrive together.', bcpm: 'Plan your route over boost pads.', pct_zero_boost: 'Pick up small pads on the way back instead of draining the tank.', pct_full_boost: 'Spend it: a full tank does nothing.', boost_stolen: "Grab a corner boost when you're already in their half.",
  small_pads: 'Drive over small pads on your way, rather than chasing big ones.', overfill: 'Leave big pads alone when you are nearly full.', avg_speed: 'Keep moving: flips and small pads hold your speed.', pct_slow: 'Keep moving, even while you wait for the ball.', pct_supersonic: 'Flip to gain speed instead of only boosting.',
  pct_behind_ball: 'Stay between the ball and your goal more often.', pct_ahead_ball: 'Once your attack is over, head back straight away.', kickoff_misses: 'Agree who takes the kickoff, and commit to it.', demos: 'Bump a defender when you are not going for the ball.',
};
/** One W or L per game. Each opens its match. */
export const pips = games => `<span class="pips">${games.map(g => { const w = won(g), t = g.team; return `<a href="#/replay/${esc(g.id)}/results" data-tip="${w == null ? 'No result' : w ? 'Win' : 'Loss'} ${g.score[t]} - ${g.score[1 - t]}${g.overtime ? ' in overtime' : ''}\n${esc(g.playlist)}\n${when(g.epoch)}\nClick to open"><i class="${w == null ? '' : w ? 'w' : 'l'}">${w == null ? '-' : w ? 'W' : 'L'}</i></a>`; }).join('')}</span>`;
export const fmt = (k, v, avg) => v == null ? '-' : avg && STATS[k][1] === n0 ? (Math.abs(v) < 10 ? n2(v) : Math.abs(v) < 100 ? n1(v) : n0(v)) : STATS[k][1](v);

export const won = g => g.winner == null ? null : g.winner === g.team;
export const when = e => new Date(e * 1000).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Counts are scaled to a five-minute game so overtime and forfeits compare fairly.
export const per5 = (s, k) => STATS[k][3] ? s[k] * 300 / Math.max(s.time, 1) : s[k];
/** Whether a player's stat can be used: recorded, and with over a minute of tracked play (a few replays track none). */
export const has = (s, k) => s[k] != null && s.time > 60;
export function average(games, who, k) {
  games = games.filter(g => has(g[who], k)); if (!games.length) return null;
  if (k === 'shooting_pct') { const sh = games.reduce((a, g) => a + g[who].shots, 0); return sh ? 100 * games.reduce((a, g) => a + g[who].goals, 0) / sh : 0; }
  return mean(games.map(g => per5(g[who], k)));
}
// Welch / paired t: how far a gap stands out from normal game-to-game swings.
export const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((x, v) => x + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };

/** On 6mans the same pages run inside the site: its address and sign-in, without what needs this computer. */
/** Games saved earlier hold the game's own name for the 4v4 arenas, like Labs_4v4_Arena15_EuroStadium_Night_P. */
export const place = m => { const a = /^Labs_4v4_Arena\d*_(.+?)(?: \(.*\))?$/i.exec(m || ''); return a ? `4v4 Arena (${a[1].replace(/_P$/i, '').replace(/EuroStadium/i, 'Mannfield').split('_').join(', ')})` : m; };
export const SITE = document.body.dataset.api ? { api: document.body.dataset.api } : null;
export const at = url => SITE ? url.replace(/^\/api/, SITE.api) : url;
/** People who haven't joined the beta look around with example games, which have an address of their own. */
export const example = () => { SITE.api += '-example'; SITE.example = true; document.body.classList.add('example'); };
if (SITE) document.getElementById('fonts').rel = 'stylesheet'; // loaded this way, the fonts never hold up the page
export async function get(url) {
  const r = await fetch(at(url));
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || `Request failed (${r.status})`), { status: r.status });
  return r;
}
export const post = (url, body) => fetch(at(url), { method: 'POST', headers: { 'X-App': '1', 'X-Portal': '1', ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}) }, body });
export async function send(action, data) {
  const r = await post(`/api/${action}`, JSON.stringify(data)), j = await r.json();
  if (!r.ok) throw new Error(j.error); return j;
}
export function saveCsv(name, rows) {
  // A leading apostrophe stops spreadsheets from running player names as formulas.
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && isNaN(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const tip = $('#tip');
document.addEventListener('pointermove', e => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) return void (tip.hidden = true);
  showTip(e, t.dataset.tip);
});
export function showTip(e, text) {
  tip.textContent = text; tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8) + 'px';
}
export const hideTip = () => { tip.hidden = true; };

/** Line chart with crosshair. series: [{name,color,values}], labels: tooltip title per index. */
/** Charts are redrawn when their box changes size, so text and lines stay sharp while the window is resized. */
const drawn = new WeakMap(), sizes = new ResizeObserver(all => { for (const { target: el } of all) { const d = drawn.get(el); if (d && el.clientWidth && $('svg', el) && (el.clientWidth !== d.w || d.fill && el.clientHeight !== d.h)) d.again(); } });
/** height: pixels, or 'fill' for a box that has its own height. */
export function lineChart(el, series, options) {
  const { labels, format, height = 240, min, max, xticks = [], pick, marks = [] } = options, fill = height === 'fill';
  if (!drawn.has(el)) sizes.observe(el); drawn.set(el, { w: el.clientWidth, h: el.clientHeight, fill, again: () => lineChart(el, series, options) });
  const W = Math.max(220, el.clientWidth || 800), H = fill ? Math.max(70, el.clientHeight) : height, L = 52, R = 12, T = 10, Bm = 24;
  const all = [...series.flatMap(s => s.values), ...marks.map(m => m[0])].filter(v => v != null), n = series[0].values.length;
  let lo = min ?? Math.min(...all), hi = max ?? Math.max(...all);
  if (hi === lo) { hi += 1; lo -= min == null ? 1 : 0; }
  if (min == null) lo -= (hi - lo) * .08;
  if (max == null) hi += (hi - lo) * .08;
  const x = i => L + (W - L - R) * (n > 1 ? i / (n - 1) : .5), y = v => T + (H - T - Bm) * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(format(v).replace(/ .*/, ''))}</text>`; }
  for (const [i, t] of xticks) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(t)}</text>`;
  for (const [v, t] of marks) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--ink2)" stroke-dasharray="5 4"/><text x="${W - R - 4}" y="${y(v) - 5}" text-anchor="end" style="fill:var(--ink)">${esc(t)}</text>`;
  for (const s of series) {
    let d = '', pen = false;
    s.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
  }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.name).join(' and '))}">${g}<line class="x" y1="${T}" y2="${H - Bm}" stroke="var(--ink2)" visibility="hidden"/></svg>`;
  const svg = $('svg', el), cross = $('.x', el);
  const near = e => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width; return Math.max(0, Math.min(n - 1, Math.round((px - L) / (W - L - R) * (n - 1)))); };
  if (pick) { svg.style.cursor = 'pointer'; svg.onclick = e => pick(near(e)); }
  svg.onpointermove = e => {
    const i = near(e);
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    showTip(e, `${labels(i)}\n` + series.filter(s => s.values[i] != null).map(s => `${s.name}: ${format(s.values[i])}`).join('\n'));
    e.stopPropagation();
  };
  svg.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); hideTip(); };
}
