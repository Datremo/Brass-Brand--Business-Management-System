// Builds every app icon from the band crest (public/login/crest.webp): its crown and trumpet in gold on crimson.
// The laurel and ribbon are left out because they turn to noise at home-screen size.
// Run: npm run icons   (outputs into public/, commit the results)
// Changed the artwork? Bump VERSION too (here, vite.config.ts and the two .html files): installed apps only
// fetch a new icon when its address changes.
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const CREST = 'public/login/crest.webp';
const OUT = 'public';
const VERSION = 'v2';
mkdirSync(`${OUT}/icons`, { recursive: true });

/** Only the crest's shapes that contain these points (crest pixels), cut out with their soft edges. */
async function pieces(points) {
  const { data, info } = await sharp(CREST).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const keep = new Uint8Array(w * h);
  const stack = points.map(([x, y]) => y * w + x);
  for (const p of stack) if (data[p * 4 + 3] < 90) throw new Error('point is not on the artwork');
  stack.forEach((p) => (keep[p] = 1));
  while (stack.length) {
    const p = stack.pop();
    const x = p % w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q < 0 || q >= w * h || keep[q] || data[q * 4 + 3] < 90) continue;
      keep[q] = 1;
      stack.push(q);
    }
  }
  const soft = (p) => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (keep[p + dy * w + dx]) return true;
    return false;
  };
  for (let p = 0; p < w * h; p++) if (!keep[p] && !soft(p)) data[p * 4 + 3] = 0;
  const cut = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  return sharp(cut).trim().png().toBuffer();
}

const MARK = await pieces([[280, 120], [425, 190]]); // crown + trumpet
const CROWN = await pieces([[280, 120]]); // all that survives at 16px

const tile = (size, rounded, inner = '') => {
  const r = rounded ? size * 0.225 : 0;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="v" cx="50%" cy="34%" r="82%">
      <stop offset="0" stop-color="#98213f"/>
      <stop offset="0.5" stop-color="#6b1226"/>
      <stop offset="1" stop-color="#3f0915"/>
    </radialGradient>
    <radialGradient id="h" cx="50%" cy="50%" r="46%">
      <stop offset="0" stop-color="#ffcf70" stop-opacity="0.24"/>
      <stop offset="1" stop-color="#ffcf70" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#v)"/>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#h)"/>
  ${inner}
</svg>`);
};

/** The mark at `share` of the icon's width, centred on the tile. */
async function icon(size, share, { rounded = false, mark = MARK } = {}) {
  const art = await sharp(mark).resize({ width: Math.round(size * share), kernel: 'lanczos3' }).sharpen(size <= 64 ? 0.6 : 0.3).png().toBuffer();
  const { width: w, height: h } = await sharp(art).metadata();
  return sharp(tile(size, rounded))
    .composite([{ input: art, left: Math.round((size - w) / 2), top: Math.round((size - h) / 2 - size * 0.012) }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const out = (name, buf) => {
  writeFileSync(`${OUT}/${name}`, buf);
  console.log(`wrote ${OUT}/${name} (${(buf.length / 1024).toFixed(1)} KB)`);
};

// Computers (taskbar, Start menu, dock) and the app's own screens: a rounded tile, see-through corners.
for (const s of [64, 192, 512]) out(`icons/app-${s}-${VERSION}.png`, await icon(s, 0.8, { rounded: true }));
// Android: full square, the phone cuts its own shape. Everything stays inside the central safe circle.
for (const s of [192, 512]) out(`icons/maskable-${s}-${VERSION}.png`, await icon(s, 0.62));
// iPhone: full square, no transparency (iOS rounds the corners itself).
out(`icons/apple-180-${VERSION}.png`, await sharp(await icon(180, 0.76)).flatten({ background: '#6b1226' }).png().toBuffer());

// Long-press menu: one plain sign per shortcut (Lucide outlines, 24px grid).
const SIGNS = {
  new: '<path d="M5 12h14M12 5v14"/>',
  attendance: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  payments: '<path d="M6 3h12M6 8h12m-12 5 8.500 8M6 13h3m0 0c6.667 0 6.667-10 0-10"/>',
};
for (const [name, d] of Object.entries(SIGNS)) {
  const sign = `<g transform="translate(48 48) scale(4)" fill="none" stroke="#f0c873" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
  out(`icons/shortcut-${name}-${VERSION}.png`, await sharp(tile(192, true, sign)).png({ compressionLevel: 9 }).toBuffer());
}

// Browser tab.
const fav = [await icon(16, 0.88, { rounded: true, mark: CROWN }), await icon(32, 0.9, { rounded: true }), await icon(48, 0.88, { rounded: true })];
out(`icons/tab-32-${VERSION}.png`, fav[1]);

// favicon.ico containing PNG images (supported by every current browser).
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(fav.length, 4);
let offset = 6 + 16 * fav.length;
const entries = fav.map((png, i) => {
  const s = [16, 32, 48][i];
  const e = Buffer.alloc(16);
  e.writeUInt8(s, 0);
  e.writeUInt8(s, 1);
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(png.length, 8);
  e.writeUInt32LE(offset, 12);
  offset += png.length;
  return e;
});
out('favicon.ico', Buffer.concat([header, ...entries, ...fav]));
