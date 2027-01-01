// How the numbers and tips are worked out, in plain words. Keep it in step with README.md when a model is trained again.
import { SITE, get } from './util.js';

export const why = (part = '', text = 'How is this worked out?') => `<a class="ln" href="#/how${part ? `/${part}` : ''}">${text}</a>`;

const svg = body => `<svg viewBox="0 0 120 90" aria-hidden="true">${body}</svg>`;
const ART = {
  play: svg('<rect x="14" y="8" width="92" height="58" rx="6" class="o"/><path class="o" d="M48 82h24M60 66v16"/><path class="s0" d="M28 50l5-10h16l7 10z"/><circle class="k" cx="35" cy="51" r="4.5"/><circle class="k" cx="49" cy="51" r="4.5"/><circle class="w" cx="76" cy="36" r="9"/><path class="o thin" d="M22 56h76"/>'),
  app: svg('<rect x="30" y="18" width="60" height="54" rx="12" class="s0"/><path class="ear" d="M47 48v-5a13 13 0 0 1 26 0v5"/><rect class="d" x="43" y="46" width="8" height="13" rx="3"/><rect class="d" x="69" y="46" width="8" height="13" rx="3"/><path class="o" d="M18 32q-8 13 0 26M102 32q8 13 0 26"/>'),
  tip: svg('<path class="s1" d="M16 12h88a7 7 0 0 1 7 7v36a7 7 0 0 1-7 7H52L36 78V62H16a7 7 0 0 1-7-7V19a7 7 0 0 1 7-7z"/><text x="60" y="34">Low boost!</text><text x="60" y="51" class="sm2">Grab small pads</text>'),
  file: svg('<path class="o" d="M34 8h36l18 18v56H34z"/><path class="o" d="M70 8v18h18"/><path class="s0" d="M52 40l22 13-22 13z"/>'),
  read: svg('<rect x="12" y="12" width="96" height="64" rx="6" class="o"/><path class="o" d="M12 27h96"/><circle class="k" cx="21" cy="19.5" r="2.5"/><circle class="k" cx="30" cy="19.5" r="2.5"/><circle class="ear blue" cx="56" cy="48" r="13"/><path class="ear blue" d="M66 58l11 11"/>'),
  see: svg('<path class="o" d="M12 78h96"/><rect class="s0" x="20" y="48" width="16" height="30" rx="3"/><rect class="s0" x="44" y="32" width="16" height="46" rx="3"/><rect class="s1" x="68" y="16" width="16" height="62" rx="3"/><path class="good" d="M90 26l7 8 13-17"/>'),
};
const lane = (cls, name, tag, steps) => `<div class="lane ${cls}"><div class="lt"><b>${name}</b><span>${tag}</span></div><ol>${steps.map(([a, t, p]) => `<li>${ART[a]}<b>${t}</b><span>${p}</span></li>`).join('')}</ol></div>`;
/** The picture for people who don't care how computers work. */
export const livePicture = () => lane('live', 'While you play', 'Needs the app', [['play', 'You play', 'Rocket League, like always'], ['app', 'The app listens', 'It stays on your PC and watches your boost, speed and touches'], ['tip', 'You get a pointer', 'One short pointer at a time']]);
/** Pictures with invented names, for people who haven't tried it. Only the live page's own picture unless all is set. */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** film: a short silent clip that loops in place of the picture. */
export const shot = (file, w, h, alt, text, film) => `<figure class="shot-pic"><button type="button" data-enlarge aria-label="Enlarge picture: ${text}">${film ? `<video src="${new URL(film, import.meta.url)}" poster="${new URL(file, import.meta.url)}" width="${w}" height="${h}" muted loop playsinline${calm ? '' : ' autoplay'} aria-label="${alt}"></video>` : `<img src="${new URL(file, import.meta.url)}" width="${w}" height="${h}" loading="lazy" alt="${alt}">`}<span aria-hidden="true">Click to enlarge</span></button><figcaption>${text}</figcaption></figure>`;
/** The picture as big as the window allows. Click it for its real size, and then drag to move around. Arrow keys go to the next one. */
function enlarge(from) {
  const all = [...document.querySelectorAll('[data-enlarge]')], d = document.createElement('dialog'); let at = all.indexOf(from);
  d.className = 'bigpic'; d.setAttribute('aria-label', 'Picture'); d.innerHTML = `<div class="dh"><p></p><span class="row">${all.length > 1 ? '<button data-step="-1" aria-label="Previous picture">&lsaquo;</button><button data-step="1" aria-label="Next picture">&rsaquo;</button>' : ''}<button data-real>Real size</button><button data-x>Close</button></span></div><div class="bigbox"><img alt=""><video muted loop playsinline hidden></video></div>`;
  const still = d.querySelector('img'), clip = d.querySelector('video'), box = d.querySelector('.bigbox'), real = d.querySelector('[data-real]'); let drag = null, moved = false, img = still;
  const zoom = (on, x = .5, y = .5) => { d.classList.toggle('real', on); real.textContent = on ? 'Fit to window' : 'Real size'; if (on) { box.scrollLeft = x * img.offsetWidth - box.clientWidth / 2; box.scrollTop = y * img.offsetHeight - box.clientHeight / 2; } };
  const show = step => { at = (at + step + all.length) % all.length; const pic = all[at].querySelector('img, video'), film = pic.tagName === 'VIDEO'; img = film ? clip : still; clip.hidden = !film; still.hidden = film; clip.pause(); img.src = pic.src; if (film) { clip.poster = pic.poster; clip.setAttribute('aria-label', pic.getAttribute('aria-label')); if (!calm) clip.play().catch(() => {}); } else img.alt = pic.alt; d.querySelector('p').innerHTML = all[at].parentElement.querySelector('figcaption').innerHTML; zoom(false); };
  d.onclick = e => {
    const step = e.target.closest('[data-step]'); if (step) return show(+step.dataset.step);
    if (e.target.closest('[data-real]')) return zoom(!d.classList.contains('real'));
    if (e.target === img) { if (!moved) { const r = img.getBoundingClientRect(); zoom(!d.classList.contains('real'), (e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height); } return; }
    if (e.target === d || e.target === box && !moved || e.target.closest('[data-x]')) d.close();
  };
  d.onkeydown = e => { if (all.length > 1 && !d.classList.contains('real') && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); show(e.key === 'ArrowLeft' ? -1 : 1); } };
  box.onpointerdown = e => { moved = false; if (e.pointerType === 'mouse' && e.button === 0 && d.classList.contains('real')) { drag = [e.clientX, e.clientY, box.scrollLeft, box.scrollTop]; box.setPointerCapture(e.pointerId); } }; // fingers scroll by themselves
  box.onpointermove = e => { if (!drag) return; const x = e.clientX - drag[0], y = e.clientY - drag[1]; if (Math.hypot(x, y) > 4) moved = true; box.scrollLeft = drag[2] - x; box.scrollTop = drag[3] - y; };
  box.onpointerup = e => { if (drag && !moved) { drag = null; zoom(false); moved = true; return; } drag = null; }; box.onpointercancel = () => { drag = null; };
  still.draggable = clip.draggable = false; const leave = () => d.close(); addEventListener('hashchange', leave, { once: true });
  d.onclose = () => { removeEventListener('hashchange', leave); d.remove(); all[at]?.focus(); }; show(0); document.body.append(d); d.showModal();
}
document.addEventListener('click', e => { const b = e.target.closest?.('[data-enlarge]'); if (b) enlarge(b); });
export const preview = all => `<div class="previews">${shot('live-preview.webp', 1920, 1080, 'The live page during a match: score, roster, possession, a graph of the match, where shots come from, and boost.', 'Live match &amp; roster, in the app. You can move, resize and hide the cards.', 'live-preview.webm')}${all ? shot('insights-preview.webp', 2506, 1272, 'Insights: wins and losses, possession, and a graph of time on ball over 12 games.', 'Insights: pick a stat, click a game.') + shot('film-preview.webp', 2530, 1348, 'A goal in the 3D view.', 'Any game with a replay, in 3D.') : ''}</div>`;
export const picture = () => `<div class="picture">${livePicture()}${lane('after', 'After the game', 'No app needed', [['file', 'Add your replay', 'On this site or in Discord'], ['read', '6Mans reads it', 'Takes about a minute'], ['see', 'See what to fix', 'Watch it in 3D, with stats and playstyle analysis']])}${SITE ? '<p class="muted"><a href="#/live/add"><u>Add a game</u></a>. No replay? You can type your stats in there too.</p>' : ''}</div>`;

const PARTS = '<svg viewBox="0 0 640 250" role="img" aria-label="A field with the ball near a net, two attackers and two defenders">'
  + '<rect x="20" y="15" width="600" height="220" rx="26" fill="none" stroke="var(--axis)" stroke-width="3"/><path d="M320 15v220" stroke="var(--grid)" stroke-width="2"/><rect x="600" y="85" width="24" height="80" fill="none" stroke="var(--ink)" stroke-width="3"/>'
  + '<path d="M392 120L600 92M392 120L600 158" stroke="var(--gold, #ffd166)" stroke-width="2" stroke-dasharray="6 6"/><circle cx="392" cy="120" r="11" fill="var(--ink)"/>'
  + '<g fill="var(--orange)"><rect x="318" y="108" width="34" height="20" rx="6"/><rect x="250" y="180" width="34" height="20" rx="6"/></g><path d="M262 118h44m-9-6l9 6-9 6" fill="none" stroke="var(--orange)" stroke-width="3"/>'
  + '<g fill="var(--blue)"><rect x="468" y="98" width="34" height="20" rx="6"/><rect x="560" y="130" width="34" height="20" rx="6"/></g><path d="M502 90h-24M594 122h-10" stroke="var(--good)" stroke-width="5"/>'
  + '<g fill="var(--ink)" font-size="15" font-weight="600"><text x="375" y="98">1</text><text x="282" y="104">2</text><text x="506" y="86">3</text><text x="524" y="126">4</text><text x="556" y="172">5</text></g></svg>';

const ROWS = [['3D view and stats of your games', 'Yes', 'Yes'], ['Live stats and tips while you play', 'Yes', 'No'], ['Getting your replays here', 'You press Save Replay, and it sends them in', 'You press Save Replay, then upload each one yourself'],
  ['Uploading to your own ballchasing account', 'Yes, if you turn it on', 'No'], ['Works on', 'Windows PCs', 'Any browser, also if you play on a console']];
/** What the website does, what the app does, and what both do. */
export const venn = () => {
  const at = (x, y, t, c = '') => `<text x="${x}" y="${y}"${c ? ` class="${c}"` : ''}>${t}</text>`;
  return `<svg class="venn" viewBox="0 0 680 420" role="img" aria-label="Two overlapping circles. Website only: watch games in 3D, stats and trends, stat leaders, ranked and casual replays, uploads you do by hand, and playstyle tips after a game. App only: live stats and roster, live ball possession, replays sent for you, playstyle tips while you play, spoken tips, and uploads to ballchasing. Both: free, use your 6mans account, and add games to My games.">
    <circle class="a" cx="235" cy="210" r="190"/><circle class="b" cx="445" cy="210" r="190"/>
    ${at(168, 104, 'Website', 'h')}${at(168, 124, 'Any device, no install', 's')}${['Watch games in 3D', 'Stats and trends', 'Stat leaders', 'Ranked and casual too', 'You upload by hand', 'Playstyle tips', 'after a game'].map((t, i) => at(i > 4 ? 178 : 168, [160, 191, 222, 253, 284, 315, 333][i], t)).join('')}
    ${at(340, 140, 'Both', 'h')}${at(340, 184, 'Free')}${at(340, 224, 'Use your')}${at(340, 242, '6mans account')}${at(340, 282, 'Add games')}${at(340, 300, 'to My games')}
    ${at(512, 104, 'Replay Copilot app', 'h')}${at(512, 124, 'Windows, optional', 's')}${['Live stats and roster', 'Live ball possession', 'Sends replays for you', 'Playstyle tips', 'while you play', 'Spoken tips', 'Auto-upload', 'to ballchasing'].map((t, i) => at(i > 5 ? 500 : 512, [160, 190, 220, 250, 268, 298, 328, 346][i], t)).join('')}</svg>`;
};
/** Why anyone would want the app, and what they get without it. */
export const whyApp = () => `<h2>Why is there an app?</h2><div class="card whyapp"><p class="lead">A website can't see your Rocket League game. The app can, because it runs on your PC next to it.</p><p>While you play, Rocket League tells the app the score, your boost and who touched the ball. The app turns that into live stats and tips. When you save a replay, it also sends it here, so you don't have to.</p>
  ${venn()}
  <div class="scroll"><table data-fixed><thead><tr><th></th><th class="l">With the app</th><th class="l">Without the app</th></tr></thead><tbody>${ROWS.map(([t, a, b]) => `<tr><td>${t}</td><td class="l"><b>${a}</b></td><td class="l">${b}</td></tr>`).join('')}</tbody></table></div>
  <p><b>You can skip it</b> if you only want to watch and study games afterwards.</p></div>`;

export async function howPage(app, part, current) {
  const made = await (await get('/api/made')).json(); if (!current()) return;
  const n = v => Number(v).toLocaleString(), card = (id, t, body) => `<section class="card how" id="how-${id}"><h2>${t}</h2>${body}</section>`;
  app.innerHTML = `<h1>How this works</h1><p class="muted">Where the numbers and the analysis come from, and how far to trust them.</p>
    ${SITE ? '<div id="tour"></div>' : ''}
    ${card('threat', 'Threat: how close each moment is to a goal', `<p class="lead">Threat is the chance that a team scores in the next 5 seconds.</p>
      <div class="looks">${PARTS}<ol><li><b>The ball:</b> where it is, how fast it's moving, and whether it's heading into the net.</li><li><b>Momentum:</b> how fast each car is going, and which way. Driving at the ball gets you there sooner.</li><li><b>Boost:</b> how much everyone has, above all the last defender.</li><li><b>Distance:</b> how far everyone is from the net, and who can reach the ball first.</li><li><b>Spacing:</b> two defenders, one behind the other, stop more than two side by side.</li></ol></div>
      <ol class="flow"><li><b>${n(made.games)}</b>real games watched</li><li><b>${n(made.moments)}</b>moments, two a second</li><li><b>Was there a goal?</b>in the 5 seconds after each one</li><li><b>${made.right} out of 100</b>times it spots the moment before a goal</li></ol>
      <p><b>How good is it?</b> Show it two moments from games it has never seen, one just before a goal and one where nothing came of it. It picks the right one ${made.right} times out of 100. Guessing gets 50.</p>
      <p><b>Why it matters:</b> most good plays never reach the scoreboard. Threat shows whether your touch helped or hurt, even when nobody scored.</p>`)}
    ${card('shots', 'Shot chance: how often shots like yours go in', `<p>It learned from ${n(made.shots)} shots: how far out, the angle, the speed, the height, and who was in the way. On shots it had never seen, it picked the goal over the miss ${made.shots_right} times out of 100.</p><p><b>Why it matters:</b> five goals from ten hard shots is better finishing than five from ten open nets.</p>`)}
    ${card('habits', 'Playstyle changes: choices that cost you', `<p class="lead">One only counts when there was something better to do.</p>
      <ul><li><b>Having no boost isn't a mistake.</b> Driving past small pads while you have none is.</li><li><b>Taking a big pad you don't need can be smart</b>, if you steal it or keep it from an opponent. Taking it from a teammate who is nearly empty isn't.</li><li><b>Getting beat to the ball is part of the game.</b> It counts when nobody was covering behind you.</li></ul>
      <p><b>What comes first:</b> the ones you do more than the players you face, and of those, the ones that a goal against you followed within 6 seconds. In the games we checked, a goal followed 2 in 100 times when someone simply ran out of boost, and 10 in 100 when they had also driven past pads.</p><p>These are rules we wrote, not something a program learned. A goal right after a mistake doesn't prove the mistake caused it, so watch the moment and judge for yourself.</p>`)}
    ${card('live', 'Live analysis', `<p>Also rules we wrote, such as "no touch for 40 seconds". They use what Rocket League itself sends out during your match. That doesn't include where the pads and cars are, so a replay can tell you much more.</p>`)}
    ${SITE ? card('learning', 'It keeps learning', `<p>Every replay added here teaches it more. When there are enough new games and nobody is queued or playing, it trains a new version.</p><p>One new game in five is set aside and never trained on. The new version only takes over if it does better on those, so it can't quietly get worse.</p><p class="muted">${made.at ? `Last improved ${new Date(made.at * 1000).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' })}.` : 'This is still the first version.'}</p>`) : ''}
    ${card('limits', 'How far to trust it', `<ul><li><b>They're estimates.</b> A number can be wrong about a single moment. Patterns over many games say more.</li><li><b>It knows some ranks better than others.</b> It learned from games at the top ranks and from one player's own matches. It may be less accurate at lower ranks.</li><li><b>It can't see intent.</b> It doesn't know what you called out, or what you were trying to do.</li><li><b>It never changes your MMR</b> or your match results.</li></ul>`)}`;
  if (SITE) import('./tour.js').then(m => { const box = app.querySelector('#tour'); if (box) m.tour(box); });
  const at = part && document.getElementById(`how-${part}`); if (at) { at.scrollIntoView(); scrollBy(0, -80); }
}
