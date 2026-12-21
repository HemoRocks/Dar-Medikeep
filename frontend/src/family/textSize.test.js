import { describe, expect, it } from 'vitest';
import {
  TEXT_SIZE_KEY,
  clampPercent,
  defaultChoice,
  isIOSDevice,
  percentFor,
  percentFromBodyPx,
  readChoice,
  saveChoice,
} from './textSize';

const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return {
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
};

describe('text size', () => {
  it('clamps to 100-160%', () => {
    expect(clampPercent(80)).toBe(100);
    expect(clampPercent(200)).toBe(160);
    expect(clampPercent(114.6)).toBe(115);
    expect(clampPercent(NaN)).toBe(100);
  });

  it('turns the iOS body size into a percentage of 17px', () => {
    expect(percentFromBodyPx(17)).toBe(100);
    expect(percentFromBodyPx(14)).toBe(100); // never smaller than standard
    expect(percentFromBodyPx(19)).toBe(112);
    expect(percentFromBodyPx(23)).toBe(135);
    expect(percentFromBodyPx(53)).toBe(160); // accessibility sizes are capped
    expect(percentFromBodyPx(0)).toBe(100);
  });

  it('maps each choice to a percentage', () => {
    expect(percentFor('standard')).toBe(100);
    expect(percentFor('large')).toBe(115);
    expect(percentFor('larger')).toBe(130);
    expect(percentFor('largest')).toBe(150);
    expect(percentFor('auto', 123)).toBe(123);
    expect(percentFor('auto', 400)).toBe(160);
    expect(percentFor('auto')).toBe(100);
    expect(percentFor('nonsense')).toBe(100);
  });

  it('defaults to "Match my phone" on iOS only', () => {
    expect(defaultChoice(true)).toBe('auto');
    expect(defaultChoice(false)).toBe('standard');
  });

  it('reads and saves the choice, ignoring bad values', () => {
    const storage = memoryStorage();
    expect(readChoice(storage, false)).toBe('standard');
    expect(readChoice(storage, true)).toBe('auto');
    saveChoice(storage, 'larger');
    expect(storage.getItem(TEXT_SIZE_KEY)).toBe('larger');
    expect(readChoice(storage, true)).toBe('larger');
    expect(readChoice(memoryStorage({ [TEXT_SIZE_KEY]: 'huge' }), false)).toBe(
      'standard'
    );
    expect(readChoice(null, true)).toBe('auto');
  });

  it('recognises iPhone, iPad and iPadOS posing as a Mac', () => {
    expect(
      isIOSDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' })
    ).toBe(true);
    expect(isIOSDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_0)' })).toBe(
      true
    );
    expect(
      isIOSDevice({
        userAgent: 'Mozilla/5.0 (Macintosh)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      })
    ).toBe(true);
    expect(
      isIOSDevice({
        userAgent: 'Mozilla/5.0 (Macintosh)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      })
    ).toBe(false);
    expect(isIOSDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' })).toBe(
      false
    );
  });
});
