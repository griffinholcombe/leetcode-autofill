// Runs in the extension's isolated world: relays the on/off toggles from extension storage to the
// page script, and remembers the page script's status so the popup can show it.
// It never reads your code, never makes network requests, and accepts only validated messages.
(() => {
  /* global LCAC_DEFAULTS, chrome, browser */
  const api = typeof browser !== 'undefined' ? browser : chrome;   // promise-based if available
  const callbackApi = typeof browser === 'undefined';              // otherwise Chrome callbacks
  const ORIGIN = window.location.origin;
  const STATES = new Set(['waiting', 'active', 'off']);
  let status = { state: 'waiting' };

  // Safari (and Chrome 148+) expose the promise-based browser.* namespace; Chrome's classic
  // chrome.* namespace uses callbacks. Support both without assuming either browser's quirks.
  const call = (fn, args, fallback, done) => {
    let settled = false;
    const finish = (value) => { if (!settled) { settled = true; done(value); } };
    const fromPromise = (result) => {
      if (result && typeof result.then === 'function') {
        result.then(finish, () => finish(fallback));
        return true;
      }
      return false;
    };
    try {
      const result = callbackApi ? fn.apply(api, args.concat([finish])) : fn.apply(api, args);
      if (fromPromise(result)) return;
      if (!callbackApi) { finish(fallback); return; }
    } catch (_) {
      // A promise-only chrome shim rejected the callback: retry without it.
      try {
        if (!fromPromise(fn.apply(api, args))) finish(fallback);
      } catch (_) { finish(fallback); }
    }
  };

  // Keep only the known boolean toggles.
  const cleanSettings = (obj) => {
    const out = {};
    for (const k of Object.keys(LCAC_DEFAULTS)) {
      out[k] = obj && typeof obj[k] === 'boolean' ? obj[k] : LCAC_DEFAULTS[k];
    }
    return out;
  };

  // Keep only a state word, a short language id and a boolean.
  const cleanStatus = (s) => {
    if (!s || !STATES.has(s.state)) return null;
    const out = { state: s.state };
    if (typeof s.lang === 'string' && /^[a-z+#]{1,20}$/.test(s.lang)) out.lang = s.lang;
    if (typeof s.typed === 'boolean') out.typed = s.typed;
    return out;
  };

  const sendSettings = () => {
    call(api.storage.local.get.bind(api.storage.local), [LCAC_DEFAULTS], LCAC_DEFAULTS, (stored) => {
      window.postMessage({ __lcac: 'toPage', type: 'settings', settings: cleanSettings(stored) }, ORIGIN);
    });
  };

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || e.origin !== ORIGIN || !d || d.__lcac !== 'toBridge') return;
    if (d.type === 'hello') sendSettings();
    else if (d.type === 'status') { const s = cleanStatus(d.status); if (s) status = s; }
  });

  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') sendSettings();
  });

  api.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender && sender.id && sender.id !== api.runtime.id) return;
    if (msg && msg.type === 'lcac:getStatus') reply(status);
  });

  sendSettings();
})();
