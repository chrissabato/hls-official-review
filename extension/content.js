// Official Review Button
// Adds an "Official Review" badge next to each "Copy URL" badge on the
// HLS Playback URL page. The HLS link isn't in the DOM, so on click we
// trigger the portal's own "Copy URL" action, capture the text it copies,
// and open officialreview.chrissabato.com?url={hls link} in a new tab.
(() => {
  'use strict';

  const REVIEW_BASE = 'https://officialreview.chrissabato.com/';
  const BUTTON_CLASS = 'official-review-btn';

  // ---- Capture whatever the page copies to the clipboard -------------------
  let pendingCapture = null; // resolver set while we're waiting for a copy

  function deliver(text) {
    if (!pendingCapture || !text) return;
    const resolve = pendingCapture;
    pendingCapture = null;
    resolve(String(text).trim());
  }

  // Async Clipboard API: navigator.clipboard.writeText(text)
  if (navigator.clipboard && navigator.clipboard.writeText) {
    const origWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = function (text) {
      deliver(text);
      return origWriteText(text);
    };
  }

  // Legacy path (Angular CDK / ngx-clipboard): hidden textarea + execCommand('copy')
  document.addEventListener(
    'copy',
    (e) => {
      if (!pendingCapture) return;
      const el = e.target;
      let text = '';
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
        text = el.value.substring(el.selectionStart || 0, el.selectionEnd || el.value.length) || el.value;
      }
      if (!text) text = String(window.getSelection() || '');
      deliver(text);
    },
    true
  );

  function captureCopy(copyBadge, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingCapture = null;
        reject(new Error('Timed out waiting for the HLS URL to be copied.'));
      }, timeoutMs);
      pendingCapture = (text) => {
        clearTimeout(timer);
        resolve(text);
      };
      copyBadge.click();
    });
  }

  // ---- Button injection ----------------------------------------------------
  function openReview(hlsUrl) {
    const target = REVIEW_BASE + '?url=' + encodeURIComponent(hlsUrl);
    window.open(target, '_blank', 'noopener');
  }

  function findCopyBadges(root) {
    return Array.from(root.querySelectorAll('.hls-playback-url .list-group-item .badge')).filter(
      (b) => !b.classList.contains(BUTTON_CLASS) && /copy\s*url/i.test(b.textContent)
    );
  }

  function addButton(copyBadge) {
    if (copyBadge.dataset.officialReviewAdded) return;
    copyBadge.dataset.officialReviewAdded = '1';

    const btn = document.createElement('span');
    btn.className = 'badge badge-primary ml-1 ' + BUTTON_CLASS;
    btn.textContent = ' Official Review ';
    btn.title = 'Open this stream in Official Review';
    btn.style.cursor = 'pointer';
    btn.style.backgroundColor = '#e57a00';
    btn.style.color = '#111827';

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      // Always ask the portal again: HLS tokens expire, so don't cache the URL.
      const label = btn.textContent;
      btn.textContent = ' Loading… ';
      try {
        const url = await captureCopy(copyBadge);
        if (!/^https?:\/\//i.test(url)) throw new Error('Copied text is not a URL: ' + url);
        openReview(url);
      } catch (err) {
        console.error('[Official Review]', err);
        alert('Official Review: could not get the HLS URL.\n' + err.message);
      } finally {
        btn.textContent = label;
      }
    });

    copyBadge.insertAdjacentElement('afterend', btn);
  }

  function scan() {
    findCopyBadges(document).forEach(addButton);
  }

  // The portal is an Angular SPA, so watch for the stream list to (re)render.
  function start() {
    scan();
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
