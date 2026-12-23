// The landscape page's optional script: search, filters, sorting, a CSV download of the
// filtered list, and each government's details opened in the list. The page itself is
// plain HTML, written when the site is built (see scripts/build-pages.js), and works
// without this script: the filters stay hidden, the list stays in rank order, and each
// government's name and map circle link to its page.
//
// Each row of the list carries what the filters need in its data attributes (see
// tableRow in scripts/render.js). A government's details aren't written twice: the
// first time they're opened, they're loaded from its page, such as tx/, so the list
// always shows the same details as the page. The Download CSV button fetches data.json.
//
// It also saves the filters, the map's metric, and a government whose details are open
// in the page address, such as "#vendor=Ivalua&metrics=P1,-P8&map=P1" or "#state=TX",
// with the same two-letter code as the government's page, and reads them back. Links
// from earlier versions of the page, which named the government, such as
// "#state=Texas", still work.
//
// index.html loads it last, after scoring.js, metrics.js, page-logic.js and export.js.
// Logic that doesn't touch the page belongs in assets/js/page-logic.js, where the tests
// can check it.

(() => {
  const ROOT = new URL("../../", document.currentScript.src).href;
  const { CRITERIA } = metrics;
  const $ = s => document.querySelector(s);
  const form = $("form.controls");
  const tbody = $("#tbl tbody");
  if (!form || !tbody) return;

  // The list's rows, as page-logic.js's matches and compareRows expect them.
  const num = v => (v === "" || v === undefined ? NaN : Number(v));
  const entry = tr => {
    const s = tr.dataset;
    const full = new Set((s.full || "").split(" ").filter(Boolean));
    return {
      tr, state: s.state, name: s.name, vendor: s.vendor, type: s.type,
      rank: num(s.rank), total: num(s.total), generalScore: num(s.general), noticeScore: num(s.notice), postingScore: num(s.posting),
      points: Object.fromEntries(CRITERIA.map(c => [c.key, full.has(c.key) ? c.max : 0])),
    };
  };
  const rows = [...tbody.querySelectorAll("tr[data-state]")].map(entry);
  // The benchmark sites, which only open their details: the filters leave them alone.
  const benchmarks = [...document.querySelectorAll("#benchmark tbody tr[data-state]")].map(entry);
  const byState = new Map([...rows, ...benchmarks].map(d => [d.state, d]));
  let sort = { key: "total", dir: -1 };  // the order the build writes the list in
  const open = new Set();  // the governments whose details are open

  // Each government's details, from its page, as a promise of a copy of its
  // .government-detail box, loaded once per page. The page's links are made absolute,
  // since its addresses start from its own folder, and its headings move down a level,
  // to sit under the list's heading.
  const loaded = new Map();
  function loadDetails(url) {
    if (!loaded.has(url)) {
      loaded.set(url, fetch(url).then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      }).then(text => {
        const box = new DOMParser().parseFromString(text, "text/html").querySelector(".government-detail");
        if (!box) throw new Error("The page has no details.");
        box.querySelectorAll("[href]").forEach(a => a.setAttribute("href", new URL(a.getAttribute("href"), url).href));
        for (const [from, to] of [["h3", "h4"], ["h2", "h3"]]) {
          box.querySelectorAll(from).forEach(h => {
            const n = document.createElement(to);
            n.append(...h.childNodes);
            h.replaceWith(n);
          });
        }
        return box;
      }));
      loaded.get(url).catch(() => loaded.delete(url));  // so a failed load can be tried again
    }
    return loaded.get(url);
  }

  // A government's name becomes a button that opens its details in the list, like the
  // map's circles. Its details link to its page.
  for (const d of byState.values()) {
    const link = d.tr.querySelector("a.state-link");
    if (!link) continue;
    d.page = link.href;
    // The page's folder, such as "tx", which the page address uses in capitals.
    const folder = new URL(d.page).pathname.split("/").filter(Boolean).pop();
    d.code = folder.toUpperCase();
    d.id = "d-" + folder;
    d.button = Object.assign(document.createElement("button"), { type: "button", className: "state-btn", textContent: link.textContent });
    d.button.setAttribute("aria-expanded", "false");
    d.button.setAttribute("aria-controls", d.id);
    link.replaceWith(d.button);
    d.button.addEventListener("click", () => {
      if (open.has(d.state)) open.delete(d.state); else open.add(d.state);
      render();
      syncHash();
    });
  }

  const byCode = new Map([...byState.values()].filter(d => d.code).map(d => [d.code, d]));

  // The row under a government's row that shows its details, made the first time
  // they're opened. If they couldn't be loaded, opening them again tries again.
  function detailRow(d) {
    if (d.detail) {
      if (d.failed) d.show();
      return d.detail;
    }
    d.detail = Object.assign(document.createElement("tr"), { className: "detail", id: d.id });
    const td = Object.assign(document.createElement("td"), { colSpan: 8 });
    d.detail.append(td);
    const pageLink = text => Object.assign(document.createElement("a"), { href: d.page, textContent: text });
    d.show = () => {
      d.failed = false;
      td.replaceChildren(Object.assign(document.createElement("p"), { textContent: "Loading the details…" }));
      loadDetails(d.page).then(box => {
        const more = Object.assign(document.createElement("p"), { className: "page-link" });
        more.append(pageLink(`Open ${d.state}'s page`));
        td.replaceChildren(document.importNode(box, true), more);
      }, () => {
        const p = Object.assign(document.createElement("p"), { className: "error" });
        p.append("The details couldn't be loaded. ", pageLink(`See ${d.state}'s page`), ".");
        td.replaceChildren(p);
        d.failed = true;
      });
    };
    d.show();
    return d.detail;
  }

  // A row shown when no sites match.
  const none = Object.assign(document.createElement("tr"), { hidden: true });
  none.innerHTML = `<td colspan="8">No sites match these filters.</td>`;
  tbody.append(none);

  const checkedValues = id => [...form.querySelectorAll(`#${id} input:checked`)].map(i => i.value);
  // Checked metric boxes as { c: metric, yes: true for "Yes" or false for "No" }.
  const checkedMetrics = () => [...form.querySelectorAll("#metric-list input:checked")]
    .map(i => ({ c: CRITERIA.find(c => c.key === i.dataset.key), yes: i.value === "yes" }));
  const currentFilters = () => ({ q: $("#q").value, types: checkedValues("type-list"), vendors: checkedValues("vendor-list"), metrics: checkedMetrics() });
  const mapRadio = () => document.querySelector('input[name="map"]:checked');
  const shownRows = () => rows.filter(d => pageLogic.matches(d, currentFilters()));

  function updateSummaries() {
    const label = (id, all) => { const v = checkedValues(id); return v.length === 1 ? v[0] : v.length ? `${v.length} selected` : all; };
    $("#type-summary").textContent = label("type-list", "All types");
    $("#vendor-summary").textContent = label("vendor-list", "All vendors");
    const n = checkedMetrics().length;
    $("#metrics-summary").textContent = n ? `${n} selected` : "Any";
  }

  // Shows the matching rows in the chosen order, each with its details under it if
  // they're open, and fades the map's circles for the governments the filters hide, with
  // each map's legend counting only the ones shown.
  function render() {
    const shown = shownRows().sort(pageLogic.compareRows(sort));
    const keep = new Set(shown.map(d => d.state));
    for (const d of byState.values()) {
      const isOpen = open.has(d.state) && !!d.button && (d.tr.parentElement !== tbody || keep.has(d.state));
      d.button?.setAttribute("aria-expanded", String(isOpen));
      if (!isOpen) d.detail?.remove();
      else if (d.tr.parentElement !== tbody) d.tr.after(detailRow(d));  // a benchmark site
    }
    rows.forEach(d => { d.tr.hidden = !keep.has(d.state); });
    tbody.prepend(...shown.flatMap(d => (open.has(d.state) && d.button ? [d.tr, detailRow(d)] : [d.tr])));
    none.hidden = shown.length > 0;
    $("#expand-all").textContent = shown.length && shown.every(d => open.has(d.state)) ? "Collapse all" : "Expand all";
    $("#count").textContent = shown.length === rows.length ? `Showing all ${rows.length} sites` : `Showing ${shown.length} of ${rows.length} sites`;
    document.querySelectorAll("#tbl th[data-key]").forEach(th =>
      th.setAttribute("aria-sort", th.dataset.key === sort.key ? (sort.dir > 0 ? "ascending" : "descending") : "none"));
    document.querySelectorAll(".map-view").forEach(view => {
      const circles = view.querySelectorAll("a[data-state]");
      circles.forEach(a => a.classList.toggle("out", !keep.has(a.dataset.state)));
      view.querySelectorAll(".map-legend [data-cls]").forEach(s => {
        const n = view.querySelectorAll(`a.${s.dataset.cls}:not(.out)`).length;
        s.querySelector(".n").textContent = n;
        s.hidden = !n;
      });
      const showing = view.querySelector(".map-showing");
      const n = view.querySelectorAll("a[data-state]:not(.out)").length;
      showing.textContent = `Showing ${n} of ${circles.length} that match the filters`;
      showing.hidden = n === circles.length;
    });
  }

  // Saves the filters and the map's metric in the page address.
  function syncHash() {
    const f = currentFilters();
    const hash = pageLogic.encodeHash({ ...f, metrics: f.metrics.map(({ c, yes }) => ({ key: c.key, yes })), map: mapRadio()?.value, open: [...open].map(s => byState.get(s).code) });
    history.replaceState(null, "", hash || location.pathname);
  }

  // Sets the filters, the map's metric, and the open details from the page address.
  function readHash() {
    const s = pageLogic.decodeHash(location.hash, CRITERIA);
    open.clear();
    // A two-letter code, such as "TX", or a government's name, from earlier versions.
    const d = byCode.get(String(s.state || "").toUpperCase()) || byState.get(s.state);
    if (d?.button) open.add(d.state);
    $("#q").value = s.q;
    form.querySelectorAll("#type-list input").forEach(i => { i.checked = s.types.includes(i.value); });
    form.querySelectorAll("#vendor-list input").forEach(i => { i.checked = s.vendors.includes(i.value); });
    form.querySelectorAll("#metric-list input").forEach(i => {
      i.checked = s.metrics.some(m => m.key === i.dataset.key && m.yes === (i.value === "yes"));
    });
    const radio = document.getElementById(`map-pick-${s.map}`);
    if (radio) radio.checked = true;
    updateSummaries();
  }

  // Opens a government's details, clearing the filters first if they hide it, and
  // scrolls to them.
  function showDetails(d) {
    if (d.tr.parentElement === tbody && !shownRows().includes(d)) {
      $("#q").value = "";
      form.querySelectorAll(".menu input").forEach(i => { i.checked = false; });
      updateSummaries();
    }
    open.add(d.state);
    render();
    syncHash();
    d.detail?.scrollIntoView({ block: "center" });
    d.button.focus({ preventScroll: true });
  }

  // Downloads the governments that match the filters, with the same columns and format as
  // the published data.csv. Benchmark sites aren't included.
  async function downloadCsv() {
    try {
      const res = await fetch(ROOT + "data.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { governments = [] } = await res.json();
      const keep = new Set(shownRows().map(d => d.state));
      const records = governments.filter(r => r.Benchmark !== true && keep.has(String(r.Government).trim()));
      const blob = new Blob([dataExport.toCsv(Object.keys(governments[0] || {}), records)], { type: "text/csv" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "procurement-software-landscape.csv" });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      // Fall back to every government's data.
      location.href = ROOT + "data.csv";
    }
  }

  // The column headings become sort buttons.
  document.querySelectorAll("#tbl th[data-key]").forEach(th => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: th.textContent });
    th.replaceChildren(b);
    b.addEventListener("click", () => {
      const key = th.dataset.key;
      sort = { key, dir: sort.key === key ? -sort.dir : (["state", "name", "vendor", "rank"].includes(key) ? 1 : -1) };
      render();
    });
  });
  $("#tbl caption").textContent = "Procurement websites by government, sortable. Select a government to see its scores.";

  // The filters update the list as they change, so pressing Enter in the search box
  // shouldn't submit the form and reload the page.
  form.addEventListener("submit", e => e.preventDefault());
  // Yes and No for the same metric can't both be checked.
  $("#metric-list").addEventListener("input", e => {
    const i = e.target;
    if (i.checked) form.querySelector(`#metric-list input[data-key="${i.dataset.key}"]:not([value="${i.value}"])`).checked = false;
  });
  ["#q", "#type-list", "#vendor-list", "#metric-list"].forEach(s => $(s).addEventListener("input", () => { updateSummaries(); render(); syncHash(); }));
  const menus = form.querySelectorAll(".menu");
  menus.forEach(menu => {
    menu.querySelector(".menu-clear").addEventListener("click", () => {
      menu.querySelectorAll("input").forEach(i => { i.checked = false; });
      updateSummaries();
      render();
      syncHash();
    });
    // Only one menu open at a time; close on Escape or a click outside it.
    menu.addEventListener("toggle", () => { if (menu.open) menus.forEach(m => m !== menu && (m.open = false)); });
    menu.addEventListener("keydown", e => {
      if (e.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); }
    });
  });
  document.addEventListener("click", e => menus.forEach(m => { if (m.open && !m.contains(e.target)) m.open = false; }));
  document.querySelectorAll('input[name="map"]').forEach(r => r.addEventListener("change", syncHash));
  // A map circle opens the government's details in the list. A click that opens a new
  // tab or window still opens its page.
  document.querySelector(".map-views")?.addEventListener("click", e => {
    const d = byState.get(e.target.closest("a[data-state]")?.dataset.state);
    if (!d?.button || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    showDetails(d);
  });
  $("#expand-all").addEventListener("click", () => {
    const shown = shownRows();
    const all = shown.every(d => open.has(d.state));
    shown.forEach(d => { if (all) open.delete(d.state); else open.add(d.state); });
    render();
    syncHash();
  });
  $("#csv").addEventListener("click", downloadCsv);
  const scrollToOpen = () => { if (open.size) byState.get([...open][0]).detail?.scrollIntoView({ block: "center" }); };
  window.addEventListener("hashchange", () => { readHash(); render(); scrollToOpen(); });

  readHash();
  form.hidden = false;
  render();
  scrollToOpen();
})();
