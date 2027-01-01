// The app's first-time setup: one thing at a time, each with why you'd want it, and each can be skipped.
// The cards it shows are the app's normal ones, so what you set here is exactly what you can change later.
import { $, esc, get, send } from './util.js';

const STEPS = [
  { at: 'epic', name: 'Epic Games', title: 'Connect Epic Games?', why: 'So you never lose a game because you forgot to press Save Replay. The app can fetch your last 20 matches straight from Epic, and you pick which ones to upload.', without: 'Without it, replays you save in the game are still sent.', done: s => s.epic && 'Connected' },
  { at: 'ball', name: 'ballchasing', title: 'Connect ballchasing?', why: 'So every match you save is also uploaded to your own ballchasing account, without you doing it by hand.', without: "Skip this if you don't use ballchasing.", done: s => s.ball && `Connected as ${s.ball}` },
  { at: 'site', name: '6mans.com', title: 'Connect 6mans.com?', why: 'So your games show up in Replay Copilot by themselves, in 3D and with your stats. Private matches go to the right 6mans match. You choose if ranked matches are sent too, and who can see those.', without: 'Without it, you can still upload replays on the website.', done: s => s.site && `Connected as ${s.site}` },
  { at: 'stats', name: 'Live stats', title: 'Turn on live stats?', why: 'So you can see boost, possession and tips while you play. Rocket League only sends these to the app once its Stats API setting is on.', without: 'Without it, sending replays still works, but the live match page stays empty.', done: s => s.stats === 'on' && 'On' },
];

/** Shows the setup if this is the first time. `again` opens it later from the button at the top. */
export async function welcome(box, again) {
  let s; try { s = await state(); } catch { return; }
  if (!again && s.welcomed) return;
  let n = -1, drawn = '', stop = false;
  const moved = () => dispatchEvent(new Event('setup-step'));   // the cards show more here than on the normal page
  if (again) localStorage.removeItem('no-epic-card');
  const body = document.body, last = STEPS.length, nav = $('#welnav');
  const close = async () => { stop = true; clearInterval(timer); delete body.dataset.step; moved(); box.innerHTML = nav.innerHTML = ''; await send('welcome', {}).catch(() => {}); scrollTo(0, 0); };
  const go = i => { n = i; drawn = ''; draw(); scrollTo(0, 0); box.querySelector('h1')?.focus(); };
  const dots = () => `<ol class="steps" aria-label="Setup steps">${STEPS.map((x, i) => `<li class="${i === n ? 'on' : x.done(s) ? 'ok' : ''}"${i === n ? ' aria-current="step"' : ''}>${x.name}</li>`).join('')}</ol>`;
  function draw() {
    if (stop) return;
    const step = STEPS[n], done = step?.done(s), now = `${n}${done}${STEPS.map(x => !!x.done(s))}`; if (now === drawn) return; drawn = now;
    const was = body.dataset.step; body.dataset.step = step ? step.at : 'text'; if (was !== body.dataset.step) moved();
    box.innerHTML = n < 0 ? `<div class="wel first"><img src="/lab.svg" alt="" width="72" height="72"><h1 tabindex="-1">Welcome to Replay Copilot</h1><p>Let's set it up. There are ${last} short questions, each one is optional, and you can change all of it later.</p><div class="row"><button class="main big" data-go="0">Start</button><button data-close>Skip setup</button></div></div>`
      : n >= last ? `<div class="wel first"><h1 tabindex="-1">You're all set</h1><ul class="sum">${STEPS.map(x => { const d = x.done(s); return `<li><span class="light ${d ? 'ok' : ''}"></span><b>${x.name}</b><span class="muted">${d ? esc(d) : 'Skipped'}</span></li>`; }).join('')}</ul><p>${s.stats === 'on' ? 'If Rocket League is open, restart it once so live stats can start. ' : ''}Keep this app open while you play. Everything here can be changed on the next page.</p><div class="row"><button class="main big" data-close>Open Replay Copilot</button><button data-go="${last - 1}">Back</button></div></div>`
      : `<div class="wel">${dots()}<p class="muted">Step ${n + 1} of ${last}</p><h1 tabindex="-1">${step.title}</h1><p><b>Why:</b> ${step.why}</p><p class="muted">${step.without}</p>${done ? `<p class="light ok" role="status">${esc(done)}</p>` : ''}</div>`;
    nav.innerHTML = step ? `<div class="row"><button class="${done ? 'main' : ''}" data-go="${n + 1}">${done ? 'Next' : 'Skip this'}</button><button data-go="${n - 1}">Back</button></div>` : '';
    for (const x of [box, nav]) x.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
    box.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  }
  const timer = setInterval(async () => { try { s = await state(); draw(); } catch { /* the app was closed: the light at the top says so */ } }, 1500);
  draw();
}

async function state() {
  const [a, r, p] = await Promise.all(['status', 'replays', 'picker'].map(async x => (await get(`/api/${x}`)).json()));
  return { welcomed: a.welcomed, stats: a.setup, site: r.site.name, ball: r.ball.name, epic: p.on };
}
