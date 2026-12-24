import { useEffect, useState } from 'react';
import { FILM_STOPS } from '../data/stops';
import { useDiveStore } from '../store/useDiveStore';

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+-';

const NEXT_STOP_NAMES: Record<number, string> = {
  0: 'GREEN SEA TURTLE · 46 M',
  1: 'OCEANIC MANTA RAY · 118 M',
  2: 'HUMPBACK WHALE · 165 M',
  3: 'LANTERNFISH SWARM · 480 M',
  4: "LION'S MANE JELLY · 740 M",
  5: 'GIANT SQUID · 960 M',
  6: 'HUMPBACK ANGLERFISH · 1,450 M',
  7: 'VAMPIRE SQUID · 1,900 M',
  8: 'GIANT SIPHONOPHORE · 2,220 M',
  9: 'HYDROTHERMAL VENTS · 2,550 M',
  10: 'ABYSSAL PLAINS & BONES · 5,200 M',
  11: 'HADAL SNAILFISH · 8,150 M',
  12: 'CHALLENGER DEEP · 10,935 M',
};

function ScrambleHeadlineWord({
  word,
  triggerKey,
  className,
}: {
  word: string;
  triggerKey: number;
  className: string;
}) {
  const [rendered, setRendered] = useState(word);

  useEffect(() => {
    let frame = 0;
    const id = window.setInterval(() => {
      frame += 1;
      const resolved = Math.floor(frame / 2);
      const next = word
        .split('')
        .map((ch, idx) => {
          if (ch === ' ') return ' ';
          if (idx < resolved) return ch;
          return SCRAMBLE_CHARS[(idx * 11 + frame * 7) % SCRAMBLE_CHARS.length];
        })
        .join('');
      setRendered(next);
      if (resolved >= word.length) {
        setRendered(word);
        window.clearInterval(id);
      }
    }, 36);
    return () => window.clearInterval(id);
  }, [word, triggerKey]);

  return <span className={className}>{rendered}</span>;
}

interface StopOverlayProps {
  onNextStop?: () => void;
}

export function StopOverlay({ onNextStop }: StopOverlayProps) {
  const diveStarted = useDiveStore((s) => s.diveStarted);
  const sectionIndex = useDiveStore((s) => s.sectionIndex);
  const isTraveling = useDiveStore((s) => s.isTraveling);
  const arrivalId = useDiveStore((s) => s.arrivalId);
  const selectedCreature = useDiveStore((s) => s.selectedCreature);
  const diveLogOpen = useDiveStore((s) => s.diveLogOpen);
  const sourcesOpen = useDiveStore((s) => s.sourcesOpen);
  const shortcutsOpen = useDiveStore((s) => s.shortcutsOpen);
  const setDiveLogOpen = useDiveStore((s) => s.setDiveLogOpen);

  const [karaokeIdx, setKaraokeIdx] = useState(-1);
  const stop = FILM_STOPS[sectionIndex] ?? FILM_STOPS[0];
  const anyPanelOpen = Boolean(selectedCreature || diveLogOpen || sourcesOpen || shortcutsOpen);
  const bodyWords = stop.body.split(' ');
  const isFinale = stop.index === FILM_STOPS.length - 1;

  // Karaoke word-by-word highlight sweep on designated stops when settled after arrival
  useEffect(() => {
    if (!diveStarted || isTraveling || !stop.karaoke) {
      setKaraokeIdx(-1);
      return;
    }
    const startDelay = window.setTimeout(() => {
      let idx = 0;
      setKaraokeIdx(0);
      const id = window.setInterval(() => {
        idx += 1;
        if (idx >= bodyWords.length) {
          setKaraokeIdx(bodyWords.length);
          window.clearInterval(id);
        } else {
          setKaraokeIdx(idx);
        }
      }, 150);
      return () => window.clearInterval(id);
    }, 340);
    return () => window.clearTimeout(startDelay);
  }, [arrivalId, bodyWords.length, diveStarted, isTraveling, sectionIndex, stop.karaoke]);

  if (!diveStarted || anyPanelOpen || (isFinale && !isTraveling)) return null;

  const prefixWords = stop.headlinePrefix.split(' ');
  const hasInteractionCard =
    stop.depth === 46 || stop.depth === 480 || stop.depth === 2550 || stop.depth === 8150;

  return (
    <section
      aria-live="polite"
      className={`fixed inset-x-0 top-[96px] bottom-[92px] md:top-[88px] md:bottom-[104px] z-10 flex ${
        hasInteractionCard ? 'items-start pt-4 md:items-center md:pt-0' : 'items-center'
      } pl-5 pr-12 sm:pl-12 sm:pr-20 md:pl-16 lg:pl-20 md:pr-24 pointer-events-none select-none transition-all ${
        isTraveling
          ? 'duration-300 opacity-0 blur-[12px] -translate-y-5 scale-[0.985]'
          : 'duration-500 opacity-100 blur-0 translate-y-0 scale-100'
      }`}
    >
      {/* Remount text container on arrivalId when settled so headline assembles fresh ON ARRIVAL */}
      <div
        key={`stop-arrival-${sectionIndex}-${isTraveling ? 'fly' : arrivalId}`}
        className="w-full max-w-[34rem] lg:max-w-xl"
      >
        {/* Eyebrow */}
        <p
          className={`type-hud-label !text-[10px] sm:!text-[11px] text-[#35C4E8] mb-2 sm:mb-2.5 flex items-center gap-2 ${
            isTraveling ? 'opacity-0' : 'stop-word-in'
          }`}
          style={!isTraveling ? { animationDelay: '40ms' } : undefined}
        >
          <span aria-hidden="true" className="w-5 h-px bg-[#35C4E8] shrink-0" />
          {!isTraveling ? (
            <ScrambleHeadlineWord word={stop.eyebrow} triggerKey={arrivalId} className="" />
          ) : (
            <span>{stop.eyebrow}</span>
          )}
        </p>

        {/* Uppercase light headline with ONE bold electric cyan keyword + word-stagger assembly on arrival */}
        <h2 className="type-headline !text-[clamp(1.75rem,4.6vw,4.15rem)] !leading-[1.02] mb-3 sm:mb-4 flex flex-wrap items-baseline gap-x-2.5 sm:gap-x-3 gap-y-0.5 break-words">
          {prefixWords.map((word, idx) => (
            <span
              key={`p-${idx}`}
              className={`type-headline-thin inline-block ${isTraveling ? 'opacity-0' : 'stop-word-in'}`}
              style={!isTraveling ? { animationDelay: `${90 + idx * 75}ms` } : undefined}
            >
              {word}
            </span>
          ))}
          {!isTraveling ? (
            <ScrambleHeadlineWord
              word={stop.headlineKeyword}
              triggerKey={arrivalId}
              className="type-headline-keyword inline-block stop-word-in"
            />
          ) : (
            <span className="type-headline-keyword inline-block opacity-0">
              {stop.headlineKeyword}
            </span>
          )}
          {stop.headlineOutline && (
            <span
              className={`type-headline-outline inline-block ${isTraveling ? 'opacity-0' : 'stop-word-in'}`}
              style={
                !isTraveling
                  ? { animationDelay: `${90 + (prefixWords.length + 1) * 80}ms` }
                  : undefined
              }
            >
              {stop.headlineOutline}
            </span>
          )}
        </h2>

        {/* Concise body copy fades up right after the headline settles */}
        <p
          className={`type-body !text-[clamp(0.9375rem,1.25vw,1.1875rem)] !leading-[1.52] drop-shadow ${
            isTraveling ? 'opacity-0' : 'stop-word-in'
          }`}
          style={!isTraveling ? { animationDelay: '320ms' } : undefined}
        >
          {stop.karaoke
            ? bodyWords.map((word, idx) => {
                const lit = karaokeIdx >= idx;
                return (
                  <span
                    key={idx}
                    className={`transition-colors duration-300 ${
                      lit ? 'text-[#D9F2F7]' : 'text-[#D9F2F7]/38'
                    } ${karaokeIdx === idx ? 'text-[#35C4E8]' : ''}`}
                  >
                    {word}{' '}
                  </span>
                );
              })
            : stop.body}
        </p>

        {/* Direct Next-Stop Descent Button & Navigation Cue */}
        {!isFinale && !isTraveling && onNextStop && (
          <div
            className="mt-5 flex flex-wrap items-center gap-3 pointer-events-auto stop-word-in"
            style={{ animationDelay: '420ms' }}
          >
            <button
              type="button"
              onClick={onNextStop}
              className="chamfer-btn chamfer-btn-solid group inline-flex items-center gap-2.5 px-5 py-2.5 !text-[11px] sm:!text-[12px] font-bold tracking-[0.16em] uppercase cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] hover:shadow-[0_0_20px_rgba(53,196,232,0.35)] active:scale-[0.98] transition-all"
              style={{
                ['--ch-size' as string]: '8px',
                ['--ch-bg' as string]: 'rgba(53, 196, 232, 0.16)',
                ['--ch-border' as string]: '#35C4E8',
                color: '#D9F2F7',
              }}
              title="Descend to next depth stop"
            >
              <span>DESCEND TO {NEXT_STOP_NAMES[sectionIndex] ?? `NEXT DEPTH · ${stop.depth} M`}</span>
              <span
                className="text-[#35C4E8] group-hover:translate-y-0.5 transition-transform"
                aria-hidden="true"
              >
                ↓
              </span>
            </button>
            <span className="type-hud-label !text-[9px] tracking-[0.14em] text-[#D9F2F7]/50 hidden sm:inline-block select-none">
              or scroll / press [ ↓ ]
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
