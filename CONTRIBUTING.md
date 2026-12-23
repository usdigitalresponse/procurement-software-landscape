# Contributing to the Procurement Software Landscape

Thank you for helping. This project is only as useful as its data is accurate, and most contributions are about keeping the data right: reporting a correction, rechecking a government's answers, or fixing a broken link. You don't need to write code to help.

Everyone who takes part is expected to follow [U.S. Digital Response's Code of Conduct](./CODE_OF_CONDUCT.md). To volunteer with other USDR projects, sign up at [usdigitalresponse.org/raisingyourhand](https://www.usdigitalresponse.org/raisingyourhand).

## Ways to help

- **[Report a correction](https://github.com/usdigitalresponse/procurement-software-landscape/issues/new?template=correction.yml)** when an answer, link, or system detail looks wrong. This is the most helpful thing you can do. You need a free GitHub account, but no code or pull request.
- **Recheck a government's answers.** The yes-or-no answers, worth 80 of the 100 points, are checked by hand and aren't rechecked on a schedule. Records checked more than a year ago are good places to start; the data check lists them as warnings. See [Checking a government's answers](#checking-a-governments-answers).
- **Fix a broken link.** Every Monday, the link check opens an issue labeled [broken links](https://github.com/usdigitalresponse/procurement-software-landscape/labels/broken%20links) for each government with links that stopped working. A broken link often means the government changed systems, so its answers may need a recheck too.
- **Improve the site or the scripts.** See [Changing the site or the scripts](#changing-the-site-or-the-scripts).

Before starting on something big, search the [open issues](https://github.com/usdigitalresponse/procurement-software-landscape/issues) to see whether someone is already on it, or open one to talk it over.

## Reporting a correction

Use the [correction form](https://github.com/usdigitalresponse/procurement-software-landscape/issues/new?template=correction.yml). You can also open it from a government's page on the landscape, which fills in the government for you. The form asks for:

- the government, and what's wrong (a metric's answer, a link, or the system details);
- what the landscape shows now, and what it should be;
- evidence: a link to the page that shows it, and a screenshot if the page needs steps to reach or may change;
- the date you checked.

Please check against the definition of the metric in [Scoring-Metrics.md](./Scoring-Metrics.md). Many questions come down to a detail in a definition. For example, a print button or a PDF doesn't count as a data export, and a CAPTCHA doesn't change any yes-or-no answers.

Lighthouse scores are measured automatically each week, so please don't report a different score from your own Lighthouse run. Scores vary between runs and between computers. Do report a Lighthouse score if the page it was measured on is the wrong page.

## Checking a government's answers

Work through each yes-or-no metric in [Scoring-Metrics.md](./Scoring-Metrics.md) for the government's site. The [Methodology](./Scoring-Metrics.md#methodology) section explains how we visit a site, choose sample postings, and check whether closed postings stay public. Each metric's description says what earns a Yes.

1. **Use a private browser window, signed out.** The metrics are about what the public can see without registering, so don't use an account you're signed in to.
2. **Start from the notices list.** Check whether its URL leads straight to the list, whether it includes local governments' notices, and whether it offers a data export.
3. **Open a current posting.** Check whether its URL leads straight to it, and whether it shows a contact name and email, a plain-language project summary, a data export, and documents you can open without registering. If the record's `Sample posting URL` has closed, pick a current one, update the link and its `Sample posting closes` date, and record whether the old one still opens in `Closed postings stay public`.
4. **Check the system details:** `System name`, `System type`, and `Vendor`.
5. **Write down anything unusual in the `Note`,** such as a CAPTCHA, a planned move to a new system, or why a borderline answer went the way it did. Keep it short, and end it with when you checked, such as "(checked November 2026)". The [README](./README.md#updating-the-data) describes what belongs in a note.

Then update the record as described in [Updating a record](#updating-a-record), including the `Answers checked` date, even if no answers changed.

## Updating a record

The data is in [`Procurement-Software-Landscape.yaml`](./Procurement-Software-Landscape.yaml), one record per government. The [README](./README.md#updating-the-data) explains every field and the scoring rules. In short:

- Change only the answers. The points and totals are worked out from them, so there are no points fields to update.
- Set `Answers checked` to the date you checked, in quotes, like `'2026-11-12'`.
- Don't edit the Lighthouse scores or the `Lighthouse measured` dates by hand. They're replaced each time the site is built. The exception is a new record: give each Lighthouse score and each `Lighthouse measured` date `""`.
- When you add a government, give it an `Abbreviation` and a position on the map in the `MAP_HEX` list in [`assets/js/map-layout.js`](./assets/js/map-layout.js).

To make the change, either edit the file on GitHub, which creates a fork and a pull request for you, or work on a branch on your own computer.

Before you open a pull request, run the data checks if you can. Install [Node.js](https://nodejs.org/) 22 or later and run this from the repository folder:

```bash
node scripts/check-data.js
```

The same checks run automatically on every pull request. If they find a problem, the pull request gets a red X, and the run's details list each problem.

## Changing the site or the scripts

Every page is plain HTML, written when the site is built, so it works without JavaScript; see [The pages](./README.md#the-pages). The landscape page is [`index.html`](./index.html), and each government's page, such as `tx/`, comes from [`_government.html`](./_government.html). [`scripts/build-pages.js`](./scripts/build-pages.js) fills them in, with HTML from [`scripts/render.js`](./scripts/render.js); the logic that doesn't write HTML is in [`assets/js/page-logic.js`](./assets/js/page-logic.js), where the tests check it. The landscape's one script, [`assets/js/filters.js`](./assets/js/filters.js), is optional: it adds search, filters, sorting, and each government's details in the list, loaded from its page, and the page has to work without it. The scoring metrics page is [`Scoring-Metrics.md`](./Scoring-Metrics.md), rendered by GitHub Pages with [`_layouts/default.html`](./_layouts/default.html). The other scripts in [`scripts/`](./scripts) check the data, collect Lighthouse scores, check links, and version the published pages' script and stylesheet URLs. The [README](./README.md) explains each of them. The site header is written once, in `index.html`, and copied into the other pages when the site is built, so change it there.

- **Write HTML, not scripts.** Anything a visitor needs belongs in the HTML the build writes, in `scripts/render.js`. Use HTML and CSS for what changes on the page, as the map's buttons and the Governments menu do, and keep `assets/js/filters.js` to what can't work without a script. When the script shows something a page already has, such as a government's details, load it from that page rather than writing it twice.
- **Preview the site** with `node scripts/preview.js`, and open http://localhost:8000/. It builds the pages from your copy of the repository into `_preview/` and serves them; run it again after a change. Opening `index.html` directly shows an empty landscape, since its contents are written by the build.
- **Keep the metric list in step.** If you rename a heading in `Scoring-Metrics.md`, update its `anchor` in the `CRITERIA` list in [`assets/js/metrics.js`](./assets/js/metrics.js). If you add, remove, or rename a metric, also update the list of metrics in the [correction form](./.github/ISSUE_TEMPLATE/correction.yml). The data checks catch all of these.
- **Load everything from this site.** Every page has a Content-Security-Policy, in a `<meta>` tag near the top of `index.html`, `_layouts/default.html`, and `_government.html` (the government pages' template). It lets them load scripts, styles, fonts, images, and data only from this site, and it blocks inline scripts, inline event handlers such as `onclick`, and inline styles (`<style>` blocks and `style` attributes). Put scripts in `assets/js` and set up event handlers there. Put styles in `assets/css`: `landscape.css` for the landscape page and `scoring-metrics.css` for the Scoring metrics page. Where a page needs a size it can only work out from the data, such as a score bar's width, write it as an SVG attribute, as `scoreCell` in `scripts/render.js` does, since SVG attributes aren't styles. If a page really needs something from another site, add that site to the policy in both files; the tests check that they match.
- **Link scripts and stylesheets with plain paths**, such as `<script src="assets/js/filters.js">`. The build adds a version to each one in the published pages (see [Asset versions](./README.md#asset-versions)), so a new `<script>` or `<link rel="stylesheet">` tag needs nothing more. A changed font needs a new file name, since fonts aren't versioned.
- **Test your change.** The tests in [`tests/`](./tests) cover the scoring rules, the scripts, the pages' HTML, and the landscape page's logic. Run them with `node --test` from the repository folder, and add or update a test for what you changed. Check the JavaScript with `npx eslint@10.16.0`, the version the workflow uses. Every pull request also runs the tests and ESLint and tries the site build, so a change that would stop the site from being published shows up as a red X before it's merged.
- **Check accessibility.** The landscape scores other sites on accessibility, so it should do well itself. Test new controls with a keyboard, and run Lighthouse on your local preview.

## Pull request checklist

- The title sums up the change, such as "Update Ohio's notices list URL".
- If it fixes an issue, the description says so, such as "Fixes #12", so the issue closes when it's merged.
- For data changes, the description says what you checked and when, with links, and `Answers checked` is updated.
- The data checks pass, and for changes to the scripts or the scoring rules, so do the tests (`node --test`) and ESLint (`npx eslint@10.16.0`).
- If the work isn't finished, open it as a draft pull request.

Maintainers may ask for changes. That's a normal part of review, and it happens to everyone.
