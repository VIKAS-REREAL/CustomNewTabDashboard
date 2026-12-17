# Custom Homepage OS

A calm, fast new-tab homepage for the apps and bookmarks you reach for every day. Built as a lightweight browser extension with plain HTML, CSS, and JavaScript—no account, build step, or subscription.

## Features

- Pin as many web apps and bookmarks as you need; search, reorder, edit, and open them quickly.
- Recent apps, local time/date, optional local weather, and favicon fallbacks.
- Light, dark, and system themes, background options, and adjustable pin size.
- Export your pinned apps to JSON and import them in another browser profile or device.
- Your settings and apps stay in that browser profile using `chrome.storage.local`.
- Keyboard-friendly controls, responsive layout, and reduced-motion support.

## Install (Chrome / Chromium browsers)

1. Download the repository as a ZIP and extract it, or clone it.
2. Open `chrome://extensions` (or your browser's extensions page).
3. Turn on **Developer mode**.
4. Choose **Load unpacked** and select this project folder (the one containing `manifest.json`).
5. Open a new tab. Keep the folder in place while the extension is installed.

For updates, download/extract the latest version and use **Reload** on the extension card. Chromium-based browsers such as Edge and Brave use a similar process. Firefox does not support Chrome's `chrome_url_overrides` manifest feature in the same way, so compatibility may require a Firefox-specific package.

## Apps backup

Open **Settings → Apps backup → Export apps** to save a JSON file. On the other profile, load the extension and choose **Import apps**. Import replaces the current pinned-app list after confirmation. Other settings (theme/background) are profile-local and are not included in this apps-only backup.

## Privacy

There is no account or analytics. Pins and preferences are stored locally in the browser profile. Weather uses browser location only when available and requests forecast data from Open-Meteo; you can deny location permission. Favicon fallback providers may receive the domain of a pinned site when its icon is requested. Remove any unwanted host access in the manifest if you prefer to limit network requests.

## Customize

Use the Settings drawer for theme, background, and pin size. Advanced users can edit `newtab.css`, `newtab.html`, and `newtab.js` directly; after changes, reload the extension from its extensions page. The favicon artwork is `icons/logo.svg`.

## Project structure

- `manifest.json` — extension metadata and new-tab override
- `newtab.html`, `newtab.css`, `workspace.css`, `newtab.js` — workspace interface and behavior
- `settings.js` — local preferences and theme/background application
- `background.js` — extension background behavior
- `icons/` — favicon artwork

## License

No license has been added yet. Add a license file before accepting contributions or explicitly granting reuse rights.
