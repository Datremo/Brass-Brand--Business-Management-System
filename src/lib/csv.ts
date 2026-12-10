/** RFC 4180 CSV with a UTF-8 BOM so Excel / Google Sheets show Marathi correctly. */
export function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const esc = (v: string | number | boolean | null | undefined) => {
    if (v == null) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

export const rupeesCell = (paise: number | null | undefined) => (paise == null ? '' : (paise / 100).toFixed(2));
