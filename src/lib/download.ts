/** Save a file: native share sheet when it accepts files (iOS/Android → Drive, WhatsApp, Files), else download. */
export async function saveOrShareFile(file: File, opts: { share?: boolean; title?: string } = {}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (opts.share !== false && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: opts.title ?? file.name });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      /* NotAllowedError (activation expired) or unsupported → fall back to download */
    }
  }
  downloadFile(file);
  return 'downloaded';
}

export function downloadFile(file: Blob & { name?: string }, name?: string): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name ?? file.name ?? 'download';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
