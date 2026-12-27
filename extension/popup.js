'use strict';

const REVIEW_BASE = 'https://officialreview.chrissabato.com/';
let tabId = null;

// --- Helpers ---
function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
}

function showStatus(message, kind) {
    const status = document.getElementById('status');
    status.textContent = message;
    status.className = kind || '';
}

// FloSports tokens embed "exp=<unix seconds>"; other sources may not.
function describeExpiry(url) {
    const match = decodeURIComponent(url).match(/[~?&]exp=(\d+)/);
    if (!match) return { text: '', expired: false };
    const minutes = Math.round((Number(match[1]) * 1000 - Date.now()) / 60000);
    if (minutes <= 0) return { text: 'token expired', expired: true };
    if (minutes < 60) return { text: `expires in ${minutes}m`, expired: false };
    return { text: `expires in ${Math.floor(minutes / 60)}h ${minutes % 60}m`, expired: false };
}

// Last two path segments, e.g. "5000/chunklist.m3u8"
function shortName(url) {
    return url.split('?')[0].split('/').slice(-2).join('/');
}

function copyButton(url) {
    const button = element('button', 'secondary', 'Copy');
    button.title = 'Copy HLS URL to clipboard';
    button.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(url);
            button.textContent = '✓';
            showStatus('HLS URL copied to clipboard.');
            setTimeout(() => { button.textContent = 'Copy'; }, 1200);
        } catch (error) {
            showStatus(`Copy failed: ${error.message}`, 'error');
        }
    });
    return button;
}

function reviewButton(url) {
    const button = element('button', '', 'Official Review');
    button.title = 'Open in Official Review';
    button.addEventListener('click', () => {
        chrome.tabs.create({ url: REVIEW_BASE + '?url=' + encodeURIComponent(url) });
    });
    return button;
}

function streamCard(stream) {
    const card = element('div', 'stream');

    const top = element('div', 'top');
    const label = element('span', 'label', shortName(stream.url));
    label.title = stream.url;
    top.append(label);
    if (stream.isMaster !== null) {
        top.append(element('span', stream.isMaster ? 'tag master' : 'tag', stream.isMaster ? 'master' : 'single'));
    }

    const details = element('div', 'details');
    const expiry = describeExpiry(stream.url);
    const metaText = [stream.info, expiry.text].filter(Boolean).join(' · ');
    details.append(
        element('span', expiry.expired ? 'meta expired' : 'meta', metaText),
        copyButton(stream.url),
        reviewButton(stream.url)
    );

    card.append(top, details);
    return card;
}

// --- Captured streams for the active tab ---
async function renderCaptured() {
    const container = document.getElementById('captured');
    const key = `tab:${tabId}`;
    const { [key]: streams = [] } = await chrome.storage.session.get(key);
    container.replaceChildren();

    if (!streams.length) {
        container.append(element('div', 'empty',
            'No HLS streams yet. Open the live stream on this tab and start playback ' +
            '(reload the page if it was already playing).'));
        return;
    }

    // Master playlists are what Official Review wants; show them up front,
    // most recent first, and tuck single renditions underneath.
    const sorted = [...streams].sort((a, b) => b.seen - a.seen);
    const masters = sorted.filter(s => s.isMaster);
    const others = sorted.filter(s => !s.isMaster);
    const primary = masters.length ? masters : others.splice(0, 1);

    primary.forEach(s => container.append(streamCard(s)));

    if (others.length) {
        const more = element('details', 'others');
        more.append(element('summary', '', `Other playlists (${others.length})`), ...others.map(streamCard));
        container.append(more);
    }
}

document.getElementById('clearBtn').addEventListener('click', async () => {
    await chrome.storage.session.remove(`tab:${tabId}`);
    await chrome.action.setBadgeText({ tabId, text: '' });
    showStatus('');
    await renderCaptured();
});

// Live-update the list while the popup is open
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && changes[`tab:${tabId}`]) {
        renderCaptured();
    }
});

// --- Startup ---
(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab.id;
    await renderCaptured();
})();
