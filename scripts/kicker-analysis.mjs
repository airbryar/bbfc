// One-time analysis (temporary branch): each team's starting kicker points per week.
const LEAGUE = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/965722644";
const headers = { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; BBFC-analysis)", Cookie: `espn_s2=${(process.env.ESPN_S2 || "").trim()}; SWID=${(process.env.ESPN_SWID || "").trim()}` };
async function get(url, filter) {
  for (let a = 1; ; a++) {
    try {
      const r = await fetch(url, { headers: { ...headers, "X-Fantasy-Filter": JSON.stringify(filter) }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      return await r.json();
    } catch (e) { if (a >= 3) throw e; await new Promise((d) => setTimeout(d, 2000)); }
  }
}
const r2 = (n) => Math.round((n || 0) * 100) / 100;
const out = {};
for (let w = 1; w <= 14; w++) {
  const d = await get(`${LEAGUE}?view=mMatchupScore&view=mScoreboard&scoringPeriodId=${w}`, { schedule: { filterMatchupPeriodIds: { value: [w] } } });
  out[w] = {};
  for (const m of d.schedule || []) {
    if (m.matchupPeriodId !== w) continue;
    for (const side of [m.home, m.away]) {
      if (!side) continue;
      const ros = side.rosterForCurrentScoringPeriod || side.rosterForMatchupPeriod || { entries: [] };
      const starters = (ros.entries || []).filter((e) => e.lineupSlotId !== 20 && e.lineupSlotId !== 21);
      const k = starters.filter((e) => e.lineupSlotId === 17);
      out[w][side.teamId] = {
        total: r2(starters.reduce((s, e) => s + ((e.playerPoolEntry || {}).appliedStatTotal || 0), 0)),
        espnTotal: r2(side.totalPoints),
        k: r2(k.reduce((s, e) => s + ((e.playerPoolEntry || {}).appliedStatTotal || 0), 0)),
        kName: k.map((e) => ((e.playerPoolEntry || {}).player || {}).fullName || "").join(", ") || null,
      };
    }
  }
  console.log(`Week ${w}: ${Object.keys(out[w]).length} teams`);
}
console.log("KICKERS_JSON:" + JSON.stringify(out));
