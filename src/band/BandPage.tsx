import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { Check, ExternalLink, MessageCircle, Phone, Share2 } from 'lucide-react';
import { Curtain, Petals, RiseWords, useLean } from '@/components/Stage';
import { PROMO } from '@/i18n/promo-strings';
import type { LeadKind } from '@/lib/leads';
import { displayPhone, enquiryText, phoneDigits, whatsappLink, type BandPageData, type Bilingual } from '@/lib/promo';
import { cn } from '@/lib/utils';

export type Lang = 'mr' | 'en';

const WRAP = 'mx-auto w-full max-w-[1180px] px-5 lg:px-10';
const GOLD_BUTTON = 'press inline-flex h-[52px] items-center justify-center gap-2.5 rounded-[13px] bg-[#e2b04a] px-6 text-[17px] font-semibold text-[#3a1505] hover:bg-[#eabd61]';
const LINE_BUTTON = 'press inline-flex h-[52px] items-center justify-center gap-2.5 rounded-[13px] border border-white/45 px-6 text-[17px] font-semibold text-white hover:bg-white/10';
const H2 = 'font-display text-[clamp(32px,6vw,56px)] font-bold leading-[1.15] text-balance';

/** The band's public page. Marathi first; the other language stays visible beside names and programs. */
export function BandPage({ data, lang, setLang, preview, onLead }: { data: BandPageData; lang: Lang; setLang: (l: Lang) => void; preview?: boolean; onLead: (kind: LeadKind, programs?: string[]) => void }) {
  const L = PROMO[lang];
  const other: Lang = lang === 'mr' ? 'en' : 'mr';
  const say = (b: Bilingual, l: Lang = lang) => (l === 'en' ? b.en || b.mr : b.mr);
  const second = (b: Bilingual) => (b.en && b.en !== b.mr ? say(b, other) : '');
  const text = (key: 'tagline' | 'about' | 'area') => {
    const mr = data.promo[`${key}_mr`]?.trim();
    const en = data.promo[`${key}_en`]?.trim();
    return (lang === 'mr' ? mr || en : en || mr) ?? '';
  };
  const name: Bilingual = { mr: data.name_mr, en: data.name_en };
  const tel = phoneDigits(data.promo.phone);
  const wa = phoneDigits(data.promo.whatsapp || data.promo.phone);
  const book = () => document.getElementById('book')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const [chosen, setChosen] = useState<string[]>([]);

  const toggle = (p: string) => setChosen((c) => (c.includes(p) ? c.filter((x) => x !== p) : [...c, p]));
  const [ask, setAsk] = useState<Ask>({ date: '', place: '', name: '' });
  const message = (o: Partial<Ask> = {}) =>
    enquiryText(L, lang, { band: say(name), programs: data.programs.filter((p) => chosen.includes(p.mr)).map((p) => say(p)), date: o.date ?? '', place: o.place ?? '', name: o.name ?? '' });
  const pick = (p: Bilingual) => {
    setChosen((c) => (c.includes(p.mr) ? c : [...c, p.mr]));
    book();
  };

  const facts = [
    { label: L.since, value: data.promo.since?.trim() },
    { label: L.area, value: text('area') },
  ].filter((f) => f.value);
  const about = text('about');
  const groups = data.instruments.filter((i) => i.members.length > 0);
  const small = groups.filter((g) => g.members.length <= 6).length;
  const socials = (['instagram', 'youtube', 'facebook'] as const).flatMap((k) => (data.promo[k]?.startsWith('https://') ? [{ k, href: data.promo[k] as string }] : []));

  return (
    <div className="overflow-x-clip bg-white text-ink">
      {preview ? <p className="bg-[#f0c873] px-4 py-2 text-center text-[14px] font-medium text-[#3a1505]">{L.preview}</p> : null}

      <Curtain open />
      <DeskBar L={L} name={say(name)} tel={tel} onLead={onLead} />

      <Hero>
        <div className={cn(WRAP, 'pt-safe relative')}>
          <div className="flex items-center justify-between pt-4 lg:pt-6">
            <img src="/login/crest.webp" alt="" className="h-16 w-auto lg:h-24" />
            <button type="button" lang={other} onClick={() => setLang(other)} className="press h-11 rounded-full border border-white/40 bg-[#2a0710]/70 px-5 text-[15px] font-semibold">
              {L.switchTo}
            </button>
          </div>
        </div>
        <div className={cn(WRAP, 'relative mt-auto pb-9 pt-6 lg:pb-14')}>
          <h1 key={lang} lang={lang} className="font-display max-w-[8.5em] text-balance text-[clamp(54px,min(15.5vw,20svh),148px)] font-extrabold leading-[1.08]">
            <RiseWords now delay={0.75} text={say(name)} wordClass="brass-text" />
          </h1>
          {second(name) ? (
            <p lang={other} className="mt-1 text-[clamp(17px,4.6vw,28px)] font-medium text-white/90">
              {second(name)}
            </p>
          ) : null}
          <p className="mt-3 max-w-[34ch] text-balance text-[clamp(17px,4.4vw,22px)] leading-snug text-white">{text('tagline') || L.fallbackTagline}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#book" className={cn(GOLD_BUTTON, 'max-sm:flex-1')}>
              {L.book}
            </a>
            {tel ? (
              <a href={`tel:+${tel}`} onClick={() => onLead('call')} className={cn(LINE_BUTTON, 'max-sm:flex-1')}>
                <Phone className="h-5 w-5" />
                {L.call}
              </a>
            ) : null}
          </div>
        </div>
      </Hero>

      <main>
        {data.programs.length ? (
          <section className={cn(WRAP, 'gap-16 py-14 lg:grid lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-28')}>
            <div className="lg:sticky lg:top-32 lg:self-start">
              <h2 className={H2}>
                <RiseWords key={lang} text={L.programs} />
              </h2>
              <p className="mt-1.5 text-[16px] text-muted-strong lg:text-[18px]">{L.programsHint}</p>
            </div>
            <ul className="mt-6 border-t-2 border-primary lg:mt-0">
              {data.programs.map((p) => {
                const on = chosen.includes(p.mr);
                return (
                  <li key={p.mr} className="border-b border-hairline-strong">
                    <button
                      type="button"
                      onClick={() => pick(p)}
                      className="group relative flex w-full flex-wrap items-baseline justify-between gap-x-4 overflow-hidden py-3.5 text-left before:absolute before:inset-0 before:origin-left before:scale-x-0 before:bg-primary before:transition-transform before:duration-500 before:ease-fluid hover:before:scale-x-100 focus-visible:before:scale-x-100 lg:py-5"
                    >
                      <span className="font-display relative flex items-baseline gap-2.5 text-[clamp(23px,6.2vw,40px)] font-semibold leading-[1.2] text-primary transition-[color,translate] duration-500 ease-fluid group-hover:translate-x-5 group-hover:text-[#f0c873] group-focus-visible:translate-x-5 group-focus-visible:text-[#f0c873]">
                        {say(p)}
                        {on ? <Check className="h-[0.7em] w-[0.7em] shrink-0" strokeWidth={3} aria-hidden /> : null}
                      </span>
                      <span lang={other} className="relative text-[15px] text-muted transition-[color,translate] duration-500 ease-fluid group-hover:-translate-x-5 group-hover:text-white group-focus-visible:-translate-x-5 group-focus-visible:text-white lg:text-[17px]">
                        {second(p)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <Procession>
          {about || facts.length ? (
            <div className={cn(WRAP, 'grid gap-x-16 gap-y-8 pt-14 lg:pt-24', facts.length > 0 && 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]')}>
              {about ? (
                <div>
                  <h2 className={cn(H2, 'text-[#f0c873]')}>
                    <RiseWords key={lang} text={L.about} />
                  </h2>
                  <p className="mt-3 max-w-[62ch] whitespace-pre-line text-[17px] leading-relaxed text-white/95 lg:text-[20px]">{about}</p>
                </div>
              ) : null}
              {facts.length ? (
                <dl className="space-y-5 self-end">
                  {facts.map((f) => (
                    <div key={f.label}>
                      <dt className="text-[15px] text-white/80">{f.label}</dt>
                      <dd className="font-display text-[clamp(26px,6vw,38px)] font-bold leading-[1.2]">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          ) : null}
        </Procession>

        {data.member_count > 0 ? (
          <section className={cn(WRAP, 'py-14 lg:py-24')}>
            <h2 className={H2}>
              <CountUp to={data.member_count} words={L.players} />
            </h2>
            <p className="mt-1.5 text-[17px] text-muted-strong lg:text-[20px]">{L.playersBody}</p>
            {groups.length ? (
              <div className={cn('mt-8 grid gap-x-12 gap-y-9 sm:grid-cols-2 lg:mt-12 lg:gap-y-14', small > 2 && 'lg:grid-cols-3')}>
                {groups.map((g) => (
                  <section key={g.mr} className={cn(g.members.length > 6 && 'sm:col-span-full')}>
                    <h3 className="font-display flex items-baseline justify-between gap-3 border-b-2 border-primary pb-1 text-[25px] font-bold leading-[1.25] text-primary lg:text-[30px]">
                      {say(g)}
                      <span lang={other} className="text-[15px] font-medium text-muted">
                        {second(g)}
                      </span>
                    </h3>
                    <ul className={cn('mt-3 gap-x-8 text-[17.5px] leading-[1.95] lg:text-[19px]', g.members.length > 6 ? 'columns-2 md:columns-3 lg:columns-4' : 'columns-2')}>
                      {g.members.map((m, i) => (
                        <li key={i} className="break-inside-avoid">
                          {say(m)}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ) : (
              <p className="font-display mt-6 text-[clamp(22px,5.4vw,34px)] font-semibold leading-[1.4] text-primary">{data.instruments.map((i) => say(i)).join(', ')}</p>
            )}
          </section>
        ) : null}

        <section id="book" className="velvet relative scroll-mt-0 overflow-hidden">
          <div className="cord h-[9px]" aria-hidden />
          <div className={cn(WRAP, 'relative grid gap-8 py-14 lg:grid-cols-2 lg:gap-16 lg:py-28')}>
            <div>
              <h2 className={cn(H2, 'text-[#f0c873]')}>
                <RiseWords key={lang} text={L.bookTitle} />
              </h2>
              <p className="mt-2 max-w-[44ch] text-[17px] leading-relaxed text-white/90 lg:text-[19px]">{wa ? L.bookBody : tel ? L.bookCallOnly : L.noContact}</p>
              {tel ? (
                <a href={`tel:+${tel}`} onClick={() => onLead('call')} className="num font-display mt-5 inline-flex min-h-12 items-center gap-3 text-[clamp(27px,7.4vw,42px)] font-bold leading-none hover:text-[#f0c873]">
                  <Phone className="h-7 w-7 text-[#f0c873]" />
                  {displayPhone(tel)}
                </a>
              ) : null}
              {wa ? <MessagePreview label={L.msgPreview} text={message(ask)} /> : null}
            </div>
            {wa ? (
              <Enquiry
                L={L}
                programs={data.programs}
                say={say}
                chosen={chosen}
                toggle={toggle}
                ask={ask}
                setAsk={setAsk}
                send={() => {
                  onLead('form', chosen);
                  openWhatsApp(whatsappLink(wa, message(ask)));
                }}
              />
            ) : null}
          </div>
        </section>
      </main>

      <footer className="bg-[#2a0710] text-white">
        <div className={cn(WRAP, 'flex flex-wrap items-center justify-between gap-x-10 gap-y-5 pt-8 max-lg:pb-[calc(env(safe-area-inset-bottom)+32px)] lg:py-10')}>
          <div className="flex items-center gap-3">
            <img src="/login/crest.webp" alt="" loading="lazy" className="h-14 w-auto" />
            <p>
              <span className="font-display block text-[21px] font-bold leading-[1.2] text-[#f0c873]">{say(name)}</span>
              <span lang={other} className="block text-[13.5px] text-white/75">
                {second(name)}
              </span>
            </p>
          </div>
          {socials.length ? (
            <nav aria-label={L.follow} className="flex flex-wrap gap-x-6 gap-y-1">
              {socials.map((s) => (
                <a key={s.k} href={s.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-1.5 text-[16px] font-medium capitalize underline-offset-4 hover:underline">
                  {s.k === 'youtube' ? 'YouTube' : s.k}
                  <ExternalLink className="h-4 w-4 text-white/70" />
                </a>
              ))}
            </nav>
          ) : null}
          <ShareButton L={L} title={say(name)} />
        </div>
      </footer>

      {tel || wa ? <ThumbBar L={L} onLead={onLead} tel={tel} wa={wa ? whatsappLink(wa, message()) : null} /> : null}
    </div>
  );
}

type Words = (typeof PROMO)[Lang];

interface Ask {
  date: string;
  place: string;
  name: string;
}

/** New tab where the browser allows it; inside Instagram and similar apps it opens in place. */
function openWhatsApp(url: string) {
  const tab = window.open(url, '_blank');
  if (tab) tab.opener = null;
  else window.location.href = url;
}

/** First screen: the photo settles as the curtain opens, leans with the mouse and sinks back as you scroll on. */
function Hero({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const lean = useLean(14);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['0%', '22%']);
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.12]);
  const dim = useTransform(scrollYProgress, [0, 1], [0, 0.7]);
  return (
    <header ref={ref} className="relative flex min-h-[100svh] flex-col overflow-hidden bg-[#2a0710] text-white">
      <motion.div style={still ? undefined : { y, scale }} className="absolute inset-0" aria-hidden>
        <motion.div style={{ x: lean.x, y: lean.y }} className="absolute -inset-5">
          <picture>
            <source media="(min-width: 768px)" srcSet="/login/hero-desktop.webp" />
            <img src="/login/hero-mobile.webp" alt="" fetchPriority="high" className="push-in h-full w-full object-cover object-[60%_center]" />
          </picture>
        </motion.div>
      </motion.div>
      <div className="absolute inset-0 bg-[linear-gradient(to_top,#2a0710_4%,rgb(42_7_16/0.82)_38%,rgb(42_7_16/0.1)_72%,rgb(42_7_16/0.45)_100%)] lg:bg-[linear-gradient(to_top,#2a0710_3%,rgb(42_7_16/0.5)_36%,transparent_64%),linear-gradient(to_right,rgb(42_7_16/0.7)_4%,rgb(42_7_16/0.38)_42%,transparent_72%)]" />
      <motion.div style={{ opacity: dim }} className="absolute inset-0 bg-[#2a0710]" />
      <Petals count={24} />
      {children}
      <div className="cord relative h-[9px]" aria-hidden />
    </header>
  );
}

const BULBS = 15;
/** Bulbs hang in three swags across the scene. */
const sag = (at: number) => 12 + 26 * Math.sin(((at * 3) % 1) * Math.PI);

/** The band walks across as the visitor scrolls past, the way a varat passes a doorway, and the street lights
 *  come on above it. --p = how far the front of the band has come (1 = the right edge). */
function Procession({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const place = (v: number) => {
    const p = still ? 1 : 0.1 + v * 1.75;
    ref.current?.style.setProperty('--p', p.toFixed(4));
    ref.current?.style.setProperty('--step', still ? '0' : Math.abs(Math.sin(p * 26)).toFixed(3));
  };
  useMotionValueEvent(scrollYProgress, 'change', place);
  useEffect(() => place(scrollYProgress.get()));
  return (
    <section className="velvet overflow-hidden">
      {children}
      <div ref={ref} className="relative mt-8 h-[clamp(270px,62vw,600px)]" aria-hidden>
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[70px] w-full lg:h-[100px]">
          <path d="M0 12Q50 64 100 12Q150 64 200 12Q250 64 300 12" fill="none" stroke="#d9a441" strokeOpacity="0.55" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="absolute inset-x-0 top-0 h-[70px] lg:h-[100px]">
          {Array.from({ length: BULBS }, (_, i) => {
            const at = (i + 0.5) / BULBS;
            return (
              <span key={i} className="absolute -ml-[5px] h-[10px] w-[10px] rounded-full bg-[#8a5a35] lg:-ml-2 lg:h-4 lg:w-4" style={{ left: `${at * 100}%`, top: `${sag(at)}%` }}>
                <span
                  className="absolute inset-0 rounded-full bg-[#ffe7ab] shadow-[0_0_14px_5px_rgb(255_196_92/0.75),0_0_60px_22px_rgb(255_170_60/0.28)]"
                  style={{ opacity: `clamp(0, calc((var(--p, 0) - ${at.toFixed(3)}) * 9), 1)` }}
                />
              </span>
            );
          })}
        </div>
        <img
          src="/login/procession.webp"
          alt=""
          loading="lazy"
          className="absolute bottom-0 left-0 h-[76%] w-auto max-w-none will-change-transform"
          style={{ transform: 'translate3d(calc(var(--p, 0) * 100vw - 100%), calc(var(--step, 0) * -5px), 0)' }}
        />
      </div>
      <div className="cord h-[9px]" aria-hidden />
    </section>
  );
}

/** "29 musicians", counted up once when it comes into view. */
function CountUp({ to, words }: { to: number; words: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion();
  const [n, setN] = useState(to);
  useEffect(() => {
    if (still || !ref.current) return;
    let frame = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const k = Math.min(1, (now - start) / 1100);
          setN(Math.round(to * (1 - (1 - k) ** 3)));
          if (k < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    io.observe(ref.current);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      setN(to);
    };
  }, [to, still]);
  return (
    <span ref={ref} className="num" aria-label={words.replace('{n}', String(to))}>
      {words.replace('{n}', String(n))}
    </span>
  );
}

/** Desktop: the WhatsApp message writes itself beside the form, in WhatsApp's own bold. */
function MessagePreview({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-9 hidden max-w-[460px] lg:block">
      <p className="text-[15px] text-white/80">{label}</p>
      <div className="mt-2.5 rounded-[16px] rounded-tr-[4px] bg-[#d9fdd3] px-4 py-3 text-[16px] leading-[1.6] text-[#111b21]">
        {text.split('\n').map((line, i) => (
          <motion.p key={`${i}-${line}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }} className="min-h-[0.7em] [overflow-wrap:anywhere]">
            {line.split(/(\*[^*]+\*)/).map((part, j) => (part.startsWith('*') && part.length > 2 ? <strong key={j}>{part.slice(1, -1)}</strong> : part))}
          </motion.p>
        ))}
      </div>
    </div>
  );
}

/** Desktop: name, phone and Book stay in reach once the first screen is gone. */
function DeskBar({ L, name, tel, onLead }: { L: Words; name: string; tel: string | null; onLead: (kind: LeadKind) => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > window.innerHeight * 0.85);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <div inert={!show} className={cn('fixed inset-x-0 top-0 z-30 hidden bg-[#430a17] text-white transition-transform duration-500 ease-fluid lg:block', !show && '-translate-y-full')}>
      <div className={cn(WRAP, 'flex h-[68px] items-center gap-3')}>
        <img src="/login/crest.webp" alt="" className="h-11 w-auto" />
        <span className="font-display text-[22px] font-bold leading-none text-[#f0c873]">{name}</span>
        {tel ? (
          <a href={`tel:+${tel}`} onClick={() => onLead('call')} className="num ml-auto flex h-11 items-center gap-2 px-3 text-[17px] font-medium hover:text-[#f0c873]">
            <Phone className="h-[18px] w-[18px]" />
            {displayPhone(tel)}
          </a>
        ) : null}
        <a href="#book" className={cn(GOLD_BUTTON, 'h-11 text-[16px]', !tel && 'ml-auto')}>
          {L.book}
        </a>
      </div>
    </div>
  );
}

const FIELD = 'block h-[52px] w-full rounded-[12px] border border-hairline-strong bg-white px-3.5 text-[17px] text-ink outline-none focus:border-primary focus:shadow-[0_0_0_4px_rgb(107_18_38/0.14)]';

/** Writes the WhatsApp message on the visitor's own phone. Name, place and date never reach the site. */
function Enquiry({ L, programs, say, chosen, toggle, ask, setAsk, send }: { L: Words; programs: Bilingual[]; say: (b: Bilingual) => string; chosen: string[]; toggle: (p: string) => void; ask: Ask; setAsk: (a: Ask) => void; send: () => void }) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };
  return (
    <form onSubmit={submit} className="space-y-4 self-start rounded-[20px] bg-white p-5 text-ink lg:p-8">
      {programs.length ? (
        <fieldset>
          <legend className="text-[15px] font-medium">{L.fProgram}</legend>
          <p className="mb-2 text-[14px] text-muted-strong">{L.fProgramPick}</p>
          <div className="flex flex-wrap gap-2">
            {programs.map((p) => {
              const on = chosen.includes(p.mr);
              return (
                <label
                  key={p.mr}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[11px] border px-3.5 py-1.5 text-[16px] font-medium leading-snug transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary',
                    on ? 'border-primary bg-primary text-white' : 'border-hairline-strong bg-white hover:border-primary',
                  )}
                >
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(p.mr)} />
                  {on ? <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} aria-hidden /> : null}
                  {say(p)}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <label className="block">
        <span className="mb-1.5 block text-[15px] font-medium">{L.fDate}</span>
        <input type="date" value={ask.date} onChange={(e) => setAsk({ ...ask, date: e.target.value })} className={cn(FIELD, 'appearance-none')} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[15px] font-medium">{L.fPlace}</span>
        <input value={ask.place} onChange={(e) => setAsk({ ...ask, place: e.target.value })} placeholder={L.fPlacePh} maxLength={80} className={FIELD} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[15px] font-medium">{L.fName}</span>
        <input value={ask.name} onChange={(e) => setAsk({ ...ask, name: e.target.value })} autoComplete="name" maxLength={60} className={FIELD} />
      </label>
      <button type="submit" className="press flex h-[54px] w-full items-center justify-center gap-2.5 rounded-[13px] bg-primary text-[17.5px] font-semibold text-white hover:bg-primary-hover">
        <MessageCircle className="h-5 w-5" />
        {L.send}
      </button>
    </form>
  );
}

function ShareButton({ L, title }: { L: Words; title: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/band`;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      /* the visitor closed the share sheet */
    }
  };
  return (
    <button type="button" onClick={share} className="press inline-flex h-12 items-center gap-2 rounded-[12px] border border-white/40 px-5 text-[16px] font-semibold hover:bg-white/10">
      <Share2 className="h-[18px] w-[18px]" />
      <span aria-live="polite">{copied ? L.copied : L.share}</span>
    </button>
  );
}

/** Phones: Call and WhatsApp stay under the thumb once the first screen (which has its own buttons) is gone. */
function ThumbBar({ L, tel, wa, onLead }: { L: Words; onLead: (kind: LeadKind) => void; tel: string | null; wa: string | null }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    // Hidden on the first screen and over the booking form, which have these buttons themselves.
    const onScroll = () => {
      const book = document.getElementById('book')?.getBoundingClientRect();
      setShow(window.scrollY > window.innerHeight * 0.75 && !(book && book.top < window.innerHeight * 0.6));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <div inert={!show} className={cn('fixed inset-x-0 bottom-0 z-20 flex gap-2.5 border-t border-hairline bg-white px-4 pb-[max(env(safe-area-inset-bottom),10px)] pt-2.5 transition-transform duration-300 ease-out lg:hidden', !show && 'translate-y-[110%]')}>
      {tel ? (
        <a href={`tel:+${tel}`} onClick={() => onLead('call')} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-[12px] bg-primary text-[16px] font-semibold text-white">
          <Phone className="h-[18px] w-[18px]" />
          {L.call}
        </a>
      ) : null}
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" onClick={() => onLead('whatsapp')} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-[12px] bg-[#0b7a43] text-[16px] font-semibold text-white">
          <MessageCircle className="h-[18px] w-[18px]" />
          {L.whatsapp}
        </a>
      ) : null}
    </div>
  );
}
