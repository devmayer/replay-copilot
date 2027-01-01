// Where you clearly differ from your opponents, stat by stat. Used by My stats and What to work on.
import { STATS, HELP, has, per5, fmt, average, mean, sd } from './util.js';

export const COACH = ['goals', 'assists', 'saves', 'shots', 'demos', 'deaths', 'aerial_touches', 'first_touches', 'passes', 'whiffs', 'beaten', 'fifty_wins', 'fifty_losses', 'bcpm', 'pct_zero_boost', 'pct_full_boost', 'boost_stolen', 'small_pads', 'overfill', 'avg_speed', 'pct_slow', 'pct_supersonic', 'pct_behind_ball', 'pct_ahead_ball', 'kickoff_misses'];

// t above 2.5 is beyond normal game-to-game swings.
export function gap(gs, k) {
  const d = gs.filter(g => has(g.me, k) && has(g.opp, k)).map(g => per5(g.me, k) - per5(g.opp, k)), s = sd(d);
  return s && d.length > 1 ? mean(d) / (s / Math.sqrt(d.length)) : 0;
}
/** The clearest gaps, biggest first. good: where you're ahead, otherwise where they are. */
export const gaps = (gs, good) => COACH.map(k => ({ k, t: gap(gs, k) * STATS[k][2] * (good ? 1 : -1) })).filter(f => f.t >= 2.5).sort((a, b) => b.t - a.t).slice(0, 3);
export function duel(gs, k, note = HELP[k] || '') {
  const a = average(gs, 'me', k), b = average(gs, 'opp', k), top = Math.max(a, b) || 1, t = gap(gs, k), dir = STATS[k][2];
  const [cls, word] = Math.abs(t) < 2.5 ? ['', 'About even'] : !dir ? ['', t > 0 ? 'You: more' : 'You: less'] : t * dir > 0 ? ['w', 'Better'] : ['l', 'Worse'];
  return `<div class="duel" data-k="${k}" role="button" tabindex="0" aria-expanded="false"><div class="dh"><b>${STATS[k][0]}</b><span class="chip ${cls}">${word}</span></div><p>${note}${dir < 0 ? ' <em>Lower is better.</em>' : ''}</p>
    <div class="vs"><span>You</span><i><u style="width:${100 * a / top}%"></u></i><b>${fmt(k, a, 1)}</b></div><div class="vs them"><span>Them</span><i><u style="width:${100 * b / top}%"></u></i><b>${fmt(k, b, 1)}</b></div></div>`;
}
