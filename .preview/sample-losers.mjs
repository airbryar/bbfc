// Preview only: turns data/espn.json into made-up playoff weeks so the Losers view can be
// screenshotted. Mode "mid": Week 16 in progress. Mode "final": all three weeks done.
import fs from "node:fs";
import { computeOdds } from "../scripts/odds.mjs";
import { computeBracket } from "../scripts/bracket.mjs";

const mode = process.argv[2] || "mid";
const E = JSON.parse(fs.readFileSync("data/espn.json", "utf8"));
const proj = computeBracket(E, computeOdds(E), { preview: true });
const s = proj.seeds;
const reg = E.regSeasonWeeks || 14;
const rest = E.teams.slice().sort((a, b) => (a.seed || 99) - (b.seed || 99)).map((t) => t.id).filter((id) => !s.includes(id));
const seedOf = {};
s.forEach((id, i) => { seedOf[id] = i + 1; });
rest.forEach((id, i) => { seedOf[id] = s.length + i + 1; });
E.teams.forEach((t) => { t.seed = seedOf[t.id]; });

const fin = (p, h, hp, a, ap, t) => ({ p, w: hp > ap ? "H" : "A", h: [h, hp], a: [a, ap], t });
const [S1, S2, S3, S4, S5, S6] = s;
const [A, B, C, D, F, G] = rest;
const games = [
  fin(reg + 1, S3, 131.42, S6, 118.86, "W"),
  fin(reg + 1, S4, 109.18, S5, 124.6, "W"),
  fin(reg + 1, A, 121.06, B, 96.4, "L"),
  fin(reg + 1, C, 108.72, D, 88.14, "L"),
  fin(reg + 1, F, 114.3, G, 101.58, "L"),
];
let current = [];
if (mode === "mid") {
  E.currentWeek = reg + 2;
  current = [
    { h: [S1, 88.4, 121.0], a: [S5, 71.2, 112.5], t: "W" },
    { h: [S2, 64.0, 118.3], a: [S3, 79.6, 116.9], t: "W" },
    { h: [A, 70.12, 112.4], a: [D, 61.75, 110.2], t: "L" },
    { h: [B, 58.9, 105.1], a: [F, 39.1, 94.3], t: "L" },
    { h: [C, 44.2, 98.6], a: [G, 66.48, 108.9], t: "L" },
  ];
} else {
  E.currentWeek = reg + 3;
  games.push(
    fin(reg + 2, S1, 127.34, S5, 102.76, "W"),
    fin(reg + 2, S2, 126.52, S3, 140.08, "W"),
    fin(reg + 2, A, 112.4, D, 115.06, "L"),
    fin(reg + 2, B, 101.22, F, 92.18, "L"),
    fin(reg + 2, C, 99.84, G, 108.3, "L"),
    fin(reg + 3, S1, 133.7, S3, 121.24, "W"),
    fin(reg + 3, A, 104.5, G, 99.6, "L"),
    fin(reg + 3, B, 97.36, C, 110.12, "L"),
    fin(reg + 3, D, 93.48, F, 117.92, "L"),
  );
}
E.games = (E.games || []).filter((x) => x.p <= reg).concat(games);
E.playoffGames = games.map((x) => [x.p, x.h[0], x.a[0], x.t]).concat(current.map((m) => [E.currentWeek, m.h[0], m.a[0], m.t]));
E.current = current;
E.upcoming = [];
fs.writeFileSync("data/espn.json", JSON.stringify(E));
console.log("sample written:", mode);
