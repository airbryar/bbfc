// The playoff bracket, for the Standings "Bracket" view (Dec 2026; during the playoffs the
// "Playoff odds" toggle turns into "Bracket"). Built from ESPN's real data on every build:
// seeds, each round's games with scores, byes, who advanced, the third- and fifth-place games
// and the champion. Returns null during the regular season (unless preview is set, which seeds the
// field from the playoff odds instead, for showing Bryar what it will look like).
//
// This league (ESPN settings, checked Dec 1, 2026): 6 playoff teams, one-week rounds in
// Weeks 15-17, the top 2 seeds get byes, and ESPN reseeds after each round (the top seed
// left plays the lowest seed left). Until ESPN sets a round's games, they're worked out
// here the same way; an opponent that depends on games still being played shows as
// "Winner of 4 vs 5" or "Lowest seed left".

function nextPow2(n) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

// Standard bracket order for a field of `size` (1 v size, then the halves): [1, 8, 4, 5, 3, 6, 2, 7]
function bracketOrder(size) {
  let order = [1, 2];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
}

export function computeBracket(E, odds, { preview = false } = {}) {
  if (!E || !E.teams) return null;
  const reg = E.regSeasonWeeks || 14;
  const n = Math.min(E.playoffTeams || 6, E.teams.length);
  const pg = E.playoffGames || [];
  const regDone = E.currentWeek > reg || (E.games || []).filter((g) => g.p === reg).length >= Math.floor(E.teams.length / 2);
  if (!regDone && !preview) return null;
  if (n < 2) return null;

  // Seeds: ESPN's once the regular season is over; for a preview, from the playoff odds
  let seedOf = {};
  let projected = false;
  if (regDone && E.teams.every((t) => t.seed)) {
    E.teams.forEach((t) => { if (t.seed <= n) seedOf[t.id] = t.seed; });
  } else {
    projected = true;
    const ot = (odds && odds.teams) || {};
    const ranked = E.teams.slice().sort((a, b) => {
      const A = ot[a.id] || {}, B = ot[b.id] || {};
      return ((B.bye || 0) + (B.playoffs || 0)) - ((A.bye || 0) + (A.playoffs || 0)) || (B.projW || 0) - (A.projW || 0) || b.pf - a.pf;
    });
    ranked.slice(0, n).forEach((t, i) => { seedOf[t.id] = i + 1; });
  }
  const idOf = {};
  Object.keys(seedOf).forEach((id) => { idOf[seedOf[id]] = Number(id); });
  const reseed = E.playoffReseed !== false; // ESPN's playoffReseed; this league's is on

  // A game's result in week w between a and b: final, live or scheduled
  const finished = (E.games || []).filter((g) => g.p > reg);
  function result(w, a, b) {
    const f = finished.find((g) => g.p === w && ((g.h[0] === a && g.a[0] === b) || (g.h[0] === b && g.a[0] === a)));
    if (f) {
      const pa = f.h[0] === a ? f.h[1] : f.a[1], pb = f.h[0] === a ? f.a[1] : f.h[1];
      const win = f.w === "T" ? (seedOf[a] < seedOf[b] ? a : b) : (f.w === "H" ? f.h[0] : f.a[0]); // ESPN breaks a tie for the higher seed
      return { st: "final", pa, pb, win };
    }
    if (E.currentWeek === w) {
      const c = (E.current || []).find((m) => (m.h[0] === a && m.a[0] === b) || (m.h[0] === b && m.a[0] === a));
      if (c) {
        const A = c.h[0] === a ? c.h : c.a, B = c.h[0] === a ? c.a : c.h;
        return { st: A[1] > 0 || B[1] > 0 ? "live" : "pre", pa: A[1], pb: B[1], ja: A[2], jb: B[2] };
      }
    }
    return { st: w < E.currentWeek ? "final" : "pre" };
  }

  // A game between the losers of the two games in `before`. ESPN gives third-place and
  // fifth-place games the same label (W3) and pairs the fifth-place teams up again in the
  // last week, so what counts is who's in it. Once ESPN has set that week's games, one it
  // didn't set isn't being played.
  function placeGame(w, before) {
    const slots = before.map((g) => {
      if (g.win) return g.win === g.a ? g.b : g.a;
      return typeof g.a === "number" && typeof g.b === "number" ? { loserOf: [g.a, g.b] } : "loser";
    });
    if (slots.some((x) => typeof x !== "number")) return { a: slots[0], b: slots[1], st: "pre" };
    const [a, b] = slots.sort((x, y) => seedOf[x] - seedOf[y]);
    const set = pg.filter((g) => g[0] === w);
    if (set.length && !set.some((g) => g[3] === "W3" && g.includes(a, 1) && g.includes(b, 1))) return null;
    return { a, b, ...result(w, a, b) };
  }

  // Round 1 from the bracket order; byes are seeds past the field
  const size = nextPow2(n);
  const order = bracketOrder(size);
  const rounds = [];
  let alive = []; // entrants for the next round: { known: id } or { from: [a, b] } (winner of a game)
  const r1 = [];
  const byes = [];
  for (let i = 0; i < order.length; i += 2) {
    const s1 = order[i], s2 = order[i + 1];
    if (s2 > n) { byes.push(idOf[s1]); alive.push({ known: idOf[s1] }); continue; }
    if (s1 > n) { byes.push(idOf[s2]); alive.push({ known: idOf[s2] }); continue; }
    r1.push([idOf[Math.min(s1, s2)], idOf[Math.max(s1, s2)]]);
  }
  const names = ["Championship", "Semifinals", "Quarterfinals"];
  const totalRounds = Math.log2(size);

  // Play out round by round
  let games = r1;
  for (let r = 1; r <= totalRounds; r++) {
    const w = reg + r;
    const left = totalRounds - r;
    const name = r === 1 && byes.length ? "First Round" : names[left] || "Round " + r;
    // ESPN's own games for this round win over the worked-out ones
    const espn = pg.filter((g) => g[0] === w && g[3] === "W").map((g) => (seedOf[g[1]] < seedOf[g[2]] ? [g[1], g[2]] : [g[2], g[1]]));
    const best = (g) => Math.min(typeof g.a === "number" ? seedOf[g.a] : 99, typeof g.b === "number" ? seedOf[g.b] : 99);
    const list = (espn.length ? espn : games).map((pair) => {
      const [a, b] = pair;
      if (typeof a !== "number" || typeof b !== "number") return { a, b, st: "pre" };
      return { a, b, ...result(w, a, b) };
    }).sort((x, y) => best(x) - best(y)); // the game with the top seed first
    const round = { r, week: w, name, games: list };
    if (r === 1 && byes.length) round.byes = byes.slice().sort((x, y) => seedOf[x] - seedOf[y]);
    // The round before's two losers play for a place: the semifinal losers for third (alongside
    // the final), and with six teams the first-round losers for fifth (alongside the
    // semifinals). Shown from the start, with "Loser of 1 vs 4" until a team is known.
    const before = rounds.length ? rounds[rounds.length - 1].games : [];
    if (before.length === 2) {
      const game = placeGame(w, before);
      if (game && left === 0) round.third = game;
      else if (game && left === 1) round.fifth = game;
    }
    rounds.push(round);
    if (left === 0) break;

    // Who goes on: decided winners are known; undecided games pass on "winner of"
    const fromGames = list.map((g) => (g.win ? { known: g.win } : typeof g.a === "number" && typeof g.b === "number" ? { from: [g.a, g.b] } : { from: [g.a, g.b], open: true }));
    const entrants = (r === 1 ? alive : []).concat(fromGames);
    games = nextRound(entrants, reseed, seedOf);
  }

  const last = rounds[rounds.length - 1];
  const fin = last && last.games.length === 1 ? last.games[0] : null;
  return {
    projected,
    reseed,
    teams: n,
    byes: byes.length,
    seeds: Object.keys(idOf).map(Number).sort((a, b) => a - b).map((s) => idOf[s]),
    rounds,
    champion: fin && fin.win ? fin.win : null,
  };
}

// The next round's games. Known entrants pair up; with reseeding, the highest seed left
// plays the lowest. When an entrant isn't decided yet, every way the open games could go is
// tried: an opponent that's the same either way is shown, one that depends on a single
// game is "winner of" that game, anything else is "lowest/highest seed left".
function nextRound(entrants, reseed, seedOf) {
  // The final: just the two who get there
  if (entrants.length === 2) return [[label(entrants[0]), label(entrants[1])]];
  if (!reseed) {
    const out = [];
    for (let i = 0; i < entrants.length; i += 2) out.push([label(entrants[i]), label(entrants[i + 1])]);
    return out;
  }
  const open = entrants.filter((e) => e.from && !e.open);
  if (entrants.some((e) => e.open)) {
    // Earlier round not set yet: only seeds that are certain can be named
    const half = entrants.length / 2;
    return Array.from({ length: half }, (_, i) => [i === 0 ? "top" : "next", i === 0 ? "lowest" : "highest"]);
  }
  const outcomes = [];
  (function walk(i, picked) {
    if (i === open.length) { outcomes.push(picked.slice()); return; }
    for (const w of open[i].from) { picked.push(w); walk(i + 1, picked); picked.pop(); }
  })(0, []);
  const pairingsPer = outcomes.map((pick) => {
    let k = 0;
    const ids = entrants.map((e) => (e.known !== undefined ? e.known : pick[k++])).sort((a, b) => seedOf[a] - seedOf[b]);
    const pairs = [];
    for (let i = 0; i < ids.length / 2; i++) pairs.push([ids[i], ids[ids.length - 1 - i]]);
    return pairs;
  });
  const half = entrants.length / 2;
  const out = [];
  for (let i = 0; i < half; i++) {
    const tops = new Set(pairingsPer.map((p) => p[i][0]));
    const bots = new Set(pairingsPer.map((p) => p[i][1]));
    out.push([describe(tops, open, i, "top"), describe(bots, open, i, "bottom")]);
  }
  return out;
}

function describe(set, open, i, side) {
  const vals = [...set];
  if (vals.length === 1) return vals[0];
  const game = open.find((g) => g.from.length === vals.length && g.from.every((x) => set.has(x)));
  if (game) return { winnerOf: game.from };
  return side === "bottom" ? (i === 0 ? "lowest" : "highest") : "next";
}

function label(e) {
  if (!e) return "next";
  if (e.known !== undefined) return e.known;
  if (e.open) return "advancer"; // the earlier game isn't set yet either
  return { winnerOf: e.from };
}
