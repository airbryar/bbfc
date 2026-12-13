// During game windows, starts the next update as soon as this one finishes,
// so scores refresh about once a minute instead of every 5 minutes.
// Outside game windows (or if ESPN couldn't be read) it does nothing, and the
// regular schedule takes over again.
//
// If this chain ever stops (a failed hand-off, or no run to start it at kickoff, as on
// Dec 13, 2026), the score keeper (keeper.mjs) starts a fresh run within about 2 minutes.
import fs from "node:fs";
import { gameWindow } from "./game-window.mjs";

const league = JSON.parse(fs.readFileSync("data/league.json", "utf8"));
if (league.liveEveryMinute === false) {
  console.log("Minute-by-minute updates are turned off in data/league.json");
  process.exit(0);
}
if (!fs.existsSync(".espn-ok")) {
  console.log("ESPN wasn't read this run, so not starting another right away");
  process.exit(0);
}

// Game windows (Eastern time) live in game-window.mjs, shared with keeper.mjs. Saturdays use
// this week's lineups (data/lineups.json, written earlier in the run).
let lineupsText = "";
try {
  lineupsText = fs.readFileSync("data/lineups.json", "utf8");
} catch {}
const { live, label } = gameWindow(new Date(), lineupsText);

if (!live) {
  console.log(`Not a game window (${label}); back to the regular schedule`);
  process.exit(0);
}

// Pace it to about one update a minute, counting from when this run read ESPN.
const readAt = new Date(fs.readFileSync(".espn-ok", "utf8").trim()).getTime();
const waitMs = Math.max(0, 50000 - (Date.now() - readAt));
if (waitMs) await new Promise((done) => setTimeout(done, waitMs));

// Dec 7, 2026: this single request failed outright at the Monday night kickoff (8:23 PM ET),
// and nothing ran again for hours. GitHub's backup schedule had been firing only a few times
// a day, so the chain is what keeps scores moving. Try several times before giving up, and
// fail the step (one email from GitHub) only when every try fails.
const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GH_TOKEN;
const WAITS = [0, 5, 10, 20, 30]; // seconds before each try
let why = "";
for (const s of WAITS) {
  if (s) await new Promise((done) => setTimeout(done, s * 1000));
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/update.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(15000),
    });
    if (r.ok) {
      console.log(`Game window (${label}): next update queued`);
      process.exit(0);
    }
    why = `GitHub answered ${r.status}`;
  } catch (err) {
    why = (err.cause && err.cause.code) || err.message;
  }
  console.log(`Couldn't queue the next update (${why})`);
}
console.log(`::error::Couldn't queue the next update after ${WAITS.length} tries (${why}). Scores wait for the next scheduled run.`);
process.exit(1);
