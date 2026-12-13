// Run at the end of every "Update the BBFC site" run: starts the score keeper (keeper.mjs) if
// no copy of it is running or queued. Never fails the run.
const API = process.env.GITHUB_API_URL || "https://api.github.com";
const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GH_TOKEN;
const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
const ACTIVE = new Set(["queued", "in_progress", "waiting", "requested", "pending"]);

try {
  const r = await fetch(`${API}/repos/${repo}/actions/workflows/keeper.yml/runs?per_page=10`, { headers, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const running = (await r.json()).workflow_runs.find((run) => ACTIVE.has(run.status));
  if (running) {
    console.log(`Score keeper is running (run ${running.id})`);
  } else {
    let ok = false;
    for (const s of [0, 5, 10]) {
      if (s) await new Promise((done) => setTimeout(done, s * 1000));
      const d = await fetch(`${API}/repos/${repo}/actions/workflows/keeper.yml/dispatches`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ref: "main" }),
        signal: AbortSignal.timeout(15000),
      }).catch(() => null);
      if (d && d.ok) { ok = true; break; }
    }
    console.log(ok ? "Score keeper wasn't running; started it" : "::warning::Score keeper wasn't running and couldn't be started; the next run tries again");
  }
} catch (err) {
  console.log(`::warning::Couldn't check the score keeper (${err.message})`);
}
