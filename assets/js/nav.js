// The government picker in every page's header: choose a government and press Go to
// open its page, such as tx/. scripts/government-pages.js fills in the choices when the
// site is built. In a local preview there are no government pages, so the picker stays
// hidden. Pages are found from this script's own URL (assets/js/nav.js), so it works on
// the landscape, the scoring metrics page, and the government pages alike.
(() => {
  const root = new URL("../../", document.currentScript.src);
  const form = document.getElementById("gov-pick");
  const picker = document.getElementById("government-picker");
  if (!form || !picker || picker.options.length < 2) return;
  form.hidden = false;
  form.addEventListener("submit", e => {
    e.preventDefault();
    if (picker.value) location.href = new URL(picker.value + "/", root).href;
  });
})();
