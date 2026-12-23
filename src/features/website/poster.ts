import { encode } from 'uqr';

const W = 1080;
const H = 1440;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('IMAGE_FAILED'));
    i.src = src;
  });
}

/** A strip of twisted gold cord, as on the band's caps. */
function cord(c: CanvasRenderingContext2D, y: number, h: number) {
  c.save();
  c.beginPath();
  c.rect(0, y, W, h);
  c.clip();
  c.fillStyle = '#a66f1c';
  c.fillRect(0, y, W, h);
  for (let x = -h; x < W + h; x += h * 1.25) {
    c.beginPath();
    c.moveTo(x, y + h);
    c.quadraticCurveTo(x + h * 0.4, y + h * 0.6, x + h * 0.95, y);
    c.lineTo(x + h * 1.8, y);
    c.quadraticCurveTo(x + h * 1.2, y + h * 0.6, x + h * 0.8, y + h);
    c.fillStyle = '#e2b04a';
    c.fill();
  }
  c.restore();
}

/** Largest size (down from `max`) at which the text fits the width. */
function fit(c: CanvasRenderingContext2D, text: string, weight: number, max: number, width: number) {
  let size = max;
  do {
    c.font = `${weight} ${size}px "Anek Devanagari Variable", "Noto Sans Devanagari", sans-serif`;
    size -= 2;
  } while (c.measureText(text).width > width && size > 24);
}

/**
 * The shareable QR picture: band name (Marathi, then English), the code, what to do with it, and the phone.
 * The code is dark on plain white with a full quiet zone and nothing over it, so old phones read it too.
 */
export async function drawPoster(o: { url: string; nameMr: string; nameEn: string | null; phone: string }): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('NO_CANVAS');
  const [crest] = await Promise.all([
    loadImage('/login/crest.webp'),
    document.fonts.load('700 90px "Anek Devanagari Variable"', o.nameMr),
    document.fonts.load('500 40px "Anek Devanagari Variable"', 'Scan'),
  ]);

  const bg = c.createRadialGradient(W * 0.2, 0, 60, W * 0.4, H * 0.3, H);
  bg.addColorStop(0, '#7d1a31');
  bg.addColorStop(0.5, '#5f1022');
  bg.addColorStop(1, '#430a17');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  cord(c, 0, 26);
  cord(c, H - 26, 26);

  const ch = 190;
  const cw = (crest.width / crest.height) * ch;
  c.drawImage(crest, (W - cw) / 2, 62, cw, ch);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#f0c873';
  fit(c, o.nameMr, 700, 104, W - 130);
  c.fillText(o.nameMr, W / 2, 352);
  if (o.nameEn) {
    c.fillStyle = '#ffffff';
    fit(c, o.nameEn, 500, 46, W - 160);
    c.fillText(o.nameEn, W / 2, 416);
  }

  const { data, size } = encode(o.url, { ecc: 'M', border: 0 });
  const box = 720;
  const cell = Math.floor(box / (size + 8)); // 4 empty cells on every side
  const code = cell * size;
  const bx = (W - box) / 2;
  const by = 462;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.roundRect(bx, by, box, box, 36);
  c.fill();
  c.fillStyle = '#2a0710';
  const ox = Math.round((W - code) / 2);
  const oy = by + Math.round((box - code) / 2);
  data.forEach((row, y) => row.forEach((on, x) => on && c.fillRect(ox + x * cell, oy + y * cell, cell, cell)));

  c.fillStyle = '#ffffff';
  fit(c, 'स्कॅन करा आणि बँडची ओळख पाहा', 700, 54, W - 130);
  c.fillText('स्कॅन करा आणि बँडची ओळख पाहा', W / 2, 1262);
  c.fillStyle = 'rgba(255,255,255,0.88)';
  fit(c, 'Scan to meet the band', 500, 38, W - 200);
  c.fillText('Scan to meet the band', W / 2, 1312);
  if (o.phone) {
    c.fillStyle = '#f0c873';
    fit(c, o.phone, 700, 54, W - 200);
    c.fillText(o.phone, W / 2, 1382);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('NO_BLOB'))), 'image/png'));
}
