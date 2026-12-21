/**
 * FAMILY: on phones, offer to save Dar to the home screen.
 *
 * - Android / Chrome on HTTPS: the browser's own install dialog, through
 *   the beforeinstallprompt event.
 * - iPhone / iPad Safari: no install API exists, so show the steps, in
 *   large type: Share (bottom bar on iPhone, top right on iPad; under •••
 *   on iOS 26) > "Add to Home Screen" > keep "Open as Web App" on > "Add".
 * - Chrome, Firefox, Edge... on iOS: the same from their Share button
 *   (iOS 16.4 and later), else open the page in Safari.
 * - The built-in browser of WhatsApp, Instagram, Gmail... (iOS): it cannot
 *   add to the home screen and forgets the sign-in, so ask to open the page
 *   in Safari, with a "Copy link" button. Shown on every page, also before
 *   signing in, since that is where the link lands.
 * - Android over plain http (the NAS address on the home network): Chrome
 *   will not offer a real install, but "Add to Home screen" from its menu
 *   still makes an icon, so say where that is.
 *
 * Hidden once the app is opened from the home screen, and for 30 days after
 * "Not now".
 */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  IconCopy,
  IconDots,
  IconShare2,
  IconSquarePlus,
  IconX,
} from '@tabler/icons-react';
import { useAuth } from '../contexts/AuthContext';
import { isNativeApp } from './native/platform';
import { iosBrowser, isIOS, isIPad, isStandalone } from './ios';

const DISMISS_KEY = 'dar-install-dismissed-at';
const DISMISS_DAYS = 30;

function isPhone() {
  return window.matchMedia?.('(max-width: 768px)').matches;
}

function platform() {
  if (isIOS()) return 'ios';
  if (/Android/i.test(window.navigator.userAgent || '')) return 'android';
  return 'other';
}

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

// The event can fire before React mounts, so catch it early.
let deferredPrompt = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    window.dispatchEvent(new Event('dar-install-ready'));
  });
}

/** Copy text without the clipboard API too (older iOS, http addresses). */
async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall back below
  }
  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    field.style.fontSize = '16px'; // no zoom on iPhone
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    field.remove();
    return ok;
  } catch {
    return false;
  }
}

function IosSteps({ t }) {
  const ipad = isIPad();
  return (
    <ol className="dar-install-steps" aria-label={t('install.steps')}>
      <li>
        <span className="dar-install-step-icon" aria-hidden="true">
          <IconShare2 size={26} stroke={1.8} />
        </span>
        <span>
          {ipad ? t('install.iosShareIpad') : t('install.iosShareIphone')}{' '}
          <span className="dar-install-note">{t('install.iosShareMore')}</span>
        </span>
      </li>
      <li>
        <span className="dar-install-step-icon" aria-hidden="true">
          <IconSquarePlus size={26} stroke={1.8} />
        </span>
        <span>
          {t('install.iosAdd')}{' '}
          <span className="dar-install-note">{t('install.iosAddMissing')}</span>
        </span>
      </li>
      <li>
        <span className="dar-install-step-icon dar-install-step-text" aria-hidden="true">
          3
        </span>
        <span>{t('install.iosConfirm')}</span>
      </li>
    </ol>
  );
}

IosSteps.propTypes = { t: PropTypes.func.isRequired };

function CopyLink({ t }) {
  const [state, setState] = useState(null);
  const href = window.location.origin + '/';
  const copy = async () => setState((await copyText(href)) ? 'copied' : 'failed');
  return (
    <>
      <button type="button" className="dar-install-primary" onClick={copy}>
        <IconCopy size={20} stroke={1.8} aria-hidden="true" />
        {t('install.copyLink')}
      </button>
      {state && (
        <p className="dar-install-copied" role="status">
          {state === 'copied' ? t('install.copied') : t('install.copyFailed')}
        </p>
      )}
      {state === 'failed' && <p className="dar-install-url">{href}</p>}
    </>
  );
}

CopyLink.propTypes = { t: PropTypes.func.isRequired };

export default function InstallPrompt() {
  const { t } = useTranslation('family');
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const [canInstall, setCanInstall] = useState(Boolean(deferredPrompt));
  const [hidden, setHidden] = useState(
    () => isNativeApp() || isStandalone() || recentlyDismissed()
  );

  useEffect(() => {
    const ready = () => setCanInstall(true);
    const installed = () => setHidden(true);
    window.addEventListener('dar-install-ready', ready);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('dar-install-ready', ready);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  if (hidden) return null;
  const os = platform();
  const browser = os === 'ios' ? iosBrowser() : null;
  const inApp = browser === 'in-app';
  const onDashboard = location.pathname === '/dashboard';
  if (!inApp) {
    if (!isAuthenticated || !onDashboard) return null;
    if (os !== 'ios' && !isPhone()) return null;
    if (!canInstall && os === 'other') return null;
  }

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // private mode: hidden until the page is opened again
    }
    setHidden(true);
  };

  const install = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    setCanInstall(false);
    if (outcome === 'accepted') setHidden(true);
  };

  let title = t('install.title');
  let how = null;
  if (inApp) {
    title = t('install.inAppTitle');
    how = (
      <>
        <p className="dar-install-how">{t('install.inAppBody')}</p>
        <p className="dar-install-how">{t('install.inAppMenu')}</p>
      </>
    );
  } else if (!canInstall && os === 'ios') {
    how = (
      <>
        <IosSteps t={t} />
        {browser === 'browser' && (
          <p className="dar-install-how">{t('install.browserHint')}</p>
        )}
        <p className="dar-install-how">{t('install.iosDone')}</p>
      </>
    );
  } else if (!canInstall) {
    how = (
      <p className="dar-install-how">
        {t('install.androidBefore')}{' '}
        <IconDots size={20} stroke={1.6} aria-label={t('install.menu')} />{' '}
        {t('install.androidAfter')}
      </p>
    );
  }

  return (
    <aside
      className={`dar-install${os === 'ios' ? ' dar-install-ios' : ''}`}
      aria-labelledby="dar-install-title"
    >
      <img src="/dar/app-icon.svg" alt="" width={48} height={48} />
      <div className="dar-install-body">
        <p id="dar-install-title" className="dar-install-title">
          {title}
        </p>
        {how || <p className="dar-install-how">{t('install.why')}</p>}
        <div className="dar-install-actions">
          {canInstall && !inApp && (
            <button
              type="button"
              className="dar-install-primary"
              onClick={install}
            >
              {t('install.add')}
            </button>
          )}
          {(inApp || browser === 'browser') && <CopyLink t={t} />}
          <button type="button" className="dar-install-later" onClick={dismiss}>
            {t('install.notNow')}
          </button>
        </div>
      </div>
      <button
        type="button"
        className="dar-install-close"
        onClick={dismiss}
        aria-label={t('install.close')}
      >
        <IconX size={22} stroke={1.8} />
      </button>
    </aside>
  );
}
