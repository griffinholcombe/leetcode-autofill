/* global LCAC_DEFAULTS, chrome, browser */
const api = typeof browser !== 'undefined' ? browser : chrome;   // promise-based if available
const callbackApi = typeof browser === 'undefined';              // otherwise Chrome callbacks

// Safari (and Chrome 148+) expose the promise-based browser.* namespace; Chrome's classic
// chrome.* namespace uses callbacks. Support both without assuming either browser's quirks.
function call(fn, args, fallback, done) {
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
}

const LANG_NAMES = {
  python: 'Python', cpp: 'C++', c: 'C', java: 'Java', javascript: 'JavaScript', typescript: 'TypeScript',
  csharp: 'C#', go: 'Go', rust: 'Rust', kotlin: 'Kotlin', swift: 'Swift',
};

const switches = [...document.querySelectorAll('input[data-key]')];
const options = document.getElementById('options');
const statusEl = document.getElementById('status');
const statusText = document.getElementById('statusText');

function render(settings) {
  switches.forEach((el) => { el.checked = !!settings[el.dataset.key]; });
  options.classList.toggle('disabled', !settings.enabled);
}

function setStatus(state, text) {
  statusEl.dataset.state = state;
  statusText.textContent = text;
}

function refreshStatus() {
  call(api.tabs.query.bind(api.tabs), [{ active: true, currentWindow: true }], [], (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab) return setStatus('none', 'No active tab');
    call(api.tabs.sendMessage.bind(api.tabs), [tab.id, { type: 'lcac:getStatus' }], null, (res) => {
      // Reading lastError also stops Chrome from logging an unchecked runtime error when the
      // current tab is not a LeetCode page with a content script.
      const failed = !!(api.runtime && api.runtime.lastError);
      if (!res || failed) {
        return setStatus('none', 'Open a LeetCode problem (refresh if already open)');
      }
      if (res.state === 'off') return setStatus('off', 'Turned off');
      if (res.state === 'waiting') return setStatus('waiting', 'Waiting for the code editor…');
      if (res.state === 'active') {
        const name = LANG_NAMES[res.lang] || res.lang;
        if (!name) return setStatus('active', 'Active');
        return setStatus('active', `Active · ${name}${res.typed ? '' : ' (basic methods)'}`);
      }
      return setStatus('none', 'Not running on this page');
    });
  });
}

call(api.storage.local.get.bind(api.storage.local), [LCAC_DEFAULTS], LCAC_DEFAULTS, (settings) => {
  render(settings);
  switches.forEach((el) => {
    el.addEventListener('change', () => {
      settings[el.dataset.key] = el.checked;
      render(settings);
      call(api.storage.local.set.bind(api.storage.local), [{ [el.dataset.key]: el.checked }], undefined,
        () => setTimeout(refreshStatus, 250));
    });
  });
});

refreshStatus();
