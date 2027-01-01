// Comebacks and throws: a lead of three goals or more that changed hands.
import { won } from './util.js';

const LATE = 30, BIG = 3;
/** How the score went in one game, from your side. Null when the goal log does not add up to the final score. */
export function flow(g) {
  if (!g.goals) return null;
  let a = 0, b = 0, down = 0, up = 0, downAt = '', upAt = '';
  for (const [team] of g.goals) { team === g.team ? a++ : b++; if (b - a > down) { down = b - a; downAt = `${a}-${b}`; } if (a - b > up) { up = a - b; upAt = `${a}-${b}`; } }
  const fin = [g.score[g.team], g.score[1 - g.team]]; if (a !== fin[0] || b !== fin[1]) return null;
  const win = won(g), fair = win ? a >= b : a <= b; // a forfeit can hand the win to the side that was behind
  const deciding = fair && a !== b ? g.goals.filter(([t]) => (t === g.team) === win)[win ? b : a] : null;
  return { first: g.goals.length ? g.goals[0][0] === g.team : null, down, up, downAt, upAt, fair, late: deciding && !deciding[2] && deciding[1] <= LATE ? deciding[1] : null };
}

/** { kind: 'comeback' or 'throw', at: the score at its worst or best } for one team's side of a game, or null. Works on a listed game and on a full one. */
export function swing(g, team = g.team) {
  if (team == null || g.winner == null) return null;
  const f = flow({ ...g, team, goals: g.goals || g.events?.filter(e => e.k === 'goal').map(e => [e.team, ...(e.clock || [0, 1])]) });
  if (!f?.fair) return null;
  return g.winner === team ? f.down >= BIG ? { kind: 'comeback', at: f.downAt } : null : f.up >= BIG ? { kind: 'throw', at: f.upAt } : null;
}
/** A small label. Without a side of your own it names the team that came back. */
export function swingTag(g, team = g.team) {
  const own = team != null, s = swing(g, own ? team : g.winner); if (!s) return '';
  const text = own ? s.kind === 'comeback' ? 'Comeback' : 'Throw' : `${g.winner ? 'Orange' : 'Blue'} comeback`;
  return `<span class="tag ${!own ? '' : s.kind === 'comeback' ? 'up' : 'down'}" data-tip="${!own ? `Came back from ${s.at}` : s.kind === 'comeback' ? `You came back from ${s.at}` : `You lost a ${s.at} lead`}">${text}</span>`;
}
export const swings = gs => gs.reduce((r, g) => { const s = swing(g); if (s) r[s.kind]++; return r; }, { comeback: 0, throw: 0 });
