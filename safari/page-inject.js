// Safari-only bootstrap. Safari runs content scripts in an isolated world, so this script loads the
// page-world half of the extension (core.js and inject.js) with <script> tags. Web-accessible
// extension resources bypass the page's CSP, so LeetCode's script policy does not block them.
// Chrome uses a "world": "MAIN" content script instead and never loads this file.
(() => {
  /* global browser, chrome */
  const api = typeof browser !== 'undefined' ? browser : chrome;
  if (!api || !api.runtime || typeof api.runtime.getURL !== 'function') return;

  const parent = () => document.head || document.documentElement;
  const load = (file) => new Promise((resolve) => {
    const el = document.createElement('script');
    el.src = api.runtime.getURL(file);
    el.async = false;
    el.onload = el.onerror = () => { el.remove(); resolve(); };
    parent().appendChild(el);
  });

  // core.js defines window.__lcAC, which inject.js reads immediately when it starts.
  load('core.js').then(() => load('inject.js'));
})();
