/**
 * Empty-state art: the band's own photographed objects (trumpet, cap, crest) on a soft
 * velvet disc. Images keep their aspect (object-contain) and are decorative only.
 */
function PhotoArt({ src, size, tilt = 0, scale = 1, tone = 'indigo' }: { src: string; size: number; tilt?: number; scale?: number; tone?: 'indigo' | 'gold' }) {
  const bg =
    tone === 'gold'
      ? 'radial-gradient(circle at 50% 38%, #fff7e6 0%, #f6e3bb 62%, #ecd19a 100%)'
      : 'radial-gradient(circle at 50% 38%, #eef0ff 0%, #dfe2fb 62%, #cdd2f4 100%)';
  return (
    <div aria-hidden className="relative flex items-center justify-center rounded-full shadow-[inset_0_-8px_18px_rgb(17_24_39/0.08)]" style={{ width: size, height: size, background: bg }}>
      <img
        src={src}
        alt=""
        draggable={false}
        className="pointer-events-none max-h-full max-w-full select-none object-contain drop-shadow-[0_10px_14px_rgb(17_24_39/0.28)]"
        style={{ width: size * 1.08 * scale, height: size * 0.92 * scale, transform: `rotate(${tilt}deg)` }}
      />
    </div>
  );
}

export function TrumpetArt({ size = 112 }: { size?: number }) {
  return <PhotoArt src="/login/trumpet.webp" size={size} tilt={-10} scale={1.05} tone="gold" />;
}

export function DrumArt({ size = 112 }: { size?: number }) {
  return <PhotoArt src="/login/crest.webp" size={size} scale={0.82} />;
}

export function LedgerArt({ size = 112 }: { size?: number }) {
  return <PhotoArt src="/login/cap.webp" size={size} scale={0.86} />;
}

