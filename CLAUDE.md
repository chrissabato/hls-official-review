# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An HLS video review tool. Paste any HLS stream URL and watch it with fine-grained playback controls.

## Running locally

No build step — Tailwind CSS and HLS.js are loaded from CDN at runtime. Open `index.html` directly in a browser, or serve it with any static file server:

```
npx serve .
# or
python3 -m http.server 8080
```

## Architecture

### Entry point

- **`index.html`** — Single page. URL input, demo button, and the shared video player. A `?url=<stream>` query parameter opens the player directly; everything after `url=` is taken raw (decoded only if it starts with an encoded `https%3A`), so unencoded URLs containing `&` still work.

  The Feedback link in the footer opens the [feedback widget](https://feedback.chrissabato.com/docs.php) (app slug `official-review`). It submits `location.href`, so the query string must stay stripped in production or stream tokens would leak.

- **`privacy.html`** — Privacy policy for the site and the Chrome extension, linked from the Chrome Web Store listing. Update it (and its effective date) whenever either one changes what it collects, stores or sends.

### Shared video player (three files)

`video-player.js`, `video-player.html`, and the `#playerContainer` DOM id form a single logical unit:

1. **`video-player.html`** — A bare HTML fragment (no `<html>`/`<body>`) containing the full-screen overlay player with all control buttons. It is **not** embedded in the pages — it's fetched at runtime.
2. **`video-player.js`** — `loadVideoPlayerHTML()` fetches `video-player.html` via `fetch()` and appends it to `<body>`. `initVideoPlayer()` calls this, then instantiates `VideoPlayerManager`. Both `index.php` and `index.html` call `initVideoPlayer()` and await the returned player instance before attaching their own event listeners.
3. **`VideoPlayerManager`** — Takes DOM element references in its constructor options and wires up all playback logic: HLS.js streaming, native HLS fallback (Safari), play/pause, seek (1f/1s/5s/10s/30s/60s), speed (0.1x–1.0x), go-to-live, fullscreen, keyboard shortcuts, and pinch-to-zoom. Zoom only affects `#videoZoomArea`, so the button bar isn't affected. Chrome/Edge crop the video with `object-view-box`; other browsers draw the visible region onto `#zoomCanvas`. Never CSS-scale the `<video>` itself, and don't use the canvas on Chrome — both render black on some Windows GPUs; `touch-action: none` on `#playerContainer` stops the browser's page zoom. Native video controls are hidden while zoomed (they'd scale off-screen).

### Chrome extension (`extension/`)

"Official Review", a Manifest V3 extension with no build step. Published as unlisted on the [Chrome Web Store](https://chromewebstore.google.com/detail/official-review/kabpdmooecmaikeofgigmgpoolcojmce), linked from a card on `index.html`. For development, load it via `chrome://extensions` → Developer mode → Load unpacked → `extension/`.

- **`content.js`** — Adds an "Official Review" button beside each "Copy URL" badge on the FloSports SSP page. Runs in the page's `MAIN` world so it can intercept the URL the page copies to the clipboard.
- **`background.js`** — Records `.m3u8` requests per tab in `chrome.storage.session`.
- **`popup.html` / `popup.js`** — Lists the active tab's captured streams with Copy and Official Review buttons.

Both button types open `https://officialreview.chrissabato.com/?url=<encoded stream URL>`, so changes to `?url=` parsing in `index.html` must stay compatible with the extension.

### FloSports HLS tokens

FloSports stream URLs contain time-limited HMAC tokens (`st`, `exp`, `acl`, `hmac2` query params). They expire and must be refreshed from the [FloSports SSP](https://ssp.flosports.net/hls-playback-url). The browser must be authenticated at the SSP for these streams to load.

## Keyboard shortcuts (when player overlay is visible)

| Key | Action |
|-----|--------|
| `Space` / `K` | Play / Pause |
| `,` / `.` | Back / forward 1 frame |
| `Shift+←` / `Shift+→` | Back / forward 1s |
| `←` / `→` | Back / forward 5s |
| `J` / `L` | Back / forward 10s |
| `Shift+J` / `Shift+L` | Back / forward 30s |
| `↓` / `↑` | Back / forward 60s |
| `1` `2` `3` `4` | Speed 0.1x / 0.25x / 0.5x / 1.0x |
| `G` | Go to live |
| `F` | Fullscreen |
| `+` / `-` / `0` | Zoom in / out / reset |
| `?` | Show / hide the shortcut list |

Shortcuts live in `handleKeyDown()` in `video-player.js`. When changing them, also update the `#shortcutsHelp` dialog in `video-player.html` and this table.
