// Playoff mode (Dec 16, 2026, Bryar). During the playoffs the site swaps its regular-season
// layout for one built around the Winners and Losers brackets, and then goes back. This file
// is the one switch for all of it; CLAUDE.md, "Playoff mode", lists everything it changes.
//
// It turns itself on when the last regular-season week is final, and off when the site moves
// to a new season (`season` in data/league.json). "playoffMode": false in data/league.json
// turns it off early and brings back the regular-season layout.
import { computeBracket } from "./bracket.mjs";
import { computeLosers } from "./losers.mjs";

// { bracket, losers }: both null in the regular season, or with the mode switched off
export function playoffData(E, odds, league, opts = {}) {
  if (league && league.playoffMode === false) return { bracket: null, losers: null };
  const bracket = computeBracket(E, odds, opts);
  return { bracket, losers: computeLosers(E, bracket, league) };
}

const pts = (n) => Number(n || 0).toFixed(2);
const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

// One team's "week is final" alert for a playoff week. ESPN pairs up every team every week,
// but only bracket games are real matchups: a Losers Bracket team hears where it stands in
// the race, and a team with no game left hears nothing.
//   { text }        what to send
//   { skip: true }  nothing that counts this week
//   null            a real matchup: use the regular "You beat / You lost to" wording
export function playoffResult(id, w, { bracket, losers } = {}) {
  if (losers && losers.teams[id]) {
    const at = losers.weeks.indexOf(w);
    if (at < 0) return { skip: true };
    // Standings through this week only, whatever has been scored since
    const rows = losers.rows.map((x) => ({ id: x, v: losers.teams[x].weeks.slice(0, at + 1).reduce((s, y) => s + (y.p || 0), 0) }))
      .sort((a, b) => b.v - a.v || losers.rows.indexOf(a.id) - losers.rows.indexOf(b.id));
    const i = rows.findIndex((r) => r.id === id), n = rows.length, last = i === n - 1;
    const scored = `You scored ${pts(losers.teams[id].weeks[at].p)}`;
    const over = at === losers.weeks.length - 1;
    if (over && last) return { text: `${scored} and finished last in the Losers Bracket.${losers.punishment ? ` You have to ${losers.punishment}.` : ""}` };
    if (over) return { text: `${scored} and finished ${ord(i + 1)} of ${n} in the Losers Bracket, ${pts(rows[i].v - rows[n - 1].v)} ahead of last place.` };
    if (last) return { text: `${scored}. You're in last place in the Losers Bracket, ${pts(rows[n - 2].v - rows[i].v)} behind the next team.` };
    return { text: `${scored}. You're ${ord(i + 1)} of ${n} in the Losers Bracket, ${pts(rows[i].v - rows[n - 1].v)} ahead of last place.` };
  }
  const round = bracket && !bracket.projected && bracket.rounds.find((r) => r.week === w);
  if (!round) return null;
  const real = round.games.concat(round.third || [], round.fifth || []).some((g) => g.a === id || g.b === id);
  return real ? null : { skip: true };
}
