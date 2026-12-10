import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');

function declarations(selector, source = css, required = true) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = source.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) {
    assert.ok(!required, `Missing CSS rule for ${selector}`);
    return {};
  }

  return Object.fromEntries(
    [...match[1].matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map((entry) => [
      entry[1],
      entry[2].trim(),
    ]),
  );
}

function hexToRgb(hex) {
  const value = hex.slice(1);
  return [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
}

function resolveColor(value, variables) {
  const variable = value.match(/^var\((--[\w-]+)\)$/);
  if (variable) return resolveColor(variables[variable[1]], variables);

  const mix = value.match(
    /^color-mix\(in srgb, (.+) (\d+)%, (.+)\)$/,
  );
  if (mix) {
    const first = resolveColor(mix[1].trim(), variables);
    const second = resolveColor(mix[3].trim(), variables);
    const weight = Number(mix[2]) / 100;
    return first.map((channel, index) =>
      Math.round(channel * weight + second[index] * (1 - weight)),
    );
  }

  assert.match(value, /^#[0-9a-f]{6}$/i, `Unsupported color: ${value}`);
  return hexToRgb(value);
}

function luminance(rgb) {
  const channels = rgb.map((value) => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const variables = declarations(':root');
const notice = declarations('.notice');
const darkCss = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
const darkBody = declarations('body', darkCss);
const darkLink = declarations('a', darkCss);
const noticeLink = declarations('.notice a', css, false);
const noticeBackground = resolveColor(notice.background, variables);

test('dark-mode notice text keeps WCAG AA contrast', () => {
  const foreground = resolveColor(notice.color ?? darkBody.color, variables);
  assert.ok(
    contrast(foreground, noticeBackground) >= 4.5,
    'Notice text contrast must be at least 4.5:1 in dark mode',
  );
});

test('dark-mode notice links keep WCAG AA contrast', () => {
  const foreground = resolveColor(noticeLink.color ?? darkLink.color, variables);
  assert.ok(
    contrast(foreground, noticeBackground) >= 4.5,
    'Notice link contrast must be at least 4.5:1 in dark mode',
  );
});
