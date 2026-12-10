import { forwardRef } from 'react';
import { formatAmount } from '@/lib/money';
import type { RegisterData, RegisterRow } from './register-data';

/** A4 at 96 dpi. Captured to PNG with html-to-image; Devanagari is shaped by the browser, never by a PDF library. */
export const A4_W = 794;
export const A4_H = 1123;

const INK = '#111827';
const LINE = '#94a3b8';
const SOFT = '#64748b';

const MARK: Record<string, string> = { present: '✓', absent: '✗', cancelled: '—', unmarked: '' };

function dmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export const RegisterPage = forwardRef<HTMLDivElement, { data: RegisterData }>(function RegisterPage({ data }, ref) {
  const available = 700;
  const rowH = Math.max(17, Math.min(26, Math.floor(available / Math.max(1, data.rows.length + 1))));
  const fs = rowH >= 22 ? 13.5 : rowH >= 19 ? 12.5 : 11.5;
  const L = data.labels;
  const stamp =
    data.status === 'finalized'
      ? data.revision > 1
        ? L.revision(data.revision)
        : L.finalized
      : data.status === 'cancelled'
        ? L.cancelled
        : L.draft;

  return (
    <div
      ref={ref}
      style={{
        width: A4_W,
        height: A4_H,
        background: '#ffffff',
        color: INK,
        fontFamily: '"Noto Sans Devanagari", "Inter Variable", sans-serif',
        padding: '34px 38px 28px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {/* Header */}
      <div style={{ textAlign: 'center', borderBottom: `2px solid ${INK}`, paddingBottom: 8 }}>
        <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.3 }}>{data.bandName}</div>
        <div style={{ fontSize: 12, color: SOFT, marginTop: 2 }}>{L.title}</div>
        {data.gigTitle ? <div style={{ fontSize: 17, fontWeight: 600, marginTop: 4 }}>{data.gigTitle}</div> : null}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 14, marginTop: 10 }}>
        <span>
          {L.date}: <b>{dmy(data.date)}</b>
        </span>
        <span style={{ flex: 1, textAlign: 'right' }}>
          {L.place}: <b>{[data.routeFrom, data.routeTo].filter(Boolean).join(L.routeJoin) || '—'}</b>
        </span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 13, marginTop: 8 }}>
        {data.ceremonies.map((c) => (
          <span key={c.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span
              style={{
                width: 14,
                height: 14,
                border: `1.5px solid ${INK}`,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
                fontWeight: 700,
                lineHeight: 1,
              }}
            >
              {c.checked ? '✓' : ''}
            </span>
            {c.label}
          </span>
        ))}
      </div>
      {data.sessions.length ? (
        <div style={{ fontSize: 12, color: SOFT, marginTop: 6 }}>
          {L.sessions}: {data.sessions.map((s) => (data.customWeights ? `${s.label} (${s.weight})` : s.label)).join(' · ')}
        </div>
      ) : null}

      {/* Table */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: fs, tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: 38 }} />
          <col style={{ width: 92 }} />
          <col />
          {data.showMarks ? data.sessions.map((s) => <col key={s.label} style={{ width: 34 }} />) : null}
          <col style={{ width: 96 }} />
          <col style={{ width: 92 }} />
        </colgroup>
        <thead>
          <tr style={{ height: rowH + 4, background: '#f1f5f9' }}>
            <Th>{L.sr}</Th>
            <Th>{L.instrument}</Th>
            <Th align="left">{L.name}</Th>
            {data.showMarks ? data.sessions.map((s, i) => <Th key={s.label}>{i + 1}</Th>) : null}
            <Th>{L.attendance}</Th>
            <Th align="right">{L.amount}</Th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <Row
              key={`${r.kind}-${r.sr}-${i}`}
              r={r}
              h={rowH}
              showMarks={data.showMarks}
              sessions={data.sessions.length}
              firstBand={r.kind === 'band' && data.rows[i - 1]?.kind !== 'band'}
            />
          ))}
        </tbody>
      </table>

      <div style={{ flex: 1 }} />

      {/* Bottom 2×2 totals */}
      {data.totals ? (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', border: `1.5px solid ${INK}`, fontSize: 14 }}>
            <Cell label={L.totalCall} value={data.totals.totalCall} br bb />
            <Cell label={L.bus} value={data.totals.bus} bb />
            <Cell label={L.tips} value={data.totals.tips} br />
            <Cell label={data.totals.otherNote ? `${L.other} (${data.totals.otherNote})` : L.other} value={data.totals.other} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', marginTop: 8, fontSize: 14 }}>
            <Total label={L.total} value={data.totals.inflow} />
            <Total label={L.deductions} value={data.totals.deductions} minus />
            <Total label={L.net} value={data.totals.net} />
            <Total label={L.bandFund} value={data.totals.bandFund} />
          </div>
          <div style={{ fontSize: 11, color: SOFT, marginTop: 6, textAlign: 'center' }}>
            {L.musicians} ₹{formatAmount(data.totals.musicians)} + {L.bandRow} ₹{formatAmount(data.totals.bandFund)} + {L.expenses} ₹
            {formatAmount(data.totals.deductions)} = {L.total} ₹{formatAmount(data.totals.inflow)}
          </div>
        </div>
      ) : null}

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: SOFT, marginTop: 8, borderTop: `1px solid ${LINE}`, paddingTop: 5 }}>
        <span>{stamp}</span>
        <span>
          {data.splitMode === 'pool_split' ? L.poolSplit : L.fixedRate} · {L.rounding(data.roundingUnitPaise / 100)}
        </span>
      </div>
    </div>
  );
});

function Th({ children, align = 'center' }: { children: React.ReactNode; align?: 'left' | 'center' | 'right' }) {
  return (
    <th style={{ border: `1px solid ${LINE}`, padding: '0 6px', fontWeight: 700, textAlign: align, whiteSpace: 'nowrap', overflow: 'hidden' }}>{children}</th>
  );
}

function Td({ children, align = 'center', bold, color }: { children: React.ReactNode; align?: 'left' | 'center' | 'right'; bold?: boolean; color?: string }) {
  return (
    <td
      style={{
        border: `1px solid ${LINE}`,
        padding: '0 6px',
        textAlign: align,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        fontWeight: bold ? 600 : 400,
        color,
      }}
    >
      {children}
    </td>
  );
}

function Row({ r, h, showMarks, sessions, firstBand }: { r: RegisterRow; h: number; showMarks: boolean; sessions: number; firstBand: boolean }) {
  const band = r.kind === 'band';
  if (band) {
    // One clean line per band share: label spans the middle columns, brass tint, a rule above the first.
    const span = 3 + (showMarks ? sessions : 0);
    return (
      <tr style={{ height: h, background: '#fbf4e4', borderTop: firstBand ? `2px solid ${INK}` : undefined }}>
        <Td>{r.sr}</Td>
        <td colSpan={span} style={{ border: `1px solid ${LINE}`, padding: '0 8px', whiteSpace: 'nowrap', overflow: 'hidden' }}>
          <span style={{ fontWeight: 700, color: '#7a4f0e' }}>{r.name}</span>
          {r.note ? <span style={{ color: SOFT, fontSize: '0.86em' }}> · {r.note}</span> : null}
        </td>
        <Td align="right" bold color="#7a4f0e">
          {r.amountPaise == null ? '' : formatAmount(r.amountPaise)}
        </Td>
      </tr>
    );
  }
  return (
    <tr style={{ height: h, background: r.note ? '#faf5ff' : undefined }}>
      <Td>{r.sr}</Td>
      <Td>{r.instrument}</Td>
      <Td align="left">
        {r.name}
        {r.note ? <span style={{ color: SOFT, fontSize: '0.86em' }}> · {r.note}</span> : null}
      </Td>
      {showMarks ? Array.from({ length: sessions }, (_, i) => <Td key={i}>{MARK[r.marks[i] ?? 'unmarked']}</Td>) : null}
      <Td>{r.attendance}</Td>
      <Td align="right" bold>
        {r.amountPaise == null ? '' : `${formatAmount(r.amountPaise)}${r.locked ? '*' : ''}`}
      </Td>
    </tr>
  );
}

function Cell({ label, value, br, bb }: { label: string; value: number; br?: boolean; bb?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        padding: '7px 10px',
        borderRight: br ? `1px solid ${INK}` : undefined,
        borderBottom: bb ? `1px solid ${INK}` : undefined,
      }}
    >
      <span>{label}</span>
      <b>₹{formatAmount(value)}</b>
    </div>
  );
}

function Total({ label, value, minus }: { label: string; value: number; minus?: boolean }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: 12, color: SOFT }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 700, color: minus ? '#b42318' : undefined }}>
        {minus ? '−' : ''}₹{formatAmount(value)}
      </div>
    </div>
  );
}
