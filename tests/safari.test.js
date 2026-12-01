// Safari build checks: shared code is reused (not copied), the MV2 manifest is complete, and the
// extension stays compatible with Safari 14 on macOS 11.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

let ok = true;
const t = (condition, message) => { if (!condition) { ok = false; console.log('FAIL', message); } };

const chrome = JSON.parse(read('extension/manifest.json'));
const safari = JSON.parse(read('safari/manifest.json'));

// Keep the two store listings and versions in sync.
for (const field of ['name', 'version', 'description', 'icons']) {
  t(JSON.stringify(safari[field]) === JSON.stringify(chrome[field]), `safari ${field} matches extension manifest`);
}

// Manifest V2 is what Safari 14 (macOS 11) understands.
t(safari.manifest_version === 2, 'safari manifest is Manifest V2');
t(!('minimum_chrome_version' in safari), 'no Chrome-only keys in safari manifest');
t(!JSON.stringify(safari).includes('"world"'), 'no "world" content-script key (Safari 14 lacks MAIN-world scripts)');
t(safari.browser_action && safari.browser_action.default_popup === 'popup.html', 'safari uses browser_action popup');
t(JSON.stringify(safari.permissions) === JSON.stringify(['storage']), 'safari asks only for storage');
t(!safari.host_permissions && !safari.optional_permissions, 'no extra safari permissions');

const min = safari.browser_specific_settings && safari.browser_specific_settings.safari &&
  safari.browser_specific_settings.safari.strict_min_version;
t(min && parseFloat(min) <= 14.0, 'safari minimum version is 14.0 or lower');

const matches = safari.content_scripts.map((entry) => entry.matches);
t(matches.every((m) => JSON.stringify(m) === JSON.stringify(chrome.content_scripts[0].matches)),
  'safari content scripts run on the same sites as Chrome');

// Everything named in the manifest must exist, either in safari/ or in the shared extension/.
const resources = new Set([
  ...Object.values(safari.icons),
  ...Object.values(safari.browser_action.default_icon),
  safari.browser_action.default_popup,
  ...safari.content_scripts.flatMap((entry) => entry.js),
  ...safari.web_accessible_resources,
]);
for (const file of resources) {
  t(exists(path.join('safari', file)) || exists(path.join('extension', file)), `safari resource exists: ${file}`);
}

// The page-world bridge has to load core.js first.
const pageInject = read('safari/page-inject.js');
t(/load\('core\.js'\)\.then\(\(\) => load\('inject\.js'\)\)/.test(pageInject),
  'page-inject loads core.js before inject.js');
t(safari.web_accessible_resources.includes('core.js') && safari.web_accessible_resources.includes('inject.js'),
  'page-world scripts are web accessible');

// Safari 14-16.3 can't parse regex lookbehind, so core.js must not use one.
t(!/\(\?<[=!]/.test(read('extension/core.js')), 'core.js avoids regex lookbehind for older Safari');

// The Xcode project must point at the shared files instead of keeping copies of them.
const pbx = read('safari/LeetCodeAutocomplete/LeetCodeAutocomplete.xcodeproj/project.pbxproj');
for (const file of ['core.js', 'inject.js', 'defaults.js', 'bridge.js', 'popup.js', 'popup.html', 'popup.css', 'icons']) {
  t(pbx.includes(`path = "../../../extension/${file}"`), `Xcode project references shared extension/${file}`);
}
t(pbx.includes('path = "../../manifest.json"'), 'Xcode project references safari/manifest.json');
t(pbx.includes('path = "../../page-inject.js"'), 'Xcode project references safari/page-inject.js');
t(pbx.includes('MACOSX_DEPLOYMENT_TARGET = 11.0;'), 'Xcode app deploys back to macOS 11');
t(pbx.includes('PRODUCT_BUNDLE_IDENTIFIER = com.leetcodeautocomplete.Extension;'), 'Xcode extension bundle id is set');
t(pbx.includes('PRODUCT_BUNDLE_IDENTIFIER = com.leetcodeautocomplete;'), 'Xcode app bundle id is set');
const xcodeVersions = [...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((match) => match[1]);
t(xcodeVersions.length > 0 && xcodeVersions.every((version) => version === chrome.version),
  'all Xcode marketing versions match the extension manifest');

// No duplicate copies of the web-extension code inside safari/.
const sharedNames = new Set(['core.js', 'inject.js', 'defaults.js', 'bridge.js', 'popup.js', 'popup.html', 'popup.css']);
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'build' || entry.name === 'xcuserdata' ||
        entry.name.endsWith('.xcodeproj') || entry.name === '.DS_Store') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (sharedNames.has(entry.name)) {
      ok = false;
      console.log('FAIL duplicate copy in safari/:', path.relative(root, full));
    }
  }
};
walk(path.join(root, 'safari'));

// Safari exposes browser.* with promises and no chrome.* alias. The bridge must work with that.
const posted = [], handlers = {};
const stored = { enabled: 'yes', snippets: false, evil: '<img onerror=alert(1)>' };
const ctx = {
  window: {
    location: { origin: 'https://leetcode.com' },
    postMessage: (message, origin) => posted.push([message, origin]),
    addEventListener: (type, fn) => { handlers.windowMessage = fn; },
  },
  browser: {
    runtime: { id: 'me', onMessage: { addListener: (fn) => { handlers.runtimeMessage = fn; } } },
    storage: {
      // A synchronous thenable stands in for Safari's promise.
      local: { get: (defaults) => ({ then: (resolve) => resolve(Object.assign({}, defaults, stored)) }) },
      onChanged: { addListener: () => {} },
    },
  },
};
ctx.window.window = ctx.window;
vm.createContext(ctx);
vm.runInContext(read('extension/defaults.js') + read('extension/bridge.js'), ctx);

t(posted.length === 1, 'safari bridge posts settings once');
t(posted[0] && posted[0][1] === 'https://leetcode.com', 'safari bridge posts to its own origin');
t(posted[0] && posted[0][0].settings.enabled === true && posted[0][0].settings.snippets === false &&
  !('evil' in posted[0][0].settings), 'safari bridge sanitizes settings');
handlers.windowMessage({ source: ctx.window, origin: 'https://leetcode.com',
  data: { __lcac: 'toBridge', type: 'status', status: { state: 'active', lang: 'python' } } });
let status;
handlers.runtimeMessage({ type: 'lcac:getStatus' }, { id: 'me' }, (reply) => { status = reply; });
t(status && status.state === 'active' && status.lang === 'python', 'safari bridge answers the popup');

// Chrome's classic chrome.* namespace passes results to callbacks instead of returning promises.
const chromePosted = [];
const chromeCtx = {
  window: {
    location: { origin: 'https://leetcode.com' },
    postMessage: (message, origin) => chromePosted.push([message, origin]),
    addEventListener: () => {},
  },
  chrome: {
    runtime: { id: 'me', onMessage: { addListener: () => {} } },
    storage: {
      local: { get: (defaults, reply) => reply(Object.assign({}, defaults, { enabled: false })) },
      onChanged: { addListener: () => {} },
    },
  },
};
chromeCtx.window.window = chromeCtx.window;
vm.createContext(chromeCtx);
vm.runInContext(read('extension/defaults.js') + read('extension/bridge.js'), chromeCtx);
t(chromePosted.length === 1, 'chrome bridge posts settings once');
t(chromePosted[0] && chromePosted[0][0].settings.enabled === false, 'chrome bridge reads callback result');

console.log(ok ? 'safari checks passed' : 'SAFARI CHECKS FAILED');
process.exit(ok ? 0 : 1);
