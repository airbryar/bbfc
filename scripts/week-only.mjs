// One playoff week's points only (Dec 24, 2026). From the second playoff week on, ESPN's
// totals for the consolation games carry the earlier playoff weeks along: in Week 16, After
// Bowers' starters had 0.1 while ESPN's total for them read 119.56 (their 119.46 from Week 15
// plus 0.1). The site adds the weeks up itself, so Week 15 was counted twice in the Losers
// Bracket. This takes the earlier weeks back out of ESPN's schedule entries, in place.
//
// It only ever removes an amount that matches what the team scored in its earlier playoff
// weeks, checked against the week's real points (the starters' points, or ESPN's per-week
// points once a game is final). Title games aren't carried, so nothing changes for them.

const BENCH = 20, IR = 21;
const num = (x) => typeof x === "number" && Number.isFinite(x);
const r2 = (n) => Math.round(n * 100) / 100;
const totalOf = (s) => (num(s.totalPointsLive) ? s.totalPointsLive : s.totalPoints || 0);
const projOf = (s) => (num(s.totalProjectedPointsLive) ? s.totalProjectedPointsLive : s.totalProjectedPoints);

function starterPoints(s) {
  const entries = (s.rosterForCurrentScoringPeriod || {}).entries;
  if (!entries || !entries.length) return null;
  return entries.filter((e) => e.lineupSlotId !== BENCH && e.lineupSlotId !== IR)
    .reduce((sum, e) => sum + ((e.playerPoolEntry || {}).appliedStatTotal || 0), 0);
}

// What the team really scored in week w, if ESPN's answer says; null if it doesn't
function realPoints(m, s, w) {
  const byWeek = (s.pointsByScoringPeriod || {})[w];
  if (m.winner && m.winner !== "UNDECIDED") return num(byWeek) ? byWeek : starterPoints(s);
  return starterPoints(s);
}

function takeOut(s, carry) {
  for (const k of ["totalPointsLive", "totalPoints", "totalProjectedPointsLive", "totalProjectedPoints"]) {
    if (num(s[k]) && s[k] >= carry - 0.01) s[k] = Math.max(0, r2(s[k] - carry));
  }
}

// schedule: ESPN's schedule entries. reg: the last regular-season week.
// earlier: { teamId: [points, ...] } from the playoff weeks before the ones in `schedule`,
// newest first (see earlierPoints), when `schedule` is a single week. Returns how many scores
// it corrected; a corrected game is marked `carried`, since ESPN's winner went by the totals.
export function weekOnly(schedule, reg, earlier = {}) {
  const past = {};
  for (const id of Object.keys(earlier)) past[id] = earlier[id].slice();
  const games = (schedule || []).filter((m) => m.away && m.home && m.matchupPeriodId > reg);
  const weeks = [...new Set(games.map((m) => m.matchupPeriodId))].sort((a, b) => a - b);
  let fixed = 0;
  for (const w of weeks) {
    const sides = games.filter((m) => m.matchupPeriodId === w).flatMap((m) => [m.home, m.away].map((s) => ({ m, s })));
    const unsure = [];
    for (const { m, s } of sides) {
      const before = past[s.teamId] || [];
      if (!before.length) continue;
      const real = realPoints(m, s, w);
      if (real == null) { unsure.push({ m, s, before }); continue; }
      const extra = totalOf(s) - real;
      // The leftover has to be last week's points, or the last two weeks' together, and so on
      let sum = 0;
      for (const p of before) {
        sum += p;
        if (sum >= 20 && Math.abs(extra - sum) < 3) { takeOut(s, extra); m.carried = true; fixed++; break; }
      }
    }
    // No per-week points in the answer: go by the whole consolation group. Carried totals all
    // start from last week's points, and together run far above a normal week's scoring.
    const group = unsure.filter((x) => x.m.playoffTierType === "LOSERS_CONSOLATION_LADDER");
    if (group.length >= 4) {
      const all = (x) => x.before.reduce((a, b) => a + b, 0);
      const undecided = (x) => !x.m.winner || x.m.winner === "UNDECIDED";
      const size = group.reduce((a, x) => a + (undecided(x) && num(projOf(x.s)) ? projOf(x.s) : totalOf(x.s)), 0);
      const normal = group.reduce((a, x) => a + all(x) / x.before.length, 0);
      const had = group.reduce((a, x) => a + all(x), 0);
      if (group.every((x) => totalOf(x.s) >= all(x) - 0.01) && size > had + normal / 2) {
        for (const x of group) { takeOut(x.s, all(x)); x.m.carried = true; fixed++; }
      }
    }
    // This week's points are now "earlier points" for the week after
    for (const { m, s } of sides) if (m.winner && m.winner !== "UNDECIDED") (past[s.teamId] = past[s.teamId] || []).unshift(totalOf(s));
  }
  return fixed;
}

// Each team's points in the finished playoff weeks before week w, newest first
export function earlierPoints(schedule, reg, w) {
  const out = {};
  (schedule || []).filter((m) => m.away && m.home && m.matchupPeriodId > reg && m.matchupPeriodId < w && m.winner && m.winner !== "UNDECIDED")
    .sort((x, y) => y.matchupPeriodId - x.matchupPeriodId)
    .forEach((m) => [m.home, m.away].forEach((s) => (out[s.teamId] = out[s.teamId] || []).push(s.totalPoints || 0)));
  return out;
}

// "H", "A" or "T". A game whose totals were corrected goes by that week's own points
export function winnerOf(m) {
  if (m.carried) return m.home.totalPoints > m.away.totalPoints ? "H" : m.away.totalPoints > m.home.totalPoints ? "A" : "T";
  return m.winner === "HOME" ? "H" : m.winner === "AWAY" ? "A" : "T";
}
