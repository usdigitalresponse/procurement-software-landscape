// Writes a page for each government, such as tx/index.html, and fills in the government
// picker in every page's header.
//
// Each page comes from _government.html. It has the government's name, rank, and score,
// and its own title, description, and link preview, so a shared link or a search result
// names the government. The page loads the same scripts as the landscape page, and
// assets/js/page.js shows the same details as the government's row on the landscape.
//
// The picker's choices go where index.html and _layouts/default.html (the scoring
// metrics page's layout) have <!-- government options -->, and in each government page.
//
// Both workflows run this in their copy of the repository when the site is built, after
// scripts/export-data.js, since it reads data.json, and before scripts/version-assets.js,
// which versions the pages' script and stylesheet URLs. None of the files it writes or
// changes are stored in the repository. Run from the repository folder with Node.js 22 or
// later:
//   node scripts/government-pages.js

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const TEMPLATE = path.join(ROOT, "_government.html");
const DATA = path.join(ROOT, "data.json");
const PICKER_FILES = ["index.html", "_layouts/default.html"];
const MARK = "<!-- government options -->";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// The page's folder name: the record's Abbreviation in lowercase, such as "tx".
const slug = r => String(r.Abbreviation ?? "").trim().toLowerCase();

// The picker's <option>s: every government, in alphabetical order, with the current one,
// if any, selected. Benchmark sites are named as such.
function pickerOptions(governments, current = "") {
  return [...governments]
    .filter(r => /^[a-z]{2}$/.test(slug(r)))
    .sort((a, b) => String(a.Government).localeCompare(String(b.Government)))
    .map(r => `<option value="${slug(r)}"${slug(r) === current ? " selected" : ""}>${esc(r.Government)}${r.Benchmark === true ? " (benchmark)" : ""}</option>`)
    .join("");
}

// One sentence on the government's rank and score, and one on its system.
function summary(r, ranked) {
  const score = `${r.Total} of 100 points`;
  const place = r.Benchmark === true ? `An international benchmark, not ranked, with ${score}.` : `Ranked ${r.Rank} of ${ranked}, with ${score}.`;
  const system = r["System name"] ? ` Its public solicitation website is ${esc(r["System name"])}${r.Vendor ? `, from ${esc(r.Vendor)}` : ""}.` : "";
  return place + system;
}

// The page's HTML: the template with its {{ }} values filled in. site is the published
// site's address, ending in "/".
function governmentPage(template, r, { ranked, site, governments }) {
  const code = slug(r);
  const name = String(r.Government);
  const values = {
    title: esc(name),
    description: esc(`How ${name}'s public solicitation website scores in the Procurement Software Landscape: ${r.Total} of 100 points.`),
    url: esc(`${site}${code}/`),
    image: esc(`${site}assets/preview.png`),
    name: esc(name),
    summary: summary(r, ranked),
    code,
    options: pickerOptions(governments, code),
  };
  const html = template.replace(/\{\{(\w+)\}\}/g, (m, key) => {
    if (!(key in values)) throw new Error(`_government.html: unknown value {{${key}}}.`);
    return values[key];
  });
  return html;
}

function main() {
  if (!fs.existsSync(DATA)) {
    console.error("data.json is missing. Run scripts/export-data.js first.");
    process.exit(1);
  }
  const { site, governments } = JSON.parse(fs.readFileSync(DATA, "utf8"));
  const template = fs.readFileSync(TEMPLATE, "utf8");
  const ranked = governments.filter(r => r.Benchmark !== true).length;
  let count = 0;
  for (const r of governments) {
    const code = slug(r);
    if (!/^[a-z]{2}$/.test(code)) throw new Error(`${r.Government}: no two-letter Abbreviation for its page.`);
    const dir = path.join(ROOT, code);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), governmentPage(template, r, { ranked, site, governments }));
    count++;
  }
  console.log(`Wrote ${count} government pages.`);
  const options = pickerOptions(governments);
  for (const file of PICKER_FILES) {
    const full = path.join(ROOT, file);
    const html = fs.readFileSync(full, "utf8");
    if (!html.includes(MARK)) throw new Error(`${file}: has no ${MARK} for the government picker.`);
    fs.writeFileSync(full, html.replace(MARK, options));
    console.log(`${file}: filled in the government picker.`);
  }
}

if (require.main === module) main();

module.exports = { slug, pickerOptions, summary, governmentPage, MARK, PICKER_FILES };
