/**
 * Marathi register → PNG → PDF.
 * NEVER draw Devanagari with a PDF text API (no shaping → broken conjuncts). The browser shapes the
 * text in the DOM, html-to-image rasterises it, and pdf-lib only wraps that PNG in an A4 page.
 */
import { A4_H, A4_W } from './RegisterPage';

let fontCss: Promise<string> | null = null;

/** iOS Safari caps canvases at ~16.7 M pixels: keep w·h·r² under it. */
export function safePixelRatio(): number {
  const want = (window.devicePixelRatio || 2) >= 3 ? 3 : 2.5;
  const cap = Math.sqrt(16_700_000 / (A4_W * A4_H));
  return Math.min(want, Math.floor(cap * 100) / 100);
}

function dataUrlToBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function renderPng(node: HTMLElement): Promise<Uint8Array> {
  const { getFontEmbedCSS, toPng } = await import('html-to-image');
  await document.fonts.ready;
  fontCss ??= getFontEmbedCSS(node).catch(() => '');
  const opts = { pixelRatio: safePixelRatio(), backgroundColor: '#ffffff', cacheBust: false, fontEmbedCSS: await fontCss, width: A4_W, height: A4_H };
  // WebKit sometimes paints an empty first frame (fonts/images not decoded yet): warm up once, then capture.
  await toPng(node, { ...opts, pixelRatio: 0.25 });
  let url = await toPng(node, opts);
  if (url.length < 20_000) url = await toPng(node, opts); // suspiciously small → blank, retry once
  return dataUrlToBytes(url);
}

export async function pngToA4Pdf(png: Uint8Array, title: string): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator('Koli Band');
  const img = await pdf.embedPng(png);
  const page = pdf.addPage([595.28, 841.89]); // A4 in points
  page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
  return pdf.save();
}
