// Preview only: turns data/espn.json into a made-up finished bracket (champion crowned),
// seeded the same way the projected preview is, so Bryar can see every state of the view.
import fs from "node:fs";
import { computeOdds } from "../scripts/odds.mjs";
import { computeBracket } from "../scripts/bracket.mjs";

const E = JSON.parse(fs.readFileSync("data/espn.json", "utf8"));
const proj = computeBracket(E, computeOdds(E), { preview: true });
const s = proj.seeds; // team ids, seed order
const reg = E.regSeasonWeeks || 14;
const rest = E.teams.map((t) => t.id).filter((id) => !s.includes(id));
const seedOf = {};
s.forEach((id, i) => { seedOf[id] = i + 1; });
rest.forEach((id, i) => { seedOf[id] = s.length + i + 1; });
E.teams.forEach((t) => { t.seed = seedOf[t.id]; });

const g = (p, h, hp, a, ap) => ({ p, w: hp > ap ? "H" : "A", h: [h, hp], a: [a, ap], t: "W" });
const [S1, S2, S3, S4, S5, S6] = s;
E.games = (E.games || []).filter((x) => x.p <= reg).concat([
  g(reg + 1, S3, 131.42, S6, 118.86), // 3 beats 6
  g(reg + 1, S4, 109.18, S5, 124.6), // 5 upsets 4
  g(reg + 2, S1, 127.34, S5, 102.76), // reseeded: 1 plays the lowest seed left
  g(reg + 2, S2, 126.52, S3, 140.08), // 3 upsets 2
  g(reg + 3, S1, 133.7, S3, 121.24), // 1 wins it all
]);
E.playoffGames = E.games.filter((x) => x.p > reg).map((x) => [x.p, x.h[0], x.a[0], "W"]);
E.currentWeek = reg + 3;
E.current = [];
E.upcoming = [];
fs.writeFileSync("data/espn.json", JSON.stringify(E));
console.log("sample bracket written");
