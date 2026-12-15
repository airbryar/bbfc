const base = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/965722644`;
const headers = { Accept: "application/json", Cookie: `espn_s2=${process.env.ESPN_S2.trim()}; SWID=${process.env.ESPN_SWID.trim()}` };
const get = async (q) => (await fetch(base + q, { headers })).json();
const a = await get("?view=mTeam&view=mStandings&view=mMatchupScore&view=mSettings");
console.log("STATUS", a.status.currentMatchupPeriod, a.scoringPeriodId, a.status.latestScoringPeriod, a.status.finalScoringPeriod);
for (const m of a.schedule.filter((x) => x.matchupPeriodId >= 14 && x.away)) console.log("GAME", m.matchupPeriodId, m.playoffTierType, m.winner, m.home.teamId, m.home.totalPoints, m.away.teamId, m.away.totalPoints);
for (const t of a.teams) console.log("TEAM", t.id, t.name, t.playoffSeed, t.record.overall.wins, t.record.overall.losses, t.record.overall.pointsFor);
