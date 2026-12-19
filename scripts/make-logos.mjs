// Turns the pictures in team-pictures/ into small square images for the site.
// Name each picture after its team, like "the-silly-geese.jpg". Teams without
// a picture get an initials badge on the site.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";

const SRC = "team-pictures";
const OUT = "site/logos";
const KINDS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".heic", ".heif"];

const teams = JSON.parse(fs.readFileSync("data/espn.json", "utf8")).teams;
const slug = (s) => s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// A picture can be named after a team's current name or any name it has had this
// season (kept in data/alerts-sent.json), so a team that renames itself keeps its
// picture. One named after the current name wins over an older one.
const byId = Object.fromEntries(teams.map((t) => [String(t.id), t]));
const bySlug = {};
let earlier = {};
try {
  earlier = JSON.parse(fs.readFileSync("data/alerts-sent.json", "utf8")).teamNames || {};
} catch {}
for (const [id, names] of Object.entries(earlier)) {
  if (!byId[id]) continue;
  for (const n of names) if (!(slug(n) in bySlug)) bySlug[slug(n)] = { team: byId[id], rank: 1 };
}
for (const t of teams) bySlug[slug(t.name)] = { team: t, rank: 2 };

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const map = {};
const rankOf = {};
const notes = [];
for (const file of fs.readdirSync(SRC).sort()) {
  const ext = path.extname(file).toLowerCase();
  if (!KINDS.includes(ext)) continue;
  const hit = bySlug[slug(path.basename(file, path.extname(file)))];
  if (!hit) {
    notes.push(`"${file}" doesn't match a team name, so it was skipped`);
    continue;
  }
  const { team, rank } = hit;
  if ((rankOf[team.id] || 0) > rank) {
    console.log(`${team.name}: skipped "${file}" (an earlier team name; there's a picture with the current one)`);
    continue;
  }
  try {
    const img = await sharp(path.join(SRC, file), { animated: false })
      .rotate()
      .resize(128, 128, { fit: "cover", position: "attention" })
      .webp({ quality: 80 })
      .toBuffer();
    const name = `${team.id}.webp`;
    fs.writeFileSync(path.join(OUT, name), img);
    const v = crypto.createHash("sha1").update(img).digest("hex").slice(0, 8);
    if (rankOf[team.id] === rank) notes.push(`more than one picture for ${team.name}; using "${file}"`);
    map[team.id] = `logos/${name}?v=${v}`;
    rankOf[team.id] = rank;
    console.log(`${team.name}: ${file}`);
  } catch (err) {
    notes.push(`couldn't read "${file}" (${err.message.split("\n")[0]}); try saving it as a JPG or PNG`);
  }
}

fs.writeFileSync("data/logos.json", JSON.stringify(map, null, 2) + "\n");

// Keep the folder's instructions in step with the current team names.
const rows = teams
  .slice()
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((t) => `| ${t.name} | \`${slug(t.name)}.jpg\` | ${map[t.id] ? "Yes" : "No, shows initials"} |`);
fs.writeFileSync(
  `${SRC}/README.md`,
  `# Team pictures

To give a team a picture, upload an image here named after the team.
JPG or PNG works best. Any size is fine; the site trims it to a square.

1. Tap **Add file**, then **Upload files**
2. Add the picture, named as below (the ending can be .jpg, .png or .webp)
3. Tap **Commit changes**

The site shows it within a couple of minutes. To go back to the initials
badge, delete the team's picture from this folder.

| Team | File name | Has a picture |
| --- | --- | --- |
${rows.join("\n")}
`
);

for (const n of notes) console.log(`::warning::${n}`);
console.log(`${Object.keys(map).length} team pictures ready`);
