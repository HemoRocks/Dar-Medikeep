#!/usr/bin/env node
/**
 * FAMILY: make every font size follow the root size (the "Text size" setting,
 * frontend/src/family/textSize.js).
 *
 * px font sizes ignore the root size, so this rewrites them to rem (px / 16):
 *   - CSS: `font-size: 14px`, the size in `font: 600 14px/1.2 ...`, and
 *     custom properties named *-fz* / *font-size* (Mantine's --badge-fz-md)
 *   - JS/TS: `fontSize: '14px'` (string values only; numeric `fontSize: 12`
 *     are chart props and stay)
 * Any size under 14px (0.875rem) is wrapped so phones never get smaller text:
 *   max(var(--dar-fs-floor, 0rem), 0.75rem)
 * and dar.css sets --dar-fs-floor to 0.875rem on phone widths. Sizes already
 * in rem and below 0.875rem get the same wrapper.
 *
 * Skipped: tests, print.css, printTemplateGenerator.jsx (print windows),
 * everything that is not under frontend/src.
 *
 * Idempotent: re-run it after each upstream merge; already converted values
 * no longer match. Usage (from the repo root):
 *   node scripts/family/rem-fonts.mjs           # rewrite files
 *   node scripts/family/rem-fonts.mjs --check   # list files that would change, exit 1 if any
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(root, 'frontend', 'src');
const FLOOR_REM = 0.875;
const check = process.argv.includes('--check');

const SKIP_FILES = new Set(['print.css', 'printTemplateGenerator.jsx']);
const isTest = p => /(^|[\\/])(__tests__|testing|test-utils)([\\/])|\.(test|spec)\.[jt]sx?$/.test(p);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

const fmt = n => String(Number(n.toFixed(4)));
const withFloor = rem =>
  rem < FLOOR_REM ? `max(var(--dar-fs-floor, 0rem), ${fmt(rem)}rem)` : `${fmt(rem)}rem`;
const fromPx = px => withFloor(parseFloat(px) / 16);

function convertCss(text) {
  return (
    text
      // font-size: 14px  ->  0.875rem
      .replace(/(font-size:\s*)(\d*\.?\d+)px\b/g, (_, head, px) =>
        parseFloat(px) === 0 ? `${head}0` : `${head}${fromPx(px)}`
      )
      // --badge-fz-md: 15px  ->  0.9375rem (custom properties that hold a font size)
      .replace(/(--[\w-]*(?:-fz|font-size)[\w-]*:\s*)(\d*\.?\d+)px\b/g, (_, head, px) =>
        `${head}${fromPx(px)}`
      )
      // font-size: 0.75rem  ->  max(var(--dar-fs-floor, 0rem), 0.75rem)
      .replace(/(font-size:\s*)(\d*\.?\d+)rem\b(?!\s*\))/g, (m, head, rem) => {
        const n = parseFloat(rem);
        return n > 0 && n < FLOOR_REM ? `${head}${withFloor(n)}` : m;
      })
      // font: 600 13px/1.2 family  ->  font: 600 0.8125rem/1.2 family
      .replace(
        /(^|[;{\s])(font:\s*(?:(?:italic|oblique|normal|bold|bolder|lighter|small-caps|\d{3})\s+)*)(\d*\.?\d+)px(?=[\s/])/gm,
        (_, lead, head, px) => `${lead}${head}${fromPx(px)}`
      )
  );
}

function convertScript(text) {
  return text.replace(
    /(\bfontSize:\s*)(['"])(\d*\.?\d+)px\2/g,
    (_, head, quote, px) => `${head}${quote}${fromPx(px)}${quote}`
  );
}

const changed = [];
for (const file of walk(SRC)) {
  const base = file.split(/[\\/]/).pop();
  if (SKIP_FILES.has(base) || isTest(relative(SRC, file))) continue;
  let convert;
  if (/\.css$/.test(file)) convert = convertCss;
  else if (/\.(jsx?|tsx?)$/.test(file)) convert = convertScript;
  else continue;
  const before = readFileSync(file, 'utf8');
  const after = convert(before);
  if (after !== before) {
    changed.push(relative(root, file).replace(/\\/g, '/'));
    if (!check) writeFileSync(file, after);
  }
}

console.log(
  changed.length
    ? `${check ? 'Would change' : 'Changed'} ${changed.length} files:\n  ${changed.join('\n  ')}`
    : 'Nothing to change: all font sizes already follow the root size.'
);
if (check && changed.length) process.exit(1);
