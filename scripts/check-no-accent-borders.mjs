// Refuses one-side accent borders: a border thicker than 1px on a single edge of an element (AGENTS.md section 10 and
// .agents/references/ui-ux-design-standards.md section 3). A 1px structural divider is fine. A genuine exception (the
// active tab underline, a glyph drawn with borders, a data mark inside a chart) carries the marker
// "allow-one-side-border: <reason>" on the same line or the line above.
// It reads declared border widths only. An edge strip drawn with a pseudo-element, an inset box-shadow or a background is not
// caught here and is checked by eye in the UI audit.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const roots = [resolve(repositoryRoot, 'web/src')];
const allowedExtensions = new Set(['.scss', '.css', '.html', '.ts']);
const oneSide = /border-(?:top|right|bottom|left|inline-start|inline-end|block-start|block-end)(?:-width)?\s*:\s*([^;}]+)/gi;
const marker = /allow-one-side-border:\s*\S/;
const failures = [];

/** True when the declared width is more than a 1px hairline. */
function thick(value) {
  // The width may come in any position of the shorthand ("solid 3px red"), so every part is looked at.
  return value.trim().toLowerCase().split(/\s+/).some(thickPart);
}

function thickPart(width) {
  if (width === 'medium' || width === 'thick') return true;
  const pixels = /^(\d*\.?\d+)px$/.exec(width);
  if (pixels) return Number(pixels[1]) > 1;
  const relativeUnit = /^(\d*\.?\d+)r?em$/.exec(width);
  return relativeUnit ? Number(relativeUnit[1]) * 16 > 1 : false;
}

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(path);
      continue;
    }
    if (!allowedExtensions.has(extname(entry.name)) || entry.name.endsWith('.spec.ts')) continue;

    const lines = (await readFile(path, 'utf8')).split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const match of line.matchAll(oneSide)) {
        if (!thick(match[1])) continue;
        if (marker.test(line) || (index > 0 && marker.test(lines[index - 1]))) continue;
        failures.push(`${relative(repositoryRoot, path).replaceAll('\\', '/')}:${index + 1}: ${line.trim()}`);
      }
    });
  }
}

for (const root of roots) await walk(root);

if (failures.length > 0) {
  console.error(
    'One-side accent borders are forbidden. Use a uniform 1px border, a tonal fill, words, an icon or a status chip:\n' +
      failures.join('\n'),
  );
  process.exit(1);
}

console.log('No one-side accent borders found in the Angular source.');
