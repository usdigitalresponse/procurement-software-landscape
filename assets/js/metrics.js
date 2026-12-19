// The metrics the landscape scores. The landscape page (index.html), the scoring rules
// (assets/js/scoring.js), and the scripts in scripts/ all read this list, so they
// always agree.
//
// Each metric has:
// - group: its section, "general", "notice" (the notices list), or "posting" (an
//   individual posting);
// - key: its points field in the published data, G1 to P8, by section and order;
// - max: the most points it can earn. The maximums must add up to 100;
// - label: its short name on the landscape page;
// - field: its answer field in Procurement-Software-Landscape.yaml;
// - anchor: the ID of its heading in Scoring-Metrics.md, which the page links to.
//   Change it when you rename that heading.
//
// When you add, remove, or rename a metric, also update the correction form,
// .github/ISSUE_TEMPLATE/correction.yml. scripts/check-data.js checks all of these.
//
// In the browser this file defines window.metrics. In Node.js, require() it.

(function (metrics) {
  metrics.CRITERIA = [
    { group: "general", key: "G1", max: 5,  label: "Web design system in use", field: "Web design system in use", anchor: "web-design-system-in-use-5-pts" },
    { group: "general", key: "G2", max: 5,  label: "Data standard is published", field: "Data standard is published", anchor: "data-standard-is-published-5-pts" },
    { group: "notice",  key: "N1", max: 10, label: "Notices list has a direct URL", field: "Notices list has a direct URL", anchor: "solicitation-posting-notices-list-has-a-direct-url-10-pts" },
    { group: "notice",  key: "N2", max: 5,  label: "Includes local listings", field: "Includes local listings", anchor: "includes-local-listings-5-pts" },
    { group: "notice",  key: "N3", max: 5,  label: "Data export of notices list", field: "Data export of notices list", anchor: "data-export-of-notices-list-5-pts" },
    { group: "notice",  key: "N4", max: 5,  label: "Lighthouse performance", field: "Lighthouse performance, notices list", anchor: "lighthouse-performance-for-the-notices-list-5-pts" },
    { group: "notice",  key: "N5", max: 5,  label: "Lighthouse accessibility", field: "Lighthouse accessibility, notices list", anchor: "lighthouse-accessibility-for-the-notices-list-5-pts" },
    { group: "posting", key: "P1", max: 25, label: "Direct URL to an individual posting", field: "Direct URL to an individual posting", anchor: "direct-url-to-an-individual-posting-25-pts" },
    { group: "posting", key: "P2", max: 5,  label: "Individual posting page", field: "Individual posting page", anchor: "individual-posting-page-5-pts" },
    { group: "posting", key: "P3", max: 5,  label: "Contact name and email", field: "Contact name and email", anchor: "contact-name-and-email-5-pts" },
    { group: "posting", key: "P4", max: 5,  label: "Project summary", field: "Project summary", anchor: "project-summary-5-pts" },
    { group: "posting", key: "P5", max: 5,  label: "Data export of posting", field: "Data export of posting", anchor: "data-export-of-posting-5-pts" },
    { group: "posting", key: "P6", max: 5,  label: "Documents without registration", field: "Documents without registration", anchor: "documents-without-registration-5-pts" },
    { group: "posting", key: "P7", max: 5,  label: "Lighthouse performance", field: "Lighthouse performance, posting page", anchor: "lighthouse-performance-for-the-posting-page-5-pts" },
    { group: "posting", key: "P8", max: 5,  label: "Lighthouse accessibility", field: "Lighthouse accessibility, posting page", anchor: "lighthouse-accessibility-for-the-posting-page-5-pts" },
  ];
})(typeof module !== "undefined" && module.exports ? module.exports : (window.metrics = {}));
