// Cancels a GitHub Pages deployment that's stuck partway, so it stops blocking new ones.
//
// Dec 13, 2026: a deploy reported success, but Pages left it at "purging_cdn". The live site
// stayed on the 8:48 AM version, and the next deploy was refused ("in progress deployment.
// Please cancel 0698464… first"). Updates run one at a time, so any Pages deployment that's
// still unfinished after 90 seconds belongs to a run that's already over: it's stuck.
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

try {
  const deployments = await api("/deployments?environment=github-pages&per_page=10");
  const seen = new Set();
  let cancelled = 0;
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
    try {
      await api(`/pages/deployments/${d.sha}/cancel`, "POST");
      cancelled++;
      console.log(`::warning::Cancelled a stuck Pages deployment (${d.sha.slice(0, 7)}, "${status}" for ${Math.round(ageS / 60)} min) so new ones can go out`);
    } catch (err) {
      console.log(`::warning::Couldn't cancel the stuck Pages deployment ${d.sha.slice(0, 7)} (${err.message})`);
    }
  }
  if (!cancelled) console.log("No stuck Pages deployments");
} catch (err) {
  console.log(`::warning::Couldn't check for stuck Pages deployments (${err.message})`);
}
