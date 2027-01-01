// Kickoffs: who came out with the ball, where it went, and how fast you got there compared with the player opposite you.
import { esc, clock, mean, won } from './util.js';
import { field, outline, viewBox } from './replay.js';

const SPOT = { diagonal: 'Corner', center_offset: 'Beside the middle', center: 'Straight back' }, HOW = { speed_flip: 'Speed flip', boost_into_ball: 'Boosted straight in', diagonal_flip: 'Diagonal flip', fake_go_for_boost: 'Fake, went for boost', unknown: 'Not clear' };
SPOT.unknown = 'Not clear';
const label = (m, k) => m[k] || (k ? String(k).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Not clear'), plural = n => `${n} kickoff${n === 1 ? '' : 's'}`;
const RESULT = [['won', 'Won', 'var(--blue)'], ['even', 'Even', 'var(--ink2)'], ['lost', 'Lost', 'var(--orange)']], FEW = 8;
const rows = gs => gs.flatMap(g => (g.kicks || []).map(k => ({ g, t: k[0], mine: !!k[1], spot: String(k[2] || 'unknown'), res: k[3] === 1 ? 'won' : k[3] === 0 ? 'lost' : 'even', goal: k[4], how: String(k[5] || 'unknown'), sec: k[6], hit: !!k[7], them: k[8], first: k[9], path: k[10] || [] })));
const share = (l, r) => l.length ? Math.round(100 * l.filter(k => k.res === r).length / l.length) : 0;

/** box: where to draw. gs: the games shown. all: every game, for "usually". */
export function kickoffs(box, gs, all) {
  const now = rows(gs), ever = rows(all); if (!now.length) { box.innerHTML = ''; return; }
  const solo = gs.every(g => g.size === 1); let role = 'took', pick = '';
  const draw = () => {
    const mine = l => l.filter(k => solo || k.mine === (role === 'took')), list = mine(now), usual = mine(ever), [f, v] = pick.split(':'), test = k => !f || k[f] === v, shown = list.filter(test);
    const bar = (name, l, u, key) => `<button class="kick${pick === key ? ' on' : ''}" data-pick="${esc(key)}" data-tip="${RESULT.map(([r, n]) => `${l.filter(k => k.res === r).length} ${n.toLowerCase()}`).join(', ')}\nClick to show only these"><span>${name}<small>${plural(l.length)}</small></span><i class="stack">${RESULT.map(([r, , c]) => { const n = l.filter(k => k.res === r).length; return n ? `<i${r === 'even' ? ' class="neu"' : ''} style="flex:${n}${r === 'even' ? '' : `;background:${c}`}"></i>` : ''; }).join('')}</i><b class="${l.length < FEW ? 'few' : ''}">${share(l, 'won')}%</b><small>${u.length >= FEW ? `usually ${share(u, 'won')}%` : ''}</small></button>`;
    const by = key => { const m = {}; list.forEach(k => (m[k[key]] ||= []).push(k)); return Object.entries(m).sort((a, b) => b[1].length - a[1].length).map(([k, l]) => bar(label(key === 'spot' ? SPOT : HOW, k), l, usual.filter(x => x[key] === k), `${key}:${k}`)).join(''); };
    const us = list.filter(k => k.goal === 1).length, them = list.filter(k => k.goal === 0).length, firsts = list.filter(k => k.first === 1), wasted = firsts.filter(k => k.res === 'lost'), missed = list.filter(k => !k.hit).length;
    const timed = list.filter(k => k.sec && k.them), gap = timed.length ? mean(timed.map(k => k.sec - k.them)) : 0, stat = (n, t, key) => `<button class="kstat${pick === key ? ' on' : ''}" ${key ? `data-pick="${key}"` : 'disabled'}><b>${n}</b>${t}</button>`;
    const fd = field(false), lines = shown.filter(k => k.path.length > 2);
    box.innerHTML = `<div class="dh"><h2>Kickoffs</h2>${solo ? '' : `<div class="seg"><button data-role="took"${role === 'took' ? ' class="on"' : ''}>You went for it</button><button data-role="back"${role === 'took' ? '' : ' class="on"'}>Teammate went</button></div>`}</div>
    ${list.length ? `<div class="grid two"><div class="card"><p class="muted" style="margin-top:0">Won means your team came out with the ball, not just that you touched it first.</p>
      <div class="legend">${RESULT.map(([r, n, c]) => `<span><i${r === 'even' ? ' class="neu"' : ` style="background:${c}"`}></i>${n}</span>`).join('')}</div>${bar('All', list, usual, '')}<h3 class="kh">By starting spot</h3>${by('spot')}${role === 'took' || solo ? `<h3 class="kh">By how you drove</h3>${by('how')}` : ''}
      ${list.length < FEW * 3 ? `<p class="muted">Faded numbers come from fewer than ${FEW} kickoffs, so don't read much into them.</p>` : ''}</div>
    <div class="card"><h3>Where the ball went</h3><p class="muted">The four seconds after the first touch. You always attack to the right. Click a line to watch it.</p>
      <svg class="kmap" viewBox="${viewBox(fd)}" role="img" aria-label="Where the ball went after each kickoff">${outline(fd)}${lines.map(k => { const d = 'M' + k.path.map(([x, y]) => `${y} ${-x}`).join('L'), e = k.path.at(-1), c = RESULT.find(r => r[0] === k.res)[2]; return `<g class="mark" data-go="${esc(k.g.id)}/${k.t}" data-tip="${label(SPOT, k.spot)}, ${k.res}${k.goal === 1 ? '\nYou scored from it' : k.goal === 0 ? '\nThey scored from it' : ''}\nClick to watch"><path d="${d}" fill="none" stroke="transparent" stroke-width="240"/><path d="${d}" fill="none" stroke="${c}" stroke-width="45" stroke-linejoin="round" stroke-linecap="round" opacity=".75"/><circle cx="${e[1]}" cy="${-e[0]}" r="${k.goal == null ? 110 : 190}" fill="${c}" stroke="var(--surface)" stroke-width="35"/></g>`; }).join('')}</svg>
      <div class="kstats">${stat(us, 'you scored within 10 s', us ? 'goal:1' : '')}${stat(them, 'they scored within 10 s', them ? 'goal:0' : '')}${stat(`${wasted.length} of ${firsts.length}`, 'touched first, still lost it', '')}${(role === 'took' || solo) && timed.length ? stat(Math.abs(gap) < .015 ? 'Level' : `${Math.abs(gap).toFixed(2)} s`, Math.abs(gap) < .015 ? 'reaching the ball' : gap > 0 ? 'later to the ball than them' : 'sooner to the ball than them', '') : ''}${missed && (role === 'took' || solo) ? stat(missed, 'missed the ball', '') : ''}</div></div></div>
    ${pick ? `<div class="card" style="margin-top:16px"><div class="dh"><h3>${plural(shown.length)}</h3><button data-pick="">Show all</button></div>${gs.map(g => { const l = shown.filter(k => k.g === g); return l.length ? `<div class="mrow"><span><b class="${won(g) ? 'win' : 'loss'}">${won(g) ? 'Win' : won(g) === false ? 'Loss' : 'Game'} ${g.score[g.team]} - ${g.score[1 - g.team]}</b></span><span>${l.map(k => `<a class="btn" href="#/replay/${esc(g.id)}/${k.t}">${clock(k.t)} <small>${k.res}</small></a>`).join('')}</span></div>` : ''; }).join('')}</div>` : ''}` : '<div class="card empty">None in these games.</div>'}`;
  };
  box.onclick = e => {
    const p = e.target.closest('[data-pick]'), r = e.target.closest('[data-role]'), go = e.target.closest('[data-go]');
    if (p) { pick = pick === p.dataset.pick ? '' : p.dataset.pick; draw(); } else if (r) { role = r.dataset.role; pick = ''; draw(); } else if (go) location.hash = `#/replay/${go.dataset.go}`;
  };
  draw();
}
