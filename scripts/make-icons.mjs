// Builds every app icon from the band crest (public/login/crest.webp): gold crest on velvet.
// Run: npm run icons   (outputs into public/, commit the results)
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

const CREST = 'public/login/crest.webp';
const OUT = 'public';

/** Velvet background: violet glow in the middle fading to the band's navy, plus a warm halo behind the crest. */
function backdrop(size, { rounded = false } = {}) {
  const r = rounded ? Math.round(size * 0.22) : 0;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="v" cx="50%" cy="42%" r="75%">
      <stop offset="0" stop-color="#4b33b0"/>
      <stop offset="0.55" stop-color="#2a1d6e"/>
      <stop offset="1" stop-color="#120e2c"/>
    </radialGradient>
    <radialGradient id="h" cx="50%" cy="48%" r="38%">
      <stop offset="0" stop-color="#e7bd62" stop-opacity="0.30"/>
      <stop offset="1" stop-color="#e7bd62" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#v)"/>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#h)"/>
</svg>`);
}

/** Crest scaled to `share` of the icon width, centred (nudged up a touch, it is bottom-heavy). */
async function icon(size, share, opts = {}) {
  const w = Math.round(size * share);
  const crest = await sharp(CREST).resize({ width: w, kernel: 'lanczos3' }).png().toBuffer();
  const { height: h } = await sharp(crest).metadata();
  return sharp(backdrop(size, opts))
    .composite([{ input: crest, left: Math.round((size - w) / 2), top: Math.round((size - h) / 2 - size * 0.01) }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const out = (name, buf) => {
  writeFileSync(`${OUT}/${name}`, buf);
  console.log(`wrote ${OUT}/${name} (${(buf.length / 1024).toFixed(1)} KB)`);
};

// Installed app (Android "any"), store-style square with the crest large.
out('pwa-512x512.png', await icon(512, 0.8));
out('pwa-192x192.png', await icon(192, 0.8));
out('pwa-64x64.png', await icon(64, 0.86));
// Android adaptive icon: everything important inside the central safe circle (≈ 80% diameter).
out('maskable-icon-512x512.png', await icon(512, 0.6));
// iPhone home screen: full-bleed square (iOS rounds the corners itself), no transparency allowed.
out('apple-touch-icon-180x180.png', await icon(180, 0.76));
// Browser tab: rounded tile so the gold reads on light and dark tab bars.
const fav = await Promise.all([16, 32, 48].map((s) => icon(s, 0.9, { rounded: true })));
out('favicon-32x32.png', fav[1]);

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
