/**
 * FAMILY: iPhone and iPad, in Safari and as a home-screen web app.
 *
 * installIOS() runs once from index.jsx, before React mounts:
 * - marks <html> with .dar-ios / .dar-standalone for dar-ios.css;
 * - keeps the browser bar / status bar colour (theme-color) on the theme
 *   chosen in Dar, not only the phone's light or dark setting;
 * - home-screen web app only: files the app hands over (downloads, reports,
 *   "view file") would open full screen with no way back to Dar. They open
 *   in a sheet instead, with "Save or share" (the iPhone share sheet: Save
 *   to Files, Print, Messages...) and "Open here", and a Back button;
 * - when the keyboard opens, the focused field is scrolled into view
 *   (fields low in a bottom sheet were left under the keyboard).
 */
import i18n from 'i18next';


export function isIOS(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    // iPadOS asks for the desktop site and says "Macintosh"
    (/Macintosh/.test(ua) && touchPoints > 1)
  );
}

export function isStandalone() {
  return (
    window.navigator.standalone === true ||
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
  );
}

/**
 * Which browser on iOS:
 * - 'safari': Safari itself (also SFSafariViewController, which looks the same)
 * - 'browser': Chrome, Firefox, Edge, Opera... (Share > Add to Home Screen
 *   works there from iOS 16.4, but not on older phones)
 * - 'in-app': the built-in browser of WhatsApp, Instagram, Facebook, Gmail...
 *   (no Add to Home Screen, and sign-ins there are not kept)
 */
export function iosBrowser(ua = navigator.userAgent) {
  if (
    /FBAN|FBAV|FB_IAB|FBIOS|Instagram|WhatsApp|LinkedInApp|\bLine\/|Snapchat|Twitter|TikTok|musical_ly|BytedanceWebview|Telegram|GSA\/|Pinterest|MicroMessenger|GoogleApp/i.test(
      ua
    )
  ) {
    return 'in-app';
  }
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave/i.test(ua)) {
    return 'browser';
  }
  // An app's web view (WKWebView) leaves out the "Safari/" part.
  if (!/Safari\//.test(ua)) return 'in-app';
  return 'safari';
}

export function isIPad(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
}

/* ---------- theme-color follows Dar's own light / dark choice ---------- */

const PAPER = '#F4F1EC';
const NIGHT = '#121518';

function syncThemeColor() {
  const root = document.documentElement;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (!metas.length) return;
  const apply = () => {
    const dark =
      root.getAttribute('data-theme') === 'dark' ||
      root.getAttribute('data-mantine-color-scheme') === 'dark';
    metas.forEach(meta => meta.setAttribute('content', dark ? NIGHT : PAPER));
  };
  apply();
  new MutationObserver(apply).observe(root, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-mantine-color-scheme'],
  });
}

/* ---------- Keep the focused field above the keyboard ---------- */

function revealFocusedField() {
  const vv = window.visualViewport;
  if (!vv) return;
  let lastHeight = vv.height;
  vv.addEventListener('resize', () => {
    const shrank = vv.height < lastHeight - 120;
    lastHeight = vv.height;
    if (!shrank || vv.scale > 1.01) return; // keyboard opened, not a pinch
    const el = document.activeElement;
    if (!el || !el.matches?.('input, textarea, select, [contenteditable="true"]')) return;
    const box = el.getBoundingClientRect();
    const visibleBottom = vv.offsetTop + vv.height;
    if (box.bottom > visibleBottom - 8 || box.top < vv.offsetTop) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });
}

/* ---------- Files in the home-screen web app ---------- */

const blobsByUrl = new Map();
let sheet = null;

function fileNameFrom(response, fallback) {
  const header = response.headers.get('content-disposition') || '';
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      // fall through
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : fallback;
}

function asFile(blob, name) {
  if (typeof File === 'function' && blob instanceof File && blob.name === name) {
    return blob;
  }
  return new File([blob], name, { type: blob.type || 'application/octet-stream' });
}

function canShareFile(file) {
  try {
    return Boolean(navigator.canShare?.({ files: [file] }));
  } catch {
    return false;
  }
}

const viewable = type =>
  /^(application\/pdf|image\/|text\/plain)/.test(type || '');

function closeSheet() {
  if (!sheet) return;
  sheet.cleanup();
  sheet.root.remove();
  sheet = null;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/**
 * The sheet. `load` resolves with { blob, name }; `view` opens the file
 * right away (for "view file") instead of showing the two choices.
 */
function showFileSheet({ name, load, view = false }) {
  closeSheet();
  const previouslyFocused = document.activeElement;
  const root = el('div', 'dar-file-sheet');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'dar-file-sheet-title');
  root.dir = document.documentElement.dir || 'ltr';

  const bar = el('div', 'dar-file-sheet-bar');
  const back = el('button', 'dar-file-back', i18n.t('family:files.back'));
  back.type = 'button';
  back.addEventListener('click', closeSheet);
  const title = el('p', 'dar-file-sheet-name', name || i18n.t('family:files.file'));
  title.id = 'dar-file-sheet-title';
  bar.append(back, title);

  const body = el('div', 'dar-file-sheet-body');
  const status = el('p', 'dar-file-sheet-status', i18n.t('family:files.loading'));
  status.setAttribute('role', 'status');
  body.append(status);
  root.append(bar, body);
  document.body.append(root);
  back.focus();

  let objectUrl = null;
  const onKey = e => e.key === 'Escape' && closeSheet();
  document.addEventListener('keydown', onKey);
  sheet = {
    root,
    cleanup() {
      document.removeEventListener('keydown', onKey);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      previouslyFocused?.focus?.({ preventScroll: true });
    },
  };
  const mine = sheet;

  const openHere = (file) => {
    body.replaceChildren();
    root.classList.add('dar-file-sheet-viewing');
    objectUrl = objectUrl || URL.createObjectURL(file);
    let viewer;
    if (file.type.startsWith('image/')) {
      viewer = el('img', 'dar-file-viewer');
      viewer.alt = file.name;
    } else {
      viewer = el('iframe', 'dar-file-viewer');
      viewer.title = file.name;
    }
    viewer.src = objectUrl;
    body.append(viewer);
    if (canShareFile(file)) {
      const share = el('button', 'dar-file-share-small', i18n.t('family:files.share'));
      share.type = 'button';
      share.addEventListener('click', () => shareFile(file, status));
      bar.append(share);
    }
  };

  const shareFile = (file, where) =>
    navigator.share({ files: [file], title: file.name }).catch(err => {
      if (err?.name !== 'AbortError' && where) where.textContent = i18n.t('family:files.shareFailed');
    });

  Promise.resolve()
    .then(load)
    .then(({ blob, name: realName }) => {
      if (sheet !== mine) return;
      const file = asFile(blob, realName || name || 'file');
      title.textContent = file.name;
      if (view && viewable(file.type)) {
        openHere(file);
        return;
      }
      body.replaceChildren();
      body.append(el('h2', 'dar-file-sheet-title', i18n.t('family:files.ready')));
      const actions = el('div', 'dar-file-sheet-actions');
      if (canShareFile(file)) {
        const share = el('button', 'dar-file-primary', i18n.t('family:files.saveOrShare'));
        share.type = 'button';
        share.addEventListener('click', () => shareFile(file, hint));
        actions.append(share);
      }
      if (viewable(file.type)) {
        const open = el('button', 'dar-file-secondary', i18n.t('family:files.open'));
        open.type = 'button';
        open.addEventListener('click', () => openHere(file));
        actions.append(open);
      }
      const hint = el('p', 'dar-file-sheet-hint', i18n.t('family:files.hint'));
      body.append(actions);
      if (actions.querySelector('.dar-file-primary')) body.append(hint);
      actions.querySelector('button')?.focus();
    })
    .catch(() => {
      if (sheet === mine) status.textContent = i18n.t('family:files.failed');
    });
}

/** A download the app started: share straight away, else show the sheet. */
function deliver(blob, name) {
  const file = asFile(blob, name);
  if (canShareFile(file)) {
    // Works while the tap that started the download still counts; after a
    // slow request iOS refuses (NotAllowedError) and the sheet asks for a tap.
    navigator.share({ files: [file], title: name }).catch(err => {
      if (err?.name !== 'AbortError') {
        showFileSheet({ name, load: () => ({ blob: file, name }) });
      }
    });
    return;
  }
  showFileSheet({ name, load: () => ({ blob: file, name }) });
}

function handleAnchor(anchor) {
  if (!anchor?.hasAttribute?.('download')) return false;
  const href = anchor.href || '';
  const name = anchor.getAttribute('download') || 'file';
  if (href.startsWith('blob:')) {
    const blob = blobsByUrl.get(href);
    if (!blob) return false;
    deliver(blob, name);
    return true;
  }
  let url;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return false;
  }
  if (url.origin !== window.location.origin) return false;
  showFileSheet({
    name,
    load: () => fetchFile(url, name),
  });
  return true;
}

async function fetchFile(url, name) {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { blob: await response.blob(), name: fileNameFrom(response, name) };
}

function installStandaloneFiles() {
  // Remember the Blob behind each blob: URL, so a download can be shared
  // even when the code revokes the URL right after clicking the link.
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = obj => {
    const url = create(obj);
    if (obj instanceof Blob) blobsByUrl.set(url, obj);
    return url;
  };
  URL.revokeObjectURL = url => {
    blobsByUrl.delete(url);
    revoke(url);
  };

  // Downloads started from code: link.click()
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function darClick() {
    if (handleAnchor(this)) return undefined;
    return click.call(this);
  };

  // Download links tapped on the page
  document.addEventListener(
    'click',
    event => {
      const anchor = event.target?.closest?.('a[download]');
      if (anchor && handleAnchor(anchor)) event.preventDefault();
    },
    true
  );

  // window.open(...) of a file from the server ("view"): a new window here
  // is a separate browser without Dar's sign-in, and has no way back.
  const open = window.open.bind(window);
  window.open = (url, ...rest) => {
    let target = null;
    try {
      target = url ? new URL(String(url), window.location.href) : null;
    } catch {
      target = null;
    }
    if (
      target &&
      target.origin === window.location.origin &&
      target.pathname.startsWith('/api/')
    ) {
      showFileSheet({
        name: '',
        view: true,
        load: () => fetchFile(target, i18n.t('family:files.file')),
      });
      // Callers only check for null (a blocked pop-up).
      return { closed: false, close: closeSheet, focus() {}, blur() {} };
    }
    return open(url, ...rest);
  };
}

/**
 * Show a file the app made (a PDF, say). In the home-screen web app it opens
 * in the sheet above, with Back and Share; in a browser it opens in a new
 * tab, which has its own way back. Returns false if nothing could open it.
 */
export function openFile(file) {
  if (isIOS() && isStandalone()) {
    showFileSheet({ name: file.name, view: true, load: () => ({ blob: file, name: file.name }) });
    return true;
  }
  const url = URL.createObjectURL(file);
  const opened = window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return Boolean(opened);
}

/** Save a file through a download link (the sheet takes over in the web app). */
export function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

let installed = false;

export function installIOS() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  syncThemeColor();
  if (!isIOS()) return;
  const root = document.documentElement;
  root.classList.add('dar-ios');
  if (isStandalone()) {
    root.classList.add('dar-standalone');
    installStandaloneFiles();
  }
  revealFocusedField();
}
