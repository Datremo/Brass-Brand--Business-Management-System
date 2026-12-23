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

/**
 * The only CSS properties RegisterPage relies on (its own inline styles + the resets it inherits).
 * Copying just these instead of all ~350 halves the capture time; the output is pixel-identical.
 * Using a new CSS property in RegisterPage? Add it here too.
 */
const COPIED_STYLES = [
  'display', 'box-sizing', 'position', 'width', 'height', 'min-width', 'min-height', 'overflow', 'overflow-x', 'overflow-y',
  'flex', 'flex-grow', 'flex-shrink', 'flex-basis', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap', 'row-gap', 'column-gap',
  'grid-template-columns', 'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding', 'padding-top', 'padding-right',
  'padding-bottom', 'padding-left', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-collapse', 'border-spacing',
  'table-layout', 'vertical-align', 'background-color', 'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric',
  'font-feature-settings', 'font-variation-settings', 'font-kerning', 'letter-spacing', 'line-height', 'text-align', 'text-overflow', 'text-indent',
  'text-transform', 'white-space', 'overflow-wrap', 'word-break', '-webkit-font-smoothing', 'text-rendering', '-webkit-text-size-adjust', 'tab-size', 'list-style',
];

/** iPhone/iPad (every browser there) and desktop Safari. */
const isWebKit = () => /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent);

export async function renderPng(node: HTMLElement): Promise<Uint8Array> {
  const { getFontEmbedCSS, toPng } = await import('html-to-image');
  await document.fonts.ready;
  fontCss ??= getFontEmbedCSS(node).catch(() => '');
  const opts = { pixelRatio: safePixelRatio(), backgroundColor: '#ffffff', cacheBust: false, fontEmbedCSS: await fontCss, width: A4_W, height: A4_H, includeStyleProperties: COPIED_STYLES };
  // WebKit sometimes paints an empty first frame (fonts/images not decoded yet): warm up once, then capture.
  if (isWebKit()) await toPng(node, { ...opts, pixelRatio: 0.25 });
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
