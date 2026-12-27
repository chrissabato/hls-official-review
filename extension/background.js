// HLS scraper: captures .m3u8 playlist requests in every tab so a live stream
// page can be loaded and its HLS link sent to Official Review.
// Captured streams are kept per tab in chrome.storage.session under "tab:<id>",
// so they survive the service worker being suspended but clear when the browser closes.
'use strict';

const MAX_PER_TAB = 30;

// --- Serialize read-modify-write of a tab's stream list ---
// hls.js re-requests live playlists every few seconds, so many updates arrive at once.
let queue = Promise.resolve();
function updateTab(tabId, fn) {
    const key = `tab:${tabId}`;
    const run = queue.then(async () => {
        const { [key]: streams = [] } = await chrome.storage.session.get(key);
        const changed = fn(streams);
        if (!changed) return;
        if (streams.length > MAX_PER_TAB) streams.splice(0, streams.length - MAX_PER_TAB);
        await chrome.storage.session.set({ [key]: streams });
        await setBadge(tabId, streams);
    });
    queue = run.catch(error => console.error('[Official Review] Failed to update streams:', error));
    return queue;
}

function setBadge(tabId, streams) {
    const masters = streams.filter(s => s.isMaster).length;
    const n = masters || streams.length;
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#ff140f' }).catch(() => {});
    return chrome.action.setBadgeText({ tabId, text: n ? String(n) : '' }).catch(() => {});
}

// --- Inspect a playlist: master (lists renditions) vs single rendition ---
async function inspect(tabId, path, url) {
    let isMaster = false;
    let info = '';
    try {
        const response = await fetch(url, { cache: 'no-store' });
        const text = await response.text();
        if (text.includes('#EXT-X-STREAM-INF')) {
            isMaster = true;
            const heights = [...text.matchAll(/RESOLUTION=\d+x(\d+)/g)].map(m => Number(m[1]));
            const renditions = (text.match(/#EXT-X-STREAM-INF/g) || []).length;
            info = `${renditions} renditions` + (heights.length ? `, up to ${Math.max(...heights)}p` : '');
        } else if (text.startsWith('#EXTM3U')) {
            info = text.includes('#EXT-X-ENDLIST') ? 'VOD' : 'live';
        }
    } catch (error) {
        console.warn('[Official Review] Could not inspect playlist:', url, error);
    }
    updateTab(tabId, streams => {
        const stream = streams.find(s => s.path === path);
        if (!stream) return false;
        stream.isMaster = isMaster;
        stream.info = info;
        return true;
    });
}

// --- Capture every .m3u8 request made by a tab ---
// Requests the extension makes itself have tabId -1 and are ignored.
chrome.webRequest.onBeforeRequest.addListener(details => {
    if (details.tabId < 0) return;

    const url = details.url;
    const path = url.split('?')[0];
    let isNew = false;

    updateTab(details.tabId, streams => {
        const existing = streams.find(s => s.path === path);
        if (existing) {
            if (existing.url === url) return false;
            // Same playlist with a refreshed token: keep the newest URL
            existing.url = url;
            existing.seen = Date.now();
            return true;
        }
        streams.push({ path, url, seen: Date.now(), isMaster: null, info: '' });
        isNew = true;
        return true;
    }).then(() => {
        if (isNew) inspect(details.tabId, path, url);
    });
}, { urls: ['*://*/*.m3u8*'] });

// A full page load in the tab starts a fresh list.
chrome.webRequest.onBeforeRequest.addListener(details => {
    if (details.tabId < 0) return;
    updateTab(details.tabId, streams => {
        if (!streams.length) return false;
        streams.length = 0;
        return true;
    });
}, { urls: ['<all_urls>'], types: ['main_frame'] });

chrome.tabs.onRemoved.addListener(tabId => {
    chrome.storage.session.remove(`tab:${tabId}`);
});
