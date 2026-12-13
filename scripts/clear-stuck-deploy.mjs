// Cancels a GitHub Pages deployment that's stuck partway, so it stops blocking new ones.
//
// Dec 13, 2026: a deploy reported success, but Pages left it at "purging_cdn". The live site
// stayed on the 8:48 AM version, and the next deploy was refused ("in progress deployment.
// Please cancel 0698464… first"). Updates run one at a time, so any Pages deployment that's
// still unfinished after 90 seconds belongs to a run that's already over: it's stuck.
//
// Looking a deployment up by commit isn't reliable when that commit was deployed more than
// once (the same afternoon, 36a4736 read "succeed" while Pages refused every deploy because
// it was "in progress"). So it also reads Pages' own refusal ("…in progress deployment.
// Please cancel <commit> first…") from this run's error annotations, or the last finished
// run's if this run's aren't posted yet, and cancels exactly the commit Pages names.
//
// Runs only when a deploy failed or the live site didn't change. Never fails the run.
const API = process.env.GITHUB_API_URL || "https://api.github.com";
const repo = process.env.GITHUB_REPOSITORY;
const headers = { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
const STUCK_S = 90;

async function api(path, method = "GET") {
  const r = await fetch(`${API}/repos/${repo}${path}`, { method, headers, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${path}: GitHub answered ${r.status}`);
  return r.status === 204 || method !== "GET" ? null : r.json();
}

async function cancel(sha, why) {
  try {
    await api(`/pages/deployments/${sha}/cancel`, "POST");
    console.log(`::warning::Cancelled a stuck Pages deployment (${sha.slice(0, 7)}, ${why}) so new ones can go out`);
    return true;
  } catch (err) {
    console.log(`::warning::Couldn't cancel the stuck Pages deployment ${sha.slice(0, 7)} (${err.message})`);
    return false;
  }
}

// Commits Pages named in "Please cancel <commit> first" refusals
async function namedBlockers(runId) {
  const jobs = await api(`/actions/runs/${runId}/jobs`);
  const found = new Set();
  for (const job of jobs.jobs || []) {
    const path = job.check_run_url.replace(/^https?:\/\/[^/]+\/repos\/[^/]+\/[^/]+/, "");
    for (const a of await api(`${path}/annotations?per_page=50`)) {
      for (const m of (a.message || "").matchAll(/Please cancel ([0-9a-f]{40}) first/g)) found.add(m[1]);
    }
  }
  return [...found];
}

let cancelled = 0;
const done = new Set();
try {
  let named = await namedBlockers(process.env.GITHUB_RUN_ID);
  let from = "this run";
  if (!named.length) {
    // This run's annotations may not be posted yet; the last finished run's are
    const runs = await api("/actions/workflows/update.yml/runs?status=completed&per_page=5");
    const last = (runs.workflow_runs || []).find((r) => r.conclusion !== "cancelled" && String(r.id) !== String(process.env.GITHUB_RUN_ID));
    if (last && Date.now() - Date.parse(last.updated_at) < 5 * 60000) {
      named = await namedBlockers(last.id);
      from = "the last run";
    }
  }
  for (const sha of named) {
    if (await cancel(sha, `Pages refused new deploys until it's cancelled, per ${from}`)) cancelled++;
    done.add(sha);
  }
} catch (err) {
  console.log(`Couldn't read Pages' refusal messages (${err.message})`);
}

try {
  const deployments = await api("/deployments?environment=github-pages&per_page=10");
  const seen = new Set(done);
  for (const d of deployments) {
    if (seen.has(d.sha) || seen.size >= 5) continue;
    seen.add(d.sha);
    const ageS = (Date.now() - Date.parse(d.created_at)) / 1000;
    let status;
    try {
      status = (await api(`/pages/deployments/${d.sha}`)).status;
    } catch (err) {
      console.log(`Couldn't read ${d.sha.slice(0, 7)} (${err.message})`);
      continue;
    }
    // Only a status Pages names as unfinished (e.g. "purging_cdn", "deployment_queued").
    // A blank or unknown answer is left alone.
    const unfinished = typeof status === "string" && status !== "" && status !== "succeed" && !/fail|error|cancel|lost/i.test(status);
    if (!unfinished || ageS < STUCK_S) continue;
    if (await cancel(d.sha, `"${status}" for ${Math.round(ageS / 60)} min`)) cancelled++;
  }
  if (!cancelled) console.log("No stuck Pages deployments");
} catch (err) {
  console.log(`::warning::Couldn't check for stuck Pages deployments (${err.message})`);
}
