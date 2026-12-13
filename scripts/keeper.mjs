// The score keeper (Dec 13, 2026). GitHub's schedule is unreliable for this repo: on Dec 13
// it fired nothing from 8:48 AM until after the 1 PM kickoffs, so the minute-by-minute chain
// (next-run.mjs) never started and scores sat frozen. Bryar wanted that never to happen again.
//
// This runs as one long job (keeper.yml) and checks the "Update the BBFC site" runs every
// 30 seconds. When nothing is running or queued and the last update finished too long ago,
// it starts one:
//   - in a game window: 100 seconds (the chain normally hands off with no gap at all), and
//     that run picks the minute-by-minute chain back up
//   - otherwise: 60 minutes, in place of the hourly schedule
//   - if the last 3 updates all failed: every 15 minutes, so a real outage isn't hammered
// It never fails (a failed run emails Bryar). After about 5.5 hours it starts a fresh copy of
// itself and stops, since a GitHub job can't run past 6 hours. If two copies are ever running,
// the older one steps aside. Every update run also starts a keeper if none is running
// (ensure-keeper.mjs), and keeper.yml's own schedule is one more backup.
import fs from "node:fs";
import { gameWindow } from "./game-window.mjs";

const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GH_TOKEN;
const RUN_ID = Number(process.env.GITHUB_RUN_ID || 0);
const API = process.env.GITHUB_API_URL || "https://api.github.com";
const LIVE_LINEUPS = process.env.LIVE_LINEUPS_URL || "https://airbryar.github.io/bbfc/data/lineups.json";

const TICK_S = Number(process.env.KEEPER_TICK_S || 30);
const LIFETIME_MIN = Number(process.env.KEEPER_LIFETIME_MIN || 330); // then hand off
const HARD_STOP_MIN = Number(process.env.KEEPER_HARD_STOP_MIN || 350); // job timeout is 355
const LIVE_GAP_S = 100;
const IDLE_GAP_MIN = 60;
const FAILING_GAP_MIN = 15;
const QUIET_MIN = 5; // when liveEveryMinute is off, game windows refresh every 5 minutes
const DRY = !!process.env.KEEPER_DRY;

const league = JSON.parse(fs.readFileSync("data/league.json", "utf8"));
const everyMinute = league.liveEveryMinute !== false;

const started = Date.now();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const minutes = (ms) => (ms / 60000).toFixed(1);
const stamp = () => new Date().toISOString().slice(11, 19) + "Z";
const log = (msg) => console.log(`${stamp()} ${msg}`);

async function api(path, { method = "GET", body } = {}) {
  try {
    const r = await fetch(`${API}/repos/${repo}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return { ok: false, why: `GitHub answered ${r.status}` };
    return { ok: true, data: r.status === 204 ? null : await r.json() };
  } catch (err) {
    return { ok: false, why: (err.cause && err.cause.code) || err.message };
  }
}

async function dispatch(workflow, inputs) {
  if (DRY) {
    log(`(dry run) would start ${workflow}`);
    return true;
  }
  let why = "";
  for (const s of [0, 5, 10, 20]) {
    if (s) await sleep(s * 1000);
    const r = await api(`/actions/workflows/${workflow}/dispatches`, { method: "POST", body: { ref: "main", ...(inputs ? { inputs } : {}) } });
    if (r.ok) return true;
    why = r.why;
  }
  log(`Couldn't start ${workflow} (${why}); trying again shortly`);
  return false;
}

// This week's lineups from the live site, for Saturday game windows. Refreshed every 15 minutes.
let lineupsText = "";
let lineupsAt = 0;
async function lineups() {
  if (Date.now() - lineupsAt < 15 * 60000) return lineupsText;
  lineupsAt = Date.now();
  try {
    const r = await fetch(`${LIVE_LINEUPS}?ts=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (r.ok) lineupsText = await r.text();
  } catch {}
  return lineupsText;
}

// Step aside if a newer keeper is running (a fresh hand-off, a new version of this script
// or a scheduled backup start), so only one is ever starting updates.
async function newerKeeper() {
  const r = await api(`/actions/workflows/keeper.yml/runs?status=in_progress&per_page=10`);
  if (!r.ok) return null;
  return r.data.workflow_runs.find((run) => run.id > RUN_ID) || null;
}

const ACTIVE = new Set(["queued", "in_progress", "waiting", "requested", "pending"]);
let lastDispatch = 0;
let lastHeartbeat = 0;
let lastCheckedKeepers = 0;
let handingOff = false;

log(`Score keeper started (run ${RUN_ID}); checking updates every ${TICK_S} seconds`);

while (true) {
  const age = Date.now() - started;

  // Hand off to a fresh keeper before GitHub's 6-hour job limit
  if (age > LIFETIME_MIN * 60000) {
    if (!handingOff) log("Time to hand off to a fresh score keeper");
    handingOff = true;
    if (await dispatch("keeper.yml")) {
      log("Started a fresh score keeper; this one is done");
      break;
    }
    if (age > HARD_STOP_MIN * 60000) {
      log("::warning::Couldn't start a fresh score keeper. The next update run will start one.");
      break;
    }
  }

  if (Date.now() - lastCheckedKeepers > 60000) {
    lastCheckedKeepers = Date.now();
    const newer = await newerKeeper();
    if (newer) {
      log(`A newer score keeper is running (run ${newer.id}); this one is stepping aside`);
      break;
    }
  }

  const { live, label } = gameWindow(new Date(), await lineups(), { unknownSaturday: true });
  const r = await api(`/actions/workflows/update.yml/runs?per_page=10`);
  if (r.ok) {
    const runs = r.data.workflow_runs;
    const active = runs.find((run) => ACTIVE.has(run.status));
    const finished = runs.filter((run) => run.status === "completed" && run.conclusion !== "cancelled" && run.conclusion !== "skipped");
    const lastEnd = Math.max(0, ...finished.map((run) => Date.parse(run.updated_at)));
    const failing = finished.length >= 3 && finished.slice(0, 3).every((run) => run.conclusion === "failure");
    const sinceEnd = Date.now() - lastEnd;

    let gap = live ? (everyMinute ? LIVE_GAP_S * 1000 : QUIET_MIN * 60000) : IDLE_GAP_MIN * 60000;
    if (failing) gap = Math.max(gap, FAILING_GAP_MIN * 60000);

    if (Date.now() - lastHeartbeat > 30 * 60000) {
      lastHeartbeat = Date.now();
      log(`${label}: ${live ? "game window" : "between games"}; last update finished ${minutes(sinceEnd)} min ago${active ? `, one ${active.status}` : ""}`);
    }

    // Give a just-started run time to show up in the list before starting another
    if (!active && sinceEnd > gap && Date.now() - lastDispatch > 90000) {
      lastDispatch = Date.now();
      const why = live ? `game window and no update for ${minutes(sinceEnd)} min` : `no update for ${minutes(sinceEnd)} min`;
      if (await dispatch("update.yml")) log(`${label}: started an update (${why}${failing ? "; recent runs failed" : ""})`);
    }
  } else {
    log(`Couldn't list the update runs (${r.why})`);
  }

  if (process.env.KEEPER_ONCE) break;
  await sleep(TICK_S * 1000);
}
