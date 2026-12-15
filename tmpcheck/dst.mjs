const league = { id: 965722644, season: 2026 };
const base = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${league.season}/segments/0/leagues/${league.id}`;
const headers = { Accept: "application/json", Cookie: `espn_s2=${process.env.ESPN_S2.trim()}; SWID=${process.env.ESPN_SWID.trim()}` };
const get = async (q) => (await fetch(base + q, { headers })).json();
const s = await get("?view=mSettings");
console.log("SCORING", JSON.stringify(s.settings.scoringSettings.scoringItems.map((i) => [i.statId, i.points, i.pointsOverrides])));
const per = s.status.currentMatchupPeriod;
const b = await get(`?view=mBoxscore&view=mMatchupScore&scoringPeriodId=${s.scoringPeriodId}`);
for (const m of b.schedule.filter((x) => x.matchupPeriodId === per)) for (const side of [m.home, m.away]) {
  if (!side) continue;
  for (const e of (side.rosterForCurrentScoringPeriod || {}).entries || []) {
    const p = e.playerPoolEntry.player;
    if (/D\/ST/.test(p.fullName) && e.lineupSlotId !== 20) {
      const st = (p.stats || []).find((x) => x.scoringPeriodId === s.scoringPeriodId && x.statSourceId === 0);
      console.log("DST", side.teamId, p.fullName, side.totalPointsLive, st && st.appliedTotal, JSON.stringify(st && st.stats), JSON.stringify(st && st.appliedStats));
    }
  }
}
