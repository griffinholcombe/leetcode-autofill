# Safari setup (macOS)

Safari cannot load an unpacked extension folder the way Chrome can. It needs a small macOS wrapper app
that contains the web extension. This repository includes that wrapper as an Xcode project in
[`safari/`](safari/), and it uses the same files from [`extension/`](extension/) — there is no second copy
of the autocomplete code to maintain.

The finished app runs on **macOS 11 Big Sur or later** and supports **Safari 14 or later**.

## What you need

- A Mac with macOS 11 or later.
- **Xcode 15 or newer** (a large download from the Mac App Store). Xcode itself needs a newer macOS than
  11, but the app it builds still runs on macOS 11 and later.
- An Apple ID added to Xcode for signing. A free Apple ID works for local use; see
  [Signing and permanence](#signing-and-permanence) for the limits.
- Node 18 or newer only if you want to run the test suite.

## Open the project

From the repository root:

```bash
npm run safari:open
```

That opens `safari/LeetCodeAutocomplete/LeetCodeAutocomplete.xcodeproj` in Xcode. You can also open that
file from Finder.

## Build and run it once

1. In Xcode, select the **LeetCodeAutocomplete** scheme at the top and the **My Mac** destination.
2. Select the **LeetCodeAutocomplete** project in the navigator, then the **LeetCodeAutocomplete** target,
   and open **Signing & Capabilities**.
3. Choose your **Team** under *Signing*. Leave **Automatically manage signing** on.
4. Repeat step 3 for the **LeetCodeAutocomplete Extension** target. Both targets must be signed by the
   same team.
5. Press **⌘R** (Run). The small wrapper app opens; it only tells you whether the extension is enabled.
   You do not need to keep this app running for autocomplete to work.

Selecting a team is a local change: Xcode writes your Team ID into `project.pbxproj`. Leave that line out
of commits when you open a pull request (or build with `DEVELOPMENT_TEAM=...` on the command line instead).

If Xcode reports that the bundle identifier is unavailable, change it for both targets (for example to
`com.yourname.leetcodeautocomplete` and `com.yourname.leetcodeautocomplete.Extension`), then update
`extensionBundleIdentifier` at the top of `safari/LeetCodeAutocomplete/LeetCodeAutocomplete/ViewController.swift`
to match the extension's new identifier.

### Turn it on in Safari

1. In Safari, choose **Safari → Settings → Extensions** (on macOS 11 and 12 this is
   **Safari → Preferences → Extensions**).
2. Enable **LeetCode Autocomplete** in the list.
3. Click the extension and allow access to **leetcode.com** and **leetcode.cn**
   (choose **Always Allow** so suggestions work without asking on every visit).
4. Open or refresh a LeetCode problem and start typing.

If the extension does not appear in Safari's list, enable the Develop menu first
(**Safari → Settings → Advanced → Show features for web developers**), then choose
**Develop → Allow Unsigned Extensions** and reopen Safari. This is only needed for unsigned builds; a
normal Xcode-signed build should appear without it.

To confirm the page half loaded, open the problem page's JavaScript console and look for:

```text
[LeetCode Autocomplete] enabled
```

## Install permanently in `/Applications`

Safari finds the extension through the wrapper app. Keep the app in `/Applications` and do not move or
delete it after enabling the extension; if the app is removed, the extension disappears too.

### Build a Release copy

In Xcode:

1. Select the **LeetCodeAutocomplete** scheme and **My Mac**.
2. Choose **Product → Archive**.
3. In the Organizer window, click **Distribute App**, then **Copy App**, and save the exported app
   somewhere temporary. Keep signing enabled so the extension stays trusted by Safari.
4. Quit the wrapper app if it is running.
5. Move the exported **LeetCodeAutocomplete.app** into `/Applications`.
6. Launch it once from `/Applications`:

   ```bash
   open "/Applications/LeetCodeAutocomplete.app"
   ```

7. Enable the extension in Safari again if it is not already on.

If Xcode refuses to export with a free Apple ID, use the command-line Release build below instead; it
produces the same app and works with development signing.

You can also build from the command line. This produces the app at
`safari/build/Build/Products/Release/LeetCodeAutocomplete.app` (replace `YOUR_TEAM_ID` with the
10-character Team ID shown in Xcode's Signing & Capabilities):

```bash
xcodebuild \
  -project safari/LeetCodeAutocomplete/LeetCodeAutocomplete.xcodeproj \
  -scheme LeetCodeAutocomplete \
  -configuration Release \
  -derivedDataPath safari/build \
  -allowProvisioningUpdates \
  DEVELOPMENT_TEAM=YOUR_TEAM_ID \
  build
```

Copy that app to `/Applications` with Finder, or with `ditto` so the code signature and metadata are
preserved. Quit the app first, and remove an older copy so stale resources are not left behind:

```bash
rm -rf "/Applications/LeetCodeAutocomplete.app"
ditto "safari/build/Build/Products/Release/LeetCodeAutocomplete.app" \
      "/Applications/LeetCodeAutocomplete.app"
open "/Applications/LeetCodeAutocomplete.app"
```

The `safari/build/` folder is generated output and is git-ignored.

### Verify the installed copy

```bash
codesign --verify --deep --strict "/Applications/LeetCodeAutocomplete.app"
pluginkit -m -p com.apple.Safari.web-extension | grep -i leetcode
```

`codesign` should print nothing and exit successfully. `pluginkit` should show the extension; if it does
not, launch the app once more and restart Safari.

## Signing and permanence

Safari trusts an extension because its containing app is code-signed. That has a few practical
consequences:

- **A signed development build** (what Xcode produces when you select your team) works permanently as
  long as the app stays in `/Applications` and the signing certificate/profile remains valid. A free
  Apple ID is enough to sign a build for your own Mac, but its development credentials are temporary. If
  Safari stops listing the extension after a while, open the project in Xcode and run it again to re-sign
  and reinstall the app.
- **An unsigned or ad-hoc build** only works while Safari's **Develop → Allow Unsigned Extensions** is
  enabled. Safari resets that setting when it quits, so you would have to turn it on again after every
  Safari restart. Use it for testing, not for daily use.
- **For distribution to other people**, use a paid Apple Developer Program membership and distribute
  through the App Store (or sign and notarize a Developer ID build). Do not distribute a build signed with
  your personal development certificate.

To build without signing — useful only to check that the project compiles — use:

```bash
npm run safari:build
```

That is the same as running:

```bash
xcodebuild \
  -project safari/LeetCodeAutocomplete/LeetCodeAutocomplete.xcodeproj \
  -scheme LeetCodeAutocomplete \
  -configuration Release \
  -derivedDataPath safari/build \
  CODE_SIGNING_ALLOWED=NO \
  build
```

That app will require **Allow Unsigned Extensions**, as described above.

## How the Safari version shares the Chrome code

| Path | Purpose |
|---|---|
| `extension/` | The whole extension: manifest, autocomplete logic, Monaco glue, bridge, popup and icons. Chrome loads this folder directly; the Safari Xcode project references these files in place. |
| `safari/manifest.json` | Safari's Manifest V2 manifest. It names the same sites, icons, popup and version as the Chrome manifest. |
| `safari/page-inject.js` | Safari-only bootstrap. Safari content scripts run in an isolated world, so this script inserts `core.js` and `inject.js` into the page world with `<script>` tags. Chrome uses a `"world": "MAIN"` content script instead and never loads this file. |
| `safari/LeetCodeAutocomplete/` | The Xcode wrapper app and Safari extension target. Its Resources build phase copies the shared files from `extension/` and the two Safari-only files from `safari/`. |
| `safari/build/` | Xcode build output (generated, git-ignored). |

The only Safari-specific code is `safari/page-inject.js`, the MV2 manifest, and the Swift wrapper generated
by Apple's converter. Everything that implements autocomplete stays in `extension/`, so changes apply to
both browsers after rebuilding the Safari app.

## Updating after changing the extension

1. Run `npm test` from the repository root.
2. In Xcode, build and run again (or archive and replace the app in `/Applications`).
3. Reload any open LeetCode tab.

Safari copies the web-extension files into the app at build time, so editing `extension/core.js` alone
does not update an already-installed Safari app. Chrome is different: it reads the unpacked folder directly
and only needs the extension reloaded in `chrome://extensions`.

## Troubleshooting

| Problem | Fix |
|---|---|
| The extension is not listed in Safari | Launch the wrapper app from `/Applications` once. Make sure Safari is 14 or newer. Check **Develop → Allow Unsigned Extensions** if the build is unsigned. Restart Safari, then look again. |
| “Safari can’t verify the extension” or it disappears after a restart | The app is unsigned, ad-hoc signed, or the signing certificate expired. Rebuild with your team selected in Xcode, keep the app in `/Applications`, and launch it once. |
| The popup says “Open a LeetCode problem” | Refresh the LeetCode tab after installing or updating the extension. Confirm the extension has permission for leetcode.com in Safari Settings → Extensions. |
| No suggestions appear | Check the console for `[LeetCode Autocomplete] enabled`. Make sure **Autocomplete** is on in the toolbar popup. Try Ctrl+Space to open the list manually. |
| The extension appears twice | An old copy is still registered, often in `~/Downloads` or an Xcode DerivedData folder. Quit Safari, delete the extra copy, launch the `/Applications` copy, and restart Safari. |
| Xcode says a development team is required | Select your Apple ID team under **Signing & Capabilities** for both the app and the extension target. |
| The build fails after changing bundle IDs | Update `extensionBundleIdentifier` in `ViewController.swift` to the extension target's new bundle ID, and keep the extension ID prefixed with the app ID. |

## Uninstalling

1. Turn the extension off or remove it in Safari Settings → Extensions.
2. Quit Safari.
3. Delete `/Applications/LeetCodeAutocomplete.app`.
4. Optionally restart Safari so the extension list refreshes.
