// The Losers Bracket (Dec 2026, Bryar's idea): the teams that miss the playoffs race over
// the playoff weeks (15-17), and the lowest total points over those weeks loses and takes
// the league's punishment (set each year in data/league.json, `losersBracket.punishment`).
// ESPN gives every non-playoff team a consolation game each playoff week (checked for
// 2023-2025), so each team's weekly points come from its game: final, live or still to play.
// Returns null until the playoff bracket exists (the regular season is over), or when
// `losersBracket` isn't in data/league.json.

function nextPow2(n) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

export function computeLosers(E, bracket, league) {
  const cfg = league && league.losersBracket;
  if (!E || !E.teams || !bracket || !cfg) return null;
  const reg = E.regSeasonWeeks || 14;
  const rounds = Math.log2(nextPow2(bracket.teams || E.playoffTeams || 6));
  const len = E.playoffLength || 1;
  const weeks = Array.from({ length: rounds * len }, (_, i) => reg + 1 + i);
  const inPlayoffs = new Set(bracket.seeds);
  const field = E.teams.filter((t) => !inPlayoffs.has(t.id));
  if (field.length < 2) return null;
  const seedOf = {};
  field.forEach((t) => { seedOf[t.id] = t.seed || null; }); // ESPN's seeds (7-12 once the season is over)

  // The week in progress counts as live only once someone has scored (Dec 2026: before
  // kickoff it read "Live" with red dots and named a projected last place from zeros)
  const curStarted = (E.current || []).some((m) => m.h[1] > 0 || m.a[1] > 0);
  // One team's week: { st: "final" | "live" | "pre", p: points, j: projection }
  function week(id, w) {
    const g = (E.games || []).find((x) => x.p === w && (x.h[0] === id || x.a[0] === id));
    if (g) return { st: "final", p: g.h[0] === id ? g.h[1] : g.a[1] };
    if (E.currentWeek === w) {
      const c = (E.current || []).find((m) => m.h[0] === id || m.a[0] === id);
      if (c) {
        const s = c.h[0] === id ? c.h : c.a;
        if (!curStarted) return { st: "pre", p: null, j: s[2] || 0 };
        return { st: "live", p: s[1] || 0, j: s[2] || 0 };
      }
    }
    return { st: w < E.currentWeek ? "final" : "pre", p: null };
  }

  const r2 = (n) => Math.round(n * 100) / 100;
  const rows = field.map((t) => {
    const wk = weeks.map((w) => week(t.id, w));
    const total = r2(wk.reduce((s, x) => s + (x.p || 0), 0));
    // Projected finish: points so far, plus this week's live projection where it's higher
    // than what's scored, plus nothing for weeks not started (everyone gets the same weeks)
    const proj = r2(wk.reduce((s, x) => s + (x.st === "live" ? Math.max(x.p, x.j || 0) : x.p || 0), 0));
    return { id: t.id, seed: seedOf[t.id], weeks: wk, total, proj };
  });

  const started = rows.some((r) => r.weeks.some((x) => x.st !== "pre" && x.p));
  const done = rows.every((r) => r.weeks.every((x) => x.st === "final"));
  const live = rows.some((r) => r.weeks.some((x) => x.st === "live"));
  // Highest total first, so last place sits at the bottom; before Week 15, seed order
  // (ties, like everyone on 0 early in Week 15, go by projection, then seed)
  const order = (key) => rows.slice().sort((a, b) => (started ? b[key] - a[key] || b.proj - a.proj : 0) || (a.seed || 99) - (b.seed || 99));
  const byTotal = order("total");
  const byProj = order("proj");
  const last = byTotal[byTotal.length - 1];
  const projLast = byProj[byProj.length - 1];
  const nowWeek = weeks.find((w) => w === E.currentWeek) || null;
  // The last playoff week that's final for everyone
  const through = weeks.filter((w, k) => rows.every((r) => r.weeks[k].st === "final" && r.weeks[k].p != null)).pop() || null;

  return {
    weeks,
    punishment: cfg.punishment || null,
    projected: !!bracket.projected,
    started,
    done,
    live,
    nowWeek,
    through,
    rows: byTotal.map((r) => r.id),
    teams: Object.fromEntries(rows.map((r) => [r.id, r])),
    last: started ? last.id : null,
    loser: done ? last.id : null,
    // How far last place trails the next team up, now and projected
    gap: started ? r2(byTotal[byTotal.length - 2].total - last.total) : null,
    projLast: live ? projLast.id : null,
    projGap: live ? r2(byProj[byProj.length - 2].proj - projLast.proj) : null,
  };
}
