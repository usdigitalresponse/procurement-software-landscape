// Builds a preview of the site from this folder's files and serves it at
// http://localhost:8000/, so you can see a change before it's published.
//
// The pages are written when the site is built (see scripts/build-pages.js), so opening
// index.html itself shows an empty landscape. This copies the site's files to _preview/,
// writes data.json, data.csv and the pages there, as the build does, and serves the
// folder. Nothing in the repository changes. It uses the Lighthouse scores in
// Procurement-Software-Landscape.yaml, since the published scores are stored elsewhere
// (see "Lighthouse scores" in README.md), and has no scan log, so the government pages
// show no weekly scans. The scoring metrics page is written by Jekyll when the site is
// published, so its link doesn't work in the preview.
//
// Run from the repository folder with Node.js 22 or later, then open the address it
// prints. Stop it with Ctrl+C. Run it again after a change to see it.
//   node scripts/preview.js [port]

const fs = require("fs");
const http = require("http");
const path = require("path");
const yaml = require("../assets/js/js-yaml.min.js");
const { CRITERIA } = require("../assets/js/metrics.js");
const { exportData } = require("./export-data.js");
const { buildPages } = require("./build-pages.js");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "_preview");
// The site's files the build uses. Jekyll leaves out _preview/, like every folder whose
// name starts with "_".
const FILES = ["index.html", "_government.html", "_layouts", "assets", "Procurement-Software-Landscape.yaml"];
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".csv": "text/csv; charset=utf-8", ".xml": "application/xml", ".yaml": "text/yaml; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpeg": "image/jpeg", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

function build(site) {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const f of FILES) fs.cpSync(path.join(ROOT, f), path.join(OUT, f), { recursive: true });
  const data = yaml.load(fs.readFileSync(path.join(ROOT, "Procurement-Software-Landscape.yaml"), "utf8"));
  const { json, csv } = exportData(data, CRITERIA, site);
  fs.writeFileSync(path.join(OUT, "data.json"), json);
  fs.writeFileSync(path.join(OUT, "data.csv"), csv);
  buildPages(OUT);
}

// The file in folder (by default _preview/) for an address's path, or null if the path
// can't be read, such as "%E0%A4%A", or leads outside the folder, such as "/../x".
function fileFor(pathname, folder = OUT) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = path.join(folder, decoded);
  return file === folder || file.startsWith(folder + path.sep) ? file : null;
}

function serve(port) {
  http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    let file = fileFor(url.pathname);
    if (!file) { res.writeHead(400, { "Content-Type": "text/plain" }).end("Bad address"); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      // Like GitHub Pages: a folder's address ends in "/", and shows its index.html.
      if (!url.pathname.endsWith("/")) { res.writeHead(301, { Location: url.pathname + "/" }).end(); return; }
      file = path.join(file, "index.html");
    }
    fs.readFile(file, (err, body) => {
      if (err) { res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found"); return; }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }).end(body);
    });
  }).listen(port, "127.0.0.1", () => console.log(`Serving the preview at http://localhost:${port}/ (Ctrl+C to stop).`));
}

if (require.main === module) {
  const port = Number(process.argv[2]) || 8000;
  try {
    build(`http://localhost:${port}/`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  serve(port);
}

module.exports = { build, fileFor };
