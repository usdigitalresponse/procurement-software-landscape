// ESLint's settings, for the "lint" check in .github/workflows/check-data.yml. Run it from
// the repository folder with the same version the workflow uses (ESLINT_VERSION there):
//   npx eslint@10.16.0
//
// This file imports nothing, so ESLint runs with npx and the repository still needs no
// package.json or installed packages. That's why the recommended rules and the globals
// are listed here rather than imported from @eslint/js and the globals package.

// ESLint's recommended rules: @eslint/js 10.0.1's "recommended" config. When you update
// ESLint, compare this list with that version's src/configs/eslint-recommended.js.
const RECOMMENDED = Object.fromEntries([
  "constructor-super", "for-direction", "getter-return", "no-async-promise-executor",
  "no-case-declarations", "no-class-assign", "no-compare-neg-zero", "no-cond-assign",
  "no-const-assign", "no-constant-binary-expression", "no-constant-condition",
  "no-control-regex", "no-debugger", "no-delete-var", "no-dupe-args", "no-dupe-class-members",
  "no-dupe-else-if", "no-dupe-keys", "no-duplicate-case", "no-empty", "no-empty-character-class",
  "no-empty-pattern", "no-empty-static-block", "no-ex-assign", "no-extra-boolean-cast",
  "no-fallthrough", "no-func-assign", "no-global-assign", "no-import-assign", "no-invalid-regexp",
  "no-irregular-whitespace", "no-loss-of-precision", "no-misleading-character-class",
  "no-new-native-nonconstructor", "no-nonoctal-decimal-escape", "no-obj-calls", "no-octal",
  "no-prototype-builtins", "no-redeclare", "no-regex-spaces", "no-self-assign", "no-setter-return",
  "no-shadow-restricted-names", "no-sparse-arrays", "no-this-before-super", "no-unassigned-vars",
  "no-undef", "no-unexpected-multiline", "no-unreachable", "no-unsafe-finally", "no-unsafe-negation",
  "no-unsafe-optional-chaining", "no-unused-labels", "no-unused-private-class-members",
  "no-unused-vars", "no-useless-assignment", "no-useless-backreference", "no-useless-catch",
  "no-useless-escape", "no-with", "preserve-caught-error", "require-yield", "use-isnan",
  "valid-typeof",
].map(rule => [rule, "error"]));

const readonly = names => Object.fromEntries(names.map(n => [n, "readonly"]));

module.exports = [
  // A copy of a published library, kept as it is, and the local preview (scripts/preview.js).
  { ignores: ["assets/js/js-yaml.min.js", "_preview/"] },

  { rules: RECOMMENDED },

  // The landscape page's scripts. They're classic scripts, loaded in order by index.html,
  // so each one's globals are visible to the ones after it. They also run in Node.js for
  // the scripts and tests, through module.exports and require().
  {
    files: ["assets/js/**/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: readonly([
        // The browser.
        "window", "document", "location", "history", "fetch", "URL", "URLSearchParams", "Blob", "setTimeout", "DOMParser",
        // Node.js, where these files are also used.
        "module", "require",
        // Defined by the files loaded before filters.js.
        "scoring", "metrics", "dataExport", "pageLogic",
      ]),
    },
  },

  // The scripts, the tests, and this file, which run in Node.js.
  {
    files: ["scripts/**/*.js", "tests/**/*.js", "eslint.config.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: readonly([
        "require", "module", "exports", "__dirname", "__filename", "process", "console", "Buffer",
        "URL", "URLSearchParams", "fetch", "AbortController", "AbortSignal", "structuredClone",
        "setTimeout", "clearTimeout", "setInterval", "clearInterval",
      ]),
    },
  },
];
