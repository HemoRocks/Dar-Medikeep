/**
 * FAMILY: text size. One setting that scales the whole app.
 *
 * Every font size in the app is in rem (see scripts/family/rem-fonts.mjs),
 * so changing the root size scales text, and everything sized in rem or em
 * (fields, buttons, the tab bar), together.
 *
 * Choices: 'standard' 100%, 'large' 115%, 'larger' 130%, 'largest' 150%, and
 * 'auto' ("Match my phone"): on iPhone and iPad the size follows the system
 * text size (Settings > Display & Brightness > Text Size, or Accessibility >
 * Larger Text), read through Dynamic Type, never below 100% or above 160%.
 * Everywhere else 'auto' stays at 100%.
 *
 * The choice is kept in localStorage and applied as
 *   html { font-size: N% }   (inline style)
 *   html[data-dar-text="<choice>"]
 *   --dar-text-scale: N / 100
 * installTextSize() runs from family/dar.js before React mounts, so there is
 * no flash of the small size.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';

export const TEXT_SIZE_KEY = 'dar-text-size';

/** Percentage of the browser's 16px for each fixed choice. */
export const TEXT_SIZE_PERCENT = {
  standard: 100,
  large: 115,
  larger: 130,
  largest: 150,
};

/** Order shown in the pickers. */
export const TEXT_SIZE_CHOICES = [
  'standard',
  'large',
  'larger',
  'largest',
  'auto',
];

export const MIN_PERCENT = 100;
export const MAX_PERCENT = 160;

/** iOS body text at the default "Large" Dynamic Type setting. */
export const IOS_BODY_PX = 17;

export function isTextSizeChoice(value) {
  return TEXT_SIZE_CHOICES.includes(value);
}

export function clampPercent(percent) {
  if (!Number.isFinite(percent)) return MIN_PERCENT;
  return Math.min(MAX_PERCENT, Math.max(MIN_PERCENT, Math.round(percent)));
}

/** System body text in px (measured) to a root-size percentage. */
export function percentFromBodyPx(bodyPx, basePx = IOS_BODY_PX) {
  if (!Number.isFinite(bodyPx) || bodyPx <= 0) return MIN_PERCENT;
  return clampPercent((bodyPx / basePx) * 100);
}

export function isIOSDevice(
  nav = typeof navigator === 'undefined' ? null : navigator
) {
  if (!nav) return false;
  const ua = nav.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ reports itself as a Mac, but has a touch screen
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1;
}

export function defaultChoice(ios = isIOSDevice()) {
  return ios ? 'auto' : 'standard';
}

/** The saved choice, or the default for this device. */
export function readChoice(storage, ios = isIOSDevice()) {
  let saved = null;
  try {
    saved = storage ? storage.getItem(TEXT_SIZE_KEY) : null;
  } catch {
    saved = null;
  }
  return isTextSizeChoice(saved) ? saved : defaultChoice(ios);
}

export function saveChoice(storage, choice) {
  try {
    if (storage) storage.setItem(TEXT_SIZE_KEY, choice);
  } catch {
    // private mode or a full disk: the choice still applies until reload
  }
}

/** Root size percentage for a choice. `systemPercent` is what the phone asks for. */
export function percentFor(choice, systemPercent = MIN_PERCENT) {
  if (choice === 'auto') return clampPercent(systemPercent);
  return TEXT_SIZE_PERCENT[choice] ?? MIN_PERCENT;
}

/**
 * Read the system Dynamic Type size on iOS: a hidden probe styled
 * `font: -apple-system-body` reports the body size the phone is set to.
 * Only call it on iOS; elsewhere the keyword is unknown and it reports 100.
 */
export function measureSystemPercent(doc = document) {
  if (!doc?.body) return MIN_PERCENT;
  const probe = doc.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    // font-size first: where the system keyword is unknown the probe stays 17px
    'position:absolute;visibility:hidden;pointer-events:none;white-space:nowrap;font-size:17px;font:-apple-system-body;';
  probe.textContent = 'A';
  doc.body.appendChild(probe);
  try {
    const view = doc.defaultView || window;
    const px = parseFloat(view.getComputedStyle(probe).fontSize);
    return percentFromBodyPx(px);
  } finally {
    probe.remove();
  }
}

// ---- state shared by the whole page --------------------------------------

let state = { choice: 'standard', percent: 100, systemPercent: 100 };
let installed = false;
const listeners = new Set();

function emit() {
  listeners.forEach(fn => fn());
}

function applyToDocument(next, doc = document) {
  const root = doc.documentElement;
  root.style.fontSize = `${next.percent}%`;
  root.style.setProperty('--dar-text-scale', String(next.percent / 100));
  root.setAttribute('data-dar-text', next.choice);
}

function update(choice, systemPercent = state.systemPercent) {
  const percent = percentFor(choice, systemPercent);
  const next = { choice, percent, systemPercent };
  const changed =
    next.choice !== state.choice ||
    next.percent !== state.percent ||
    next.systemPercent !== state.systemPercent;
  state = next;
  if (typeof document !== 'undefined') applyToDocument(next);
  if (changed) emit();
}

export function getTextSizeState() {
  return state;
}

export function setTextSize(choice) {
  if (!isTextSizeChoice(choice)) return;
  saveChoice(typeof localStorage === 'undefined' ? null : localStorage, choice);
  // Re-measure when switching to "Match my phone" so it is right straight away
  const system =
    choice === 'auto' && typeof document !== 'undefined' && isIOSDevice()
      ? measureSystemPercent()
      : state.systemPercent;
  update(choice, system);
}

/** Apply the saved size now and keep "Match my phone" current. */
export function installTextSize() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const ios = isIOSDevice();
  const choice = readChoice(localStorage, ios);
  update(choice, choice === 'auto' && ios ? measureSystemPercent() : 100);

  const remeasure = () => {
    if (state.choice !== 'auto' || !ios || document.hidden) return;
    update('auto', measureSystemPercent());
  };
  document.addEventListener('visibilitychange', remeasure);
  window.addEventListener('focus', remeasure);
  window.addEventListener('pageshow', remeasure);
  // Another tab changed it
  window.addEventListener('storage', e => {
    if (e.key === TEXT_SIZE_KEY) {
      const next = readChoice(localStorage, ios);
      update(next, next === 'auto' && ios ? measureSystemPercent() : 100);
    }
  });
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** { choice, percent, systemPercent, setChoice } for pickers. */
export function useTextSize() {
  const snapshot = useSyncExternalStore(
    subscribe,
    getTextSizeState,
    getTextSizeState
  );
  useEffect(() => {
    installTextSize();
  }, []);
  const setChoice = useCallback(choice => setTextSize(choice), []);
  return { ...snapshot, setChoice };
}
