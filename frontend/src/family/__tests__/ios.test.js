import { describe, expect, it } from 'vitest';
import { iosBrowser, isIOS, isIPad } from '../ios';

const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101';
const FACEBOOK =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.40.92]';
const WEBVIEW =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

describe('iOS detection', () => {
  it('tells Safari, other browsers and in-app browsers apart', () => {
    expect(iosBrowser(SAFARI)).toBe('safari');
    expect(iosBrowser(CHROME)).toBe('browser');
    expect(iosBrowser(INSTAGRAM)).toBe('in-app');
    expect(iosBrowser(FACEBOOK)).toBe('in-app');
    expect(iosBrowser(WEBVIEW)).toBe('in-app');
  });

  it('counts an iPad asking for the desktop site as iOS', () => {
    expect(isIOS(SAFARI, 5)).toBe(true);
    expect(isIOS(IPAD_DESKTOP, 5)).toBe(true);
    expect(isIPad(IPAD_DESKTOP, 5)).toBe(true);
    expect(isIOS(IPAD_DESKTOP, 0)).toBe(false);
    expect(isIPad(SAFARI, 5)).toBe(false);
  });
});
