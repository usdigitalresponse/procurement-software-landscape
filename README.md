# Procurement Software Landscape

This project evaluates and scores the websites that procurement agencies in U.S. states, territories, and DC use to publicly advertise contracting opportunities, like requests for proposals (RFPs) and invitations to bid (ITBs), to potential vendors and the public.

**View the landscape: https://usdigitalresponse.github.io/procurement-software-landscape/**

**Get the data:** [JSON](https://usdigitalresponse.github.io/procurement-software-landscape/data.json) or [CSV](https://usdigitalresponse.github.io/procurement-software-landscape/data.csv). See [Using the data](#using-the-data).

Each site is scored out of 100 points on whether its notices are easy to find, share, and use: direct links to the notices list and to individual postings, contact details, project summaries, data exports, access to documents without registration, local listings, Google Lighthouse performance and accessibility, and whether the government uses a web design system and publishes a data standard. See [Scoring-Metrics.md](./Scoring-Metrics.md) for what each metric means, how it is scored, and why it matters.

## What's in this repository

| File | Purpose |
|---|---|
| [`Procurement-Software-Landscape.yaml`](./Procurement-Software-Landscape.yaml) | The data: one record per government, with links and answers to each metric. The points are worked out from the answers. |
| [`index.html`](./index.html) | The landscape page, with the map and the list of sites. The build writes them in as HTML, where the page has `<!-- build: … -->` markers, so the page works without JavaScript. See [The pages](#the-pages). |
| [`Scoring-Metrics.md`](./Scoring-Metrics.md) | The scoring methodology, published as the site's Scoring metrics page. |
| `_layouts/default.html` | The page layout GitHub Pages uses for `Scoring-Metrics.md` and `404.html`. |
| `404.html` | The "page not found" page, shown for any address that has no page. |
| `_config.yml` | Jekyll settings: leaves the scripts, tests, and other repository files out of the published site. |
| `_government.html` | The template for each government's page, such as `tx/`. Not published itself. See [The pages](#the-pages). |
| `assets/js/scoring.js` | The scoring rules, which turn a record's answers into points. The build, the scripts, and the landscape page's optional script all use it. |
| `assets/js/metrics.js` | The list of metrics: each one's answer field, points field, maximum points, label, and heading in `Scoring-Metrics.md`. The build, the scripts, and the landscape page's optional script all use it. See [Points](#points). |
| `assets/js/export.js` | Ranks the governments and writes the rows of `data.json` and `data.csv`. The build and the landscape page's Download CSV button both use it. See [Using the data](#using-the-data). |
| `assets/js/page-logic.js` | The landscape's logic that doesn't write HTML: filtering and sorting the list, the summary figures, the map's colors, and the filters saved in the page address. The build and `assets/js/filters.js` both use it, and the tests check it. |
| `assets/js/filters.js` | The landscape page's only script, and an optional one: it adds search, filters, sorting, a CSV download of the filtered list, and each government's details opened in the list, loaded from its page. The page works without it. See [The pages](#the-pages). |
| `assets/js/map-layout.js` | Each government's position on the landscape page's map. Used only by the build, so it isn't published. See [The map](#the-map). |
| `assets/js/js-yaml.min.js` | [js-yaml](https://github.com/nodeca/js-yaml) 4.3.2 (MIT license), used by the scripts and tests to read the data file. It isn't published. See [Automatic checks](#automatic-checks) for how to update it. |
| `assets/css/` | The pages' styles: `landscape.css` for the landscape page and `scoring-metrics.css` for the Scoring metrics page. Keep the parts they share, such as the colors, fonts, header, and footer, in step. |
| `assets/fonts/` | [Inter](https://github.com/rsms/inter) and [Lora](https://github.com/cyrealtype/Lora-Cyrillic), the site's fonts, Latin characters only, from Google Fonts. Both are under the SIL Open Font License; the license files are in the same folder. |
| `scripts/check-data.js` | Checks the data file against the scoring rules. See [Automatic checks](#automatic-checks). |
| `scripts/lighthouse.js` | Collects Lighthouse scores for each site, and writes `lighthouse-checks.json`, a log of each page's scans. See [Lighthouse scores](#lighthouse-scores). |
| `scripts/check-links.js` | Checks that every link in the data file works. See [Link check](#link-check). |
| `scripts/sample-postings.js` | Lists the sample postings that have closed or close soon. See [Sample posting reminders](#sample-posting-reminders). |
| `scripts/issues.js` | Keeps the link check's and the sample postings' GitHub issues in step with what they found: opening, updating, commenting on, and closing them. |
| `scripts/export-data.js` | Writes `data.json` and `data.csv` when the site is built. See [Using the data](#using-the-data). |
| `scripts/build-pages.js` | Writes the landscape page's HTML, each government's page, and the sitemap, and copies the site header and government menu into every page, when the site is built. See [The pages](#the-pages). |
| `scripts/render.js` | The HTML that `scripts/build-pages.js` writes: the landscape's map, summary figures, filters and list of sites, and each government's details. See [The pages](#the-pages). |
| `scripts/preview.js` | Builds the site into `_preview/` and serves it on your computer. See [Previewing locally](#previewing-locally). |
| `scripts/posting-history.js` | Keeps a record of each government's sample posting links over time. See [Sample posting history](#sample-posting-history). |
| `scripts/link-history.js` | Keeps a record of all of each government's links over time, with the system each was for, and checks each replaced link weekly for three years to record what happened to it. See [Link history](#link-history). |
| `scripts/version-assets.js` | Adds the commit to the pages' script and stylesheet URLs when the site is built, such as `assets/js/filters.js?v=1a2b3c4`, so browsers never mix a new page with a cached old script or stylesheet. See [Asset versions](#asset-versions). |
| `tests/` | Tests for the scoring rules, the scripts, the pages' HTML, and the landscape page's logic. See [Automatic checks](#automatic-checks). |
| `eslint.config.js` | ESLint's settings for the "lint" check. It imports nothing, so ESLint runs with `npx` and the repository needs no installed packages. See [Automatic checks](#automatic-checks). |
| `.github/workflows/check-data.yml` | Checks the data, runs the tests, checks the JavaScript with ESLint, and tries the site build on every pull request. See [Automatic checks](#automatic-checks). |
| `.github/workflows/pages.yml` | Builds and publishes the site, with fresh Lighthouse scores, saves the scores and a dated copy of `data.json` to the `lighthouse-scores` branch, checks links weekly, and scores the site's own pages with Lighthouse. |
| `.github/actions/restore-scores/` | Reads the stored Lighthouse scores from the `lighthouse-scores` branch, for both workflows. See [Lighthouse scores](#lighthouse-scores). |
| `.github/dependabot.yml` | Opens a pull request each month when the actions the workflows use have new versions. It can't see `LIGHTHOUSE_VERSION` in `pages.yml`, `ESLINT_VERSION` in `check-data.yml`, or `assets/js/js-yaml.min.js`, so update those by hand. |
| `.github/ISSUE_TEMPLATE/correction.yml` | The correction form for reporting a wrong answer, link, or system detail. See [Reporting a correction](#reporting-a-correction). |

The site is built and published to GitHub Pages by a GitHub Actions workflow each time a change is pushed to `main`. Changes appear on the site within a few minutes, or longer when the build has Lighthouse scans to run.

### Asset versions

GitHub Pages lets browsers keep each file for 10 minutes. So that a visitor who loaded the site just before a change is published doesn't get the new page with an old, cached script or stylesheet, the build runs `scripts/version-assets.js` just before the site is built. It adds the commit's short SHA to every `<script src>` and `<link rel="stylesheet">` URL in the published `index.html`, `_layouts/default.html`, and government pages, such as `assets/js/filters.js?v=1a2b3c4`, so each publish's pages ask for URLs the browser hasn't cached. The files in this repository keep plain paths.

The fonts aren't versioned. A font `<link rel="preload">` is only used if its URL exactly matches the one the stylesheet's `@font-face` asks for (`url("../fonts/…")`), and the fonts rarely change, so both keep plain URLs. If you change a font, give the file a new name. Icons and images aren't versioned either.

## Updating the data

Edit `Procurement-Software-Landscape.yaml` directly. Each record has these kinds of fields:

- **Description:** `Government` (the name of the state, DC, territory, or benchmark site such as the United Kingdom), `Abbreviation` (its two-letter postal abbreviation, such as `AL` or `DC`, which places it on the map; `UK` for the United Kingdom), `System name`, `System type`, and `Vendor`. Separate more than one vendor with a semicolon.
- **Note:** `Note` holds a free-text note, shown on the site in the entry's details. Use `""` when there is none. Keep it short, and use it only for what the answers don't show: why a borderline answer went the way it did, in the form "so Contact name and email is No", or something a visitor needs to know, such as a CAPTCHA, hard-to-find documents, or a planned move to a new system. Don't repeat the scoring rules or another field, such as `Closed postings stay public`. End the note with when it was checked, such as "(checked November 2026)".
- **Dates:** `Answers checked` is the date a person last checked the record's yes-or-no answers, as a quoted date like `'2026-11-12'`, or `""` when it isn't known. Update it whenever you check a record's answers, even if none of them change. `Lighthouse measured, notices list` and `Lighthouse measured, posting page` are filled in when the site is built; see [Lighthouse scores](#lighthouse-scores). In a new record, use `""` for both. The site shows these dates in each entry's details, with a note on what each one covers.
- **Benchmark:** `Benchmark: true` marks a site scored for comparison only, such as the United Kingdom. Benchmark sites appear in their own section and are left out of the rankings, the summary figures, the filters, and the CSV download. Leave the field out for every other record.
- **Links:** `Public site URL`, `Notices list URL`, and `Sample posting URL`. Use `N/A` when there is none.
- **Sample posting closes:** the date the sample posting closes, as a quoted date like `'2027-02-04'`, or `""` when it isn't known or there's no sample posting. It can be in the future. Many sites take a posting down, or put it behind a sign-in or an error, once it closes, and some do it without the link breaking. The government's page shows the date. The [data check](#automatic-checks) also warns, so the link can be replaced with an open posting. It warns even when `Closed postings stay public` is `Yes`, since the posting's Lighthouse scores are then no longer for a current posting. When you replace the link, update the date too.
- **Closed postings stay public:** `Yes` if a posting's page stays public after it closes, `No` if it's taken down or needs a sign-in, or `""` when it hasn't been checked. It isn't scored yet, so the answers can be filled in before deciding its points. The site shows it in each entry's details.
- **Answers:** one field per metric, named for the metric, such as `Contact name and email: Yes`, or a Lighthouse score from 0 to 100, or `""` when the page hasn't been tested. Lighthouse scores are collected automatically when the site is built; see [Lighthouse scores](#lighthouse-scores).

### Points

The data file has no points fields. The points are worked out from the answers by `assets/js/scoring.js`: by the landscape page when it loads, and by the build, which writes them into the published copy of the data file, `data.json`, and `data.csv`. Each record there has one points field per metric, `G1` through `P8`, plus `Total`.

Each points field is named for its section and its order within that section: `G` for General, `N` for the notices list, and `P` for the individual posting. The table lists each points field with its matching answer field.

| Points field | Answer field | Max |
|---|---|---|
| `G1` | `Web design system in use` | 5 |
| `G2` | `Data standard is published` | 5 |
| `N1` | `Notices list has a direct URL` | 10 |
| `N2` | `Includes local listings` | 5 |
| `N3` | `Data export of notices list` | 5 |
| `N4` | `Lighthouse performance, notices list` | 5 |
| `N5` | `Lighthouse accessibility, notices list` | 5 |
| `P1` | `Direct URL to an individual posting` | 25 |
| `P2` | `Individual posting page` | 5 |
| `P3` | `Contact name and email` | 5 |
| `P4` | `Project summary` | 5 |
| `P5` | `Data export of posting` | 5 |
| `P6` | `Documents without registration` | 5 |
| `P7` | `Lighthouse performance, posting page` | 5 |
| `P8` | `Lighthouse accessibility, posting page` | 5 |

The rules:

- A "Yes" answer earns the metric's full points; anything else earns 0.
- Lighthouse points use these bands: 90 or more = 5, 80–89 = 4, 70–79 = 3, 60–69 = 2, 50–59 = 1, below 50 = 0.
- Lighthouse points for the notices list or posting page are 0 unless that page has a direct URL.
- `Total` is the sum of the 15 points fields.

To change a rule, change `assets/js/scoring.js` and the matching definition in `Scoring-Metrics.md`. To change a metric's maximum points, change its `max` in the `CRITERIA` list in `assets/js/metrics.js`.

If you rename a heading in `Scoring-Metrics.md`, update the matching `anchor` value in the `CRITERIA` list in `assets/js/metrics.js`, because the landscape page links each metric to its heading.

### The pages

Every page is plain HTML, written when the site is built, so it works without JavaScript. When the site is built, `scripts/build-pages.js` reads `data.json` and `lighthouse-checks.json` and writes:

- **The landscape page**, `index.html`: the map, the summary figures, the filters' choices, and the list of sites, where the page has `<!-- build: … -->` markers. Each government's name in the list, and its circle on the map, links to its page, or with the optional script, opens its details in the list.
- **A page for each government**, named by its `Abbreviation` in lowercase, such as https://usdigitalresponse.github.io/procurement-software-landscape/tx/, from the template `_government.html`. It has the government's name, rank, and score, its own title, description, and link preview, and all its details: its scores, links, system, dates, and Lighthouse scans. Jekyll leaves out files whose names start with `_`, so the template isn't published itself. The government pages load no scripts.

The HTML itself comes from `scripts/render.js`. None of what the build writes is stored in this repository, so opening `index.html` directly shows an empty landscape; see [Previewing locally](#previewing-locally). Dates that depend on the day, such as whether a sample posting has closed, are as of the build, which runs at least weekly.

The landscape page's one script, `assets/js/filters.js`, is optional. It adds search, the system type, vendor, and metric filters, sorting by any column, a Download CSV button for the filtered list, and each government's details opened in the list, with an Expand all button. Without it, the filters stay hidden, the list stays in rank order, and each government's name and map circle link to its page. Every row of the list carries what the filters need in its `data-` attributes. A government's details aren't written into the landscape page: the first time they're opened, the script loads them from the government's page, from its `<div class="government-detail">`, so they're always the same as the page's. It saves the filters, the map's metric, and a government whose details are open in the page address, such as `#vendor=Ivalua&metrics=P1` or `#state=TX`, using the same two-letter code as the government's page. Links that name the government, such as `#state=Texas`, from earlier versions of the page, still work.

The build also writes `sitemap.xml`, which lists the landscape, the Scoring metrics page, and every government's page, so search engines can find them: https://usdigitalresponse.github.io/procurement-software-landscape/sitemap.xml. Search engines only look for a site's `robots.txt` at the root of its domain, not in this project's folder, so they won't find the sitemap on their own. Submit its address to them, such as in Google Search Console. Every page except the "page not found" page names its own address as canonical, so search engines treat it as the main address for that page.

The site header is written once, in `index.html`. The script copies it to the other pages, where `_layouts/default.html` and `_government.html` have `<!-- site header -->`, changing its links to start with the site's path so they work from any address, and fills in the Governments menu where the header has `<!-- government options -->`. To change the header, edit it in `index.html`. The menu is an HTML `<details>` element with a link to each government's page, so it opens and closes without a script.

### The map

The landscape page opens with a map that shows each state, DC, and territory as an equal circle, labeled with its `Abbreviation`. Benchmark sites, such as the United Kingdom, aren't on the map.

- **Layout:** the circles sit on a hex grid, so each is the same distance from its neighbors. The states follow [PresentationGO's circle tile grid map of the USA](https://www.presentationgo.com/), with DC to the right and the territories near Hawaii and Florida. Each position is set in the `MAP_HEX` list in `assets/js/map-layout.js`, keyed by abbreviation, as `[x, row]`. Odd rows are shifted half a step, so their `x` values end in `.5`.
- **Colors:** the map uses the USDR palette: navy, USDR Blue, and peach, getting lighter as the answer gets worse, so the order reads even without color. It opens colored by total score. Readers can choose any metric instead, with the buttons beside the map, or above it on narrow screens. The build writes a map for each choice, and the buttons are radio buttons that show the chosen map with CSS alone, so they work without a script. Each metric needs a rule for this in `assets/css/landscape.css`; the tests check that every metric has one.
  - Total score uses the same bands as the list's score bars: 75–100 navy, 50–74 blue, and 0–49 peach. In the list, low-score bars are USDR orange, because peach is too faint for a thin bar.
  - Yes-or-no metrics show Yes in navy, No in peach, and N/A as a white circle with a dashed outline.
  - Lighthouse metrics use Lighthouse's own bands: 90–100 navy, 50–89 blue, 0–49 peach, and "Not tested" as a dashed white circle.
- **Legend:** below the map, it counts how many governments have each answer. With the optional script, it counts only the ones the filters show, and fades the others' circles.
- **Links:** with the optional script, a chosen metric is saved in the page address, such as `#map=P1` for the direct URL to an individual posting, so shared links open with the same coloring. Total score is the default, so it doesn't appear in the address.
- **Selecting a circle** opens that government's page, or with the optional script, its details in the list, clearing the filters if they hide it.

When you add a government, give it an `Abbreviation` and add a position for it to `MAP_HEX` in `assets/js/map-layout.js`. The [automatic checks](#automatic-checks) fail if a government other than a benchmark has no position on the map.

### Lighthouse scores

The four Lighthouse scores and the two `Lighthouse measured` dates are not taken from the data file. When the site is built, `scripts/lighthouse.js` runs [Google Lighthouse](https://developer.chrome.com/docs/lighthouse) on each `Notices list URL` and `Sample posting URL` and writes the new scores, and the date (UTC) each page's scores were measured, into the published copy of the data file, along with every record's points and `Total`. The copy in this repository is not changed, so its Lighthouse scores and dates may not match the site. In a new record, enter `""` for each Lighthouse score, which means not tested. Don't enter 0, which is a real score.

- Each page is scanned three times with Lighthouse's desktop settings, and the median score is kept.
- A page's published scores are the median of its last three weekly scans, so one unusually slow or fast week doesn't move it between point bands. A new page has fewer scans to use until it reaches three. If a page's scan ends on a different page than the last one did, such as after a new redirect, its weekly scans start over. The `Lighthouse measured` date is the date of the latest scan.
- Each page is scanned at most once per calendar week (Monday to Sunday, UTC). Builds in between reuse the stored scores. A page whose URL changes is scanned at the next build.
- The workflow also runs every Monday, to rescan every page and check every link.
- If a page can't be scanned, it keeps its last good score, and the run's summary lists it with the reason. A page that has never been scanned keeps the score in the data file, such as one from an earlier manual test. If that score is `""`, the site shows "Not tested", and the page earns no Lighthouse points.
- If a page's last scan ended on a sign-in page, its scores don't count, since the scan scored the sign-in page instead of the notices list or posting. This usually means a sample posting has closed. The page shows "Not tested" and earns no Lighthouse points until the link is replaced, the build's log lists it, and the [link check](#link-check) reports the link as broken. A sign-in page is one whose path has "login", "signin" or "logon" as a word, such as `/login`, `/Account/SignIn`, `/user/log-on` or `/UserLogin.aspx`, but not inside a longer word, such as `/catalogonline`, or a PeopleSoft page with `?cmd=login`, which is where a PeopleSoft link goes when it needs a session the visitor doesn't have yet.
- If a page's last scan ended on a bot check, such as the `browser_check` page some procurement platforms show first or Radware Bot Manager's page on `validate.perfdrive.com`, its scores don't count either, since the scan scored the check. In a visitor's browser, the check passes them on to the page, but the scan stops on it. The page shows "Not tested", and the build's log lists it, but the link check doesn't report the link, since it works. The scan doesn't try to get past these checks, so the page earns no Lighthouse points for as long as the site shows the check. This is deliberate: a page that automated tools can't reach loses its Lighthouse points, but the check doesn't change any yes-or-no answers, such as whether the page has a direct URL.
- Each scan also keeps why the page got its scores: the accessibility checks it failed, and the main measurements Lighthouse bases the performance score on, such as how long the main content takes to appear. They come from the run whose score is nearest the median. The build publishes them in `lighthouse-checks.json`, with each page's weekly scans, where a scan that didn't count ended, and any failed scan. Each government's page shows this under "Lighthouse": a table of each score and the weekly scans behind it, then what the latest scan found, with each failed check linked to Lighthouse's explanation.
- Pages are split into groups that are scanned at the same time, so a full rescan takes about 10 minutes.
- After each publish, the workflow also scans three of the landscape's own pages, the landscape, the scoring metrics, and one government page (Texas), with the same settings. Their scores are listed in the run's summary, with the measurements behind each performance score and any failed accessibility checks, and a warning for any score below 90. They never fail the run.

The scores are stored on the repository's `lighthouse-scores` branch, not on `main`. After each publish, the workflow commits these files to that branch:

- `scores.json`, the stored scores, which every build reads. Its commit history is the history of every page's scores.
- `history/<date>.json`, a copy of that day's published `data.json` (UTC), so the scores, points, and ranks can be compared over time. See [Score history](#score-history).
- `history/sample-postings.json`, each government's sample posting links over time. See [Sample posting history](#sample-posting-history).
- `history/links.json`, all of each government's links over time, and what happened to each after it was replaced. See [Link history](#link-history).

Only the workflow should change the `lighthouse-scores` branch. Don't merge it into `main`, or `main` into it. If the branch is deleted, the next build rescans every page from scratch and starts the branch again, without its history. GitHub turns off the Monday schedule after 60 days with no activity in the repository. To rescan or rebuild without pushing a change, run the "Build and publish site" workflow from the repository's Actions tab.

To scan pages yourself, install Node.js 22 or later and Lighthouse (`npm install --global lighthouse`), and run, for example:

```bash
node scripts/lighthouse.js scan results.json https://example.gov/bids
```

### Link check

Every Monday, the "Build and publish site" workflow also checks every link in the data file: the three link fields in each record, and any link in a note. Running the workflow by hand from the Actions tab also runs the check. A broken link never stops the site from being published. Instead:

- the workflow opens a GitHub issue for each government with broken links, titled "Broken links: " and the government's name and labeled "broken links", and GitHub notifies people watching the repository;
- each week after that, it updates each issue's list, and adds a comment when more of that government's links break;
- it closes a government's issue once none of its links are broken.

Each issue holds a hidden marker with the government's name, which is how the check finds it again, so its title can be edited, and it can be assigned like any other issue. Leave the marker in place.

If more than half the links fail at once, the check has more likely lost its internet connection than the sites all broken, so it leaves the issues as they are, and says so in a warning and in the run's summary. Run the workflow again from the Actions tab to recheck.

A link counts as broken if it still fails when checked a second time. Some sites, such as those behind a Cloudflare challenge, refuse automated checks. Those links are listed in the run's summary as not checked, and don't count as broken.

A `Notices list URL` or `Sample posting URL` that fails the check also doesn't count as broken if it loaded in Chrome in a Lighthouse scan in the last 10 days, without ending on a sign-in page. Some sites refuse the check's plain requests in ways that don't look like bot protection, or send a security certificate that browsers accept but the check can't verify. These links are also listed in the run's summary as not checked, with the date of the scan. The check runs after the week's Lighthouse scans, so it uses that week's results.

A `Notices list URL` or `Sample posting URL` also counts as broken if it now goes to a sign-in page, which usually means the posting has closed, such as on sites that put closed postings behind a sign-in. The check catches this when the link redirects to a sign-in page, and when the last Lighthouse scan of the page ended on one, since some sites only redirect after a script runs in the browser. The issue for that government suggests replacing the link with a current posting.

To check the links yourself, install Node.js 22 or later and run `node scripts/check-links.js` from the repository folder.

### Sample posting reminders

Every Monday, after the link check, the same workflow lists the sample postings whose `Sample posting closes` date has passed or falls within the next 14 days. It writes the list to the run's summary, and keeps one GitHub issue up to date, titled "Sample postings to replace" and labeled "sample postings":

- it opens the issue when a sample posting comes due, and GitHub notifies people watching the repository;
- each week after that, it updates the list, and adds a comment when more come due;
- it closes the issue once none are due.

Like the link check's issues, it holds a hidden marker, which is how the workflow finds it again. Leave the marker in place. Records without a `Sample posting closes` date aren't listed.

To see the list yourself, run `node scripts/sample-postings.js` from the repository folder.

### Automatic checks

Whenever a change that affects the data, the pages, the scripts, or the checks is pushed to `main` or opened as a pull request, the "Check data" workflow runs four checks:

- **check:** runs `scripts/check-data.js` on the data file, described below.
- **test:** runs the tests in `tests/`, which cover the scoring rules, the data checks, writing the Lighthouse scores, checks, and points into the data file, `data.json` and `data.csv`, versioning the pages' script and stylesheet URLs, the HTML the build writes for the landscape and the government pages, the landscape page's filters, sorting, map colors and page address, the link check's handling of sign-in pages and issues, the list of sample postings due for replacing, keeping their GitHub issues in step, and the link history. They don't need a network connection.
- **lint:** checks the JavaScript in `assets/js`, `scripts`, and `tests` with [ESLint](https://eslint.org/)'s recommended rules, which catch mistakes such as misspelled or unused variables and unreachable code. The settings are in `eslint.config.js`, and the ESLint version is `ESLINT_VERSION` in `check-data.yml`.
- **build:** runs the same steps as the site build, with the latest stored Lighthouse scores but without scanning or publishing, so a change that would stop the site from being published fails on its pull request instead of after it's merged. It also checks that the built pages load versioned scripts and stylesheets (see [Asset versions](#asset-versions)).

`scripts/check-data.js` runs again on the published copy of the data file each time the site is built, after the Lighthouse scores are added, and a failed check stops the site from being published. It checks that:

- every record has all of the fields above, with no misspelled or extra fields, no government appears twice, and each abbreviation is two capital letters used only once;
- each link is a full `http://` or `https://` address, or `N/A`;
- each date is a real date in quotes, like `'2026-11-12'`, and not in the future, or `""`;
- each answer is `Yes` or `No`, or `N/A` for `Includes local listings` only, and each Lighthouse score is a whole number from 0 to 100, or `""` for not tested;
- the records have no points fields, or, in the published copy, each points field and `Total` match what the answers earn;
- the metric list in `assets/js/metrics.js` is complete, with no repeated keys or fields, and its maximums add up to 100;
- each `anchor` in `assets/js/metrics.js` matches a heading in `Scoring-Metrics.md`;
- every government except a benchmark has a position on the map, in the `MAP_HEX` list in `assets/js/map-layout.js`;
- every metric is an option in the correction form, `.github/ISSUE_TEMPLATE/correction.yml`.

If a check fails, GitHub marks the commit or pull request with a red X, and the run's details list each problem. It also warns, without failing:

- when a direct URL answer is `Yes` but the record has no link for that page;
- when a record's `Answers checked` date is `""`, or more than a year ago, so the answers are due for a recheck. Each government's page also notes answers checked over a year ago;
- when a record's `Sample posting closes` date has passed, so the sample posting is due for replacing.

To run the checks and the tests yourself, install [Node.js](https://nodejs.org/) 22 or later and run these from the repository folder:

```bash
node scripts/check-data.js
```

```bash
node --test
```

```bash
npx eslint@10.16.0
```

When you change a script, the scoring rules, or `assets/js/page-logic.js`, add or update a test in `tests/` for the change. The tests use Node.js's built-in test runner, so there's nothing to install. `npx` downloads ESLint the first time you run it; use the same version as `ESLINT_VERSION` in `check-data.yml`.

To update js-yaml, copy `dist/js-yaml.min.js` from the npm package for a new 4.x version into `assets/js/js-yaml.min.js`, keeping the license line at the top. Version 5 reads dates and empty files differently, and its browser copy is in a different place, so moving to it needs changes to the page and the scripts too.

## Using the data

The published site offers the data in three formats, each with every government and the current Lighthouse scores, points, totals, and dates:

- **JSON:** https://usdigitalresponse.github.io/procurement-software-landscape/data.json
- **CSV:** https://usdigitalresponse.github.io/procurement-software-landscape/data.csv
- **YAML,** the source: https://usdigitalresponse.github.io/procurement-software-landscape/Procurement-Software-Landscape.yaml

The JSON and CSV files use the data file's field names, described in [Updating the data](#updating-the-data), plus `Rank`, which ranks governments by `Total`, with ties sharing a rank. Benchmark sites, such as the United Kingdom, have `Benchmark` set to true and no rank, so they're easy to leave out. Each record has four dates, formatted like `2026-11-12`; see [Updating the data](#updating-the-data). A date that isn't recorded is empty. In the CSV, every value is quoted and empty values are blank.

`data.json` also lists each metric, with its points field, its answer field, its maximum points, and a link to its definition, and `generated`, when the file was written. The files are rebuilt every time the site is, so their URLs don't change. They're written by `scripts/export-data.js` when the site is built, and aren't stored in this repository.

The site also publishes https://usdigitalresponse.github.io/procurement-software-landscape/lighthouse-checks.json, a log of each page's Lighthouse scans, keyed by page URL: the weekly scans behind its scores, why a scan didn't count or failed, and the latest scan's failed accessibility checks and performance measurements. `scripts/lighthouse.js` writes it when the site is built. See [Lighthouse scores](#lighthouse-scores).

The landscape page's **Download CSV** button downloads the same columns, in the same format, but only for the governments that match the page's filters, and without benchmark sites. Both use `assets/js/export.js`, so they always match.

### Score history

Each day the site is published, a copy of its `data.json` is saved on the `lighthouse-scores` branch as `history/<date>.json`, such as `history/2026-12-07.json`. When the site is published more than once in a day, the day's file holds the last one. The Monday rescan means there's at least one file a week. Browse them at https://github.com/usdigitalresponse/procurement-software-landscape/tree/lighthouse-scores/history, or download one from a URL like https://raw.githubusercontent.com/usdigitalresponse/procurement-software-landscape/lighthouse-scores/history/2026-12-07.json.

The history starts in December 2026. Earlier scores weren't kept.

### Sample posting history

Each time the site is published, `scripts/posting-history.js` updates `history/sample-postings.json` on the `lighthouse-scores` branch. It lists every sample posting link each government has had, oldest first, with the first and last day (UTC) it was published, its `Sample posting closes` date, and its latest Lighthouse scan: when it ran, the page it ended on, and its error, if it failed. A link that comes back after another one starts a new entry, and entries are never removed. Download it from https://raw.githubusercontent.com/usdigitalresponse/procurement-software-landscape/lighthouse-scores/history/sample-postings.json.

The file starts with the links published in December 2026. Earlier links are only in the data file's commit history.

### Link history

`history/links.json` on the `lighthouse-scores` branch records every government's links over time, and what happens to each link after it's replaced. It's for documenting when governments change systems, and how that affects their old links: whether they keep working, redirect to the new system, or break. `scripts/link-history.js` keeps it, and explains the format.

- **Each time the site is published,** the workflow adds the published links. For each government, it lists every `Public site URL`, `Notices list URL` and `Sample posting URL` the government has had, oldest first. Each link has the first and last day (UTC) it was published, and the system name, type and vendor on the last day. A system change shows as a new link with a different system.
- **Each week, after the link check,** the workflow checks every replaced link that isn't published anywhere now, for three years after it was replaced. It records whether the link still works, where it redirects, whether it now goes to a sign-in page, or why it fails. A new result is added only when it changes, with the first and last day it was seen, so the file shows when an old link started redirecting or broke. First the check tries a few current links. If most of them fail, it assumes it can't reach the internet and records nothing that week.
- **Nothing is ever removed.** The file grows by a few KB for each replaced link.

The first time the workflow saves it, it builds the file from the dated copies of `data.json` in `history/`, so it starts with the links published on December 3, 2026. Download it from https://raw.githubusercontent.com/usdigitalresponse/procurement-software-landscape/lighthouse-scores/history/links.json.

## Previewing locally

The pages are written when the site is built, so opening `index.html` directly shows an empty landscape. To see them, install [Node.js](https://nodejs.org/) 22 or later and run this from the repository folder:

```bash
node scripts/preview.js
```

Then open http://localhost:8000/. It copies the site's files to `_preview/`, builds the pages there the way the site's build does, and serves them. Nothing in the repository changes. Run it again after a change, and stop it with Ctrl+C. To use another port, add it, such as `node scripts/preview.js 8080`.

The preview uses the Lighthouse scores in `Procurement-Software-Landscape.yaml`, which may be older than the site's, and has no scan log, so the government pages show no weekly scans. The Scoring metrics page is rendered by GitHub Pages (Jekyll), so its link doesn't work in the preview; read `Scoring-Metrics.md` instead.

## Reporting a correction

If a score or link looks wrong, fill in the [correction form](https://github.com/usdigitalresponse/procurement-software-landscape/issues/new?template=correction.yml). Each government's page also links to it, with the government filled in. The form asks what's wrong, what it should be, and for evidence, and labels the issue "correction". See [CONTRIBUTING.md](./CONTRIBUTING.md#reporting-a-correction) for what makes a correction easy to confirm.

The form's list of metrics, in `.github/ISSUE_TEMPLATE/correction.yml`, must name every metric by its answer field. If you add or rename a metric, update the form too; the [automatic checks](#automatic-checks) fail if a metric is missing from it.

## Code of Conduct

This repository falls under [U.S. Digital Response's Code of Conduct](./CODE_OF_CONDUCT.md), and we will hold all participants in issues, pull requests, discussions, and other spaces related to this project to that Code of Conduct. Please see [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) for the full code.

## Contributing

Please see [`CONTRIBUTING.md`](./CONTRIBUTING.md) to find out how you can help.

**Lead Maintainer:** [@gideonkdavis](https://github.com/gideonkdavis)

## License & Copyright

Copyright (C) 2022–2026 U.S. Digital Response (USDR)

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this software except in compliance with the License. You may obtain a copy of the License at:

[`LICENSE`](./LICENSE) in this repository or http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.
