/** The public website (band.html, served at /band). Separate from the app: no sign-in, no band data on the visitor's phone. */
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import '@/styles/index.css';
import { IS_DEMO, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/data/config';
import { PROMO } from '@/i18n/promo-strings';
import { DEMO_LEADS_KEY, type LeadKind, type LocalLead } from '@/lib/leads';
import { PREVIEW_KEY, type BandPageData } from '@/lib/promo';
import { todayISO } from '@/lib/utils';
import { Curtain } from '@/components/Stage';
import { BandPage, type Lang } from './BandPage';

const CACHE_KEY = 'koli-band-page';
const LANG_KEY = 'koli-band-page-lang';
const isPreview = new URLSearchParams(window.location.search).has('preview');

function read(key: string): (BandPageData & { published?: boolean }) | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

async function load(): Promise<BandPageData | null> {
  if (isPreview) return read(PREVIEW_KEY);
  if (IS_DEMO) {
    const local = read(PREVIEW_KEY);
    return local?.published ? local : null;
  }
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_band_page`, { headers: { apikey: SUPABASE_ANON_KEY } });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as BandPageData | null;
}

/** Counts one lead. The same kind from the same visit counts once per half hour, so double taps don't add up. */
const counted = new Map<LeadKind, number>();
function logLead(kind: LeadKind, programs: string[] = []) {
  if (isPreview || Date.now() - (counted.get(kind) ?? -Infinity) < 30 * 60_000) return;
  counted.set(kind, Date.now());
  if (IS_DEMO) {
    const list = JSON.parse(localStorage.getItem(DEMO_LEADS_KEY) ?? '[]') as LocalLead[];
    localStorage.setItem(DEMO_LEADS_KEY, JSON.stringify([...list, { kind, programs, on: todayISO() }]));
    return;
  }
  // keepalive: still delivered when the phone switches to WhatsApp at once. A failure never blocks the visitor.
  void fetch(`${SUPABASE_URL}/rest/v1/rpc/log_band_lead`, {
    method: 'POST',
    keepalive: true,
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_kind: kind, p_programs: programs }),
  }).catch(() => undefined);
}

function Root() {
  // The last copy shows at once on a second visit; the fresh one replaces it.
  const [data, setData] = useState<BandPageData | null | undefined>(() => (isPreview || IS_DEMO ? undefined : (read(CACHE_KEY) ?? undefined)));
  const [failed, setFailed] = useState(false);
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'mr';
    } catch {
      return 'mr';
    }
  });
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const refresh = useCallback(() => {
    setFailed(false);
    load()
      .then((d) => {
        setData(d);
        if (isPreview || IS_DEMO) return;
        try {
          if (d) localStorage.setItem(CACHE_KEY, JSON.stringify(d));
          else localStorage.removeItem(CACHE_KEY);
        } catch {
          /* storage full or blocked */
        }
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(refresh, [refresh]);

  if (data) return <BandPage data={data} lang={lang} setLang={setLang} preview={isPreview} onLead={logLead} />;

  const L = PROMO[lang];
  const message = failed ? [L.errTitle, L.errBody] : data === null ? [L.offTitle, L.offBody] : null;
  return (
    <Curtain open={false}>
      {message ? (
        <>
          <h1 className="font-display text-[26px] font-bold leading-[1.25] text-[#f0c873]">{message[0]}</h1>
          <p className="text-[15.5px] text-white/85">{message[1]}</p>
          {failed ? (
            <button type="button" onClick={refresh} className="press mt-2 h-12 rounded-[12px] bg-[#e2b04a] px-6 text-[16px] font-semibold text-[#3a1505]">
              {L.retry}
            </button>
          ) : null}
        </>
      ) : null}
    </Curtain>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <Root />
    </MotionConfig>
  </StrictMode>,
);
