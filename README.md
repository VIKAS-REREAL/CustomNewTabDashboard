# Custom Homepage OS

A dark, playful new tab for people with lots of pinned apps and bookmarks. Built with plain HTML, CSS, and JavaScript—no build step, no account, and no paid service required.

## Features

- A flexible pin grid with groups; drag pins onto group tabs to organize them.
- Fuzzy search across pins and browser bookmarks (`gthub` can find GitHub).
- Bulk-add URLs or choose from existing bookmarks.
- Custom image icons, an on-device favicon cache (up to 4 MB) for offline restarts, and a colored-letter fallback. Icons are cached as compact 64 px PNGs as soon as they load.
- Accent colors, selectable pin sizes, wallpaper images, and an animated liquid-glass treatment.
- **Animate wallpaper** switch in Settings to stop the moving background and image refraction effects.
- Local clock, optional weather, and 12/24-hour display.
- Export/import backups for pins and preferences.
- The Focus Aperture PNG is used as the page favicon and extension artwork.

## Install (Chrome / Chromium browsers)

1. Download the repository ZIP and extract it into a folder you will keep in place.
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`.
4. Open a new tab. After updating the files, click **Reload** on the extension card.

This package uses Chromium's `chrome_url_overrides` API. It is not currently packaged for Firefox or Safari.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| Type any key, or `Ctrl/⌘ + K` | Focus search |
| `Enter` / `Ctrl/⌘ + Enter` | Open result / open in a new tab |
| `Shift + Enter` | Search the web |
| `Esc` | Clear search or close an overlay |
| Right-click a pin | Open pin actions |

## Data and privacy

Pins and settings are stored in the current browser profile using `chrome.storage.local`. There is no account or analytics. Use **Settings → Backup** to export or import a JSON backup.

The manifest requests bookmark, storage, geolocation, favicon, and web-host access. Favicon lookup can contact Google and the pinned site's origin unless **Private icons** is enabled. Optional weather requests the browser's current location when enabled, rounds coordinates to roughly 100 m, and fetches the local forecast from Open-Meteo. A reverse-geocoding lookup from OpenStreetMap provides the city/locality label (cached locally for 30 days); the forecast itself is cached briefly for the same coordinates. Weather is a nearby forecast-grid estimate, not a sensor reading at an exact address. Disable Weather in Settings to stop future location/weather lookups. You can deny location permission at the browser prompt. Favicon copies are held locally in a size-limited cache so icons already loaded can remain visible offline; use **Reload icons** in Settings to clear and rebuild that cache.

## Project files

- `newtab.html`, `newtab.css`, `newtab.js` — interface, styling, and app behavior
- `glass.js` — optional WebGL liquid-glass effect (CSS background remains as fallback)
- `lib.js` — URL and fuzzy-search helpers
- `background.js` — extension service worker
- `icons/` — Focus Aperture favicon and extension icon sizes
- `logos/` — logo explorations

## License

See `LICENSE` for the MIT License.
