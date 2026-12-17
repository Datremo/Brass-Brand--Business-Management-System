import { useId, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useInstruments, useMembers } from '@/data/hooks';
import type { Member } from '@/data/types';
import { useI18n } from '@/i18n';
import { tick } from '@/lib/haptics';
import { toneFor } from '@/lib/instrument-colors';
import { cn } from '@/lib/utils';

/** Every way a person might type a musician: Marathi or English name, nickname, register number. */
function haystack(m: Member): string {
  return [m.display_name_mr, m.display_name_en, m.nickname, m.register_sr_no != null ? String(m.register_sr_no) : null].filter(Boolean).join(' ').toLowerCase();
}

/**
 * Searchable musician picker (a combobox). Type part of a name in Marathi or English, then pick.
 * Picked: shows the name with a clear (×) button.
 */
export function MemberPicker({ value, onChange, className }: { value: string | null; onChange: (memberId: string | null) => void; className?: string }) {
  const { t, pick } = useI18n();
  const members = useMembers({ includeArchived: true });
  const instruments = useInstruments(true);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const instColor = useMemo(() => new Map((instruments ?? []).map((i) => [i.id, i.color])), [instruments]);
  const selected = value ? members?.find((m) => m.id === value) : undefined;
  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    const all = members ?? [];
    const hits = q ? all.filter((m) => haystack(m).includes(q)) : all.filter((m) => !m.archived_at);
    return hits.slice(0, 40);
  }, [members, q]);

  const choose = (m: Member) => {
    tick(5);
    onChange(m.id);
    setQuery('');
    setOpen(false);
  };
  const dot = (m: Member) => toneFor((m.instrument_id ? instColor.get(m.instrument_id) : null) ?? (m.member_type === 'guest' ? 'guest' : null)).dot;

  if (selected) {
    return (
      <div className={cn('flex h-12 items-center gap-2.5 rounded-[14px] border border-primary/40 bg-primary-soft/60 pl-3.5 pr-1', className)}>
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', dot(selected))} />
        <span className="deva min-w-0 flex-1 truncate text-[16px] font-semibold text-primary-ink">{pick(selected.display_name_mr, selected.display_name_en)}</span>
        <button
          type="button"
          onClick={() => {
            tick(4);
            onChange(null);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          aria-label={t('mp.clear')}
          className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-primary-ink hover:bg-primary/10"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    );
  }

  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={t('mp.placeholder')}
        placeholder={t('mp.placeholder')}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, matches.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && open && matches[active]) {
            e.preventDefault();
            choose(matches[active]!);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="h-12 w-full rounded-[14px] border border-hairline bg-card pl-10 pr-3 text-[16px] text-ink shadow-[var(--shadow-card)] outline-none placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/20"
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          // Keep focus in the input while tapping an option.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-40 max-h-[min(360px,55dvh)] overflow-y-auto overscroll-contain rounded-[16px] border border-hairline bg-card p-1.5 shadow-[0_18px_40px_-12px_rgb(17_24_39/0.35)]"
        >
          {matches.length === 0 ? (
            <li className="px-3 py-3 text-[14.5px] text-muted">{t('mp.none')}</li>
          ) : (
            matches.map((m, i) => (
              <li
                key={m.id}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(m)}
                className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2', i === active ? 'bg-fill' : '')}
              >
                <span className="num w-7 shrink-0 text-right text-[13px] font-semibold text-muted">{m.register_sr_no ?? ''}</span>
                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', dot(m))} />
                <span className="min-w-0 flex-1">
                  <span className="deva block truncate text-[15px] font-semibold leading-snug text-ink">{m.display_name_mr}</span>
                  {m.display_name_en || m.nickname ? (
                    <span className="block truncate text-[12.5px] text-muted">{[m.display_name_en, m.nickname].filter(Boolean).join(' · ')}</span>
                  ) : null}
                </span>
                {m.member_type === 'guest' ? <span className="shrink-0 text-[12px] font-medium text-muted">{t('mp.guest')}</span> : null}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
