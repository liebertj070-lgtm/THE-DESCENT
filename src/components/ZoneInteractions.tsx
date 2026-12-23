import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import { CREATURES } from '../data/descent';
import { FILM_STOPS } from '../data/stops';
import { registerReticleElement } from '../scene/reticleBridge';
import { useDiveStore } from '../store/useDiveStore';
import { IconReticleMarker } from './Icons';

interface QuizConfig {
  id: string;
  eyebrow: string;
  question: string;
  options: Array<{ label: string; correct: boolean }>;
  fact: string;
}

const QUIZZES: Record<string, QuizConfig> = {
  sunlit: {
    id: 'quiz-sunlit',
    eyebrow: 'FIELD CHECK · SUNLIT OPTICS',
    question: 'Which wavelength of sunlight vanishes first below 20 m?',
    options: [
      { label: 'Red', correct: true },
      { label: 'Blue', correct: false },
      { label: 'Violet', correct: false },
    ],
    fact: 'Water absorbs long red wavelengths first—turning crimson reefs teal and blue within the top 15–20 meters.',
  },
  twilight: {
    id: 'quiz-twilight',
    eyebrow: 'FIELD CHECK · TWILIGHT ADAPTATION',
    question: 'Why do lanternfish glow blue along their bellies?',
    options: [
      { label: 'To heat surrounding water', correct: false },
      { label: 'Counter-illumination camouflage', correct: true },
      { label: 'To stun diving whales', correct: false },
    ],
    fact: 'Ventral photophores match faint downwelling twilight so predators below cannot spot the fish’s dark silhouette.',
  },
};

// Species reticle markers per stop — each GLB hero owns its own dedicated stop depth
const STOP_RETICLES: Record<number, string[]> = {
  1: ['sea-turtle'], // 46 m
  2: ['manta-ray'], // 118 m
  3: ['humpback-whale'], // 165 m
  4: ['lanternfish'], // 480 m
  5: ['crystal-jelly'], // 740 m (lion's-mane-jellyfish.glb)
  6: ['giant-squid'], // 960 m
  7: ['anglerfish'], // 1,450 m
  8: ['vampire-squid'], // 1,900 m
  9: ['siphonophore'], // 2,220 m
  10: ['hydrothermal-vent'], // 2,550 m
  11: ['shipwreck', 'whale-fall'], // 5,200 m
  12: ['hadal-snailfish', 'hadal-amphipod'], // 8,150 m
};

interface LeaderOffset {
  /** Horizontal offset from marker center in % of viewport width */
  dxVw: number;
  /** Vertical offset from marker center in % of viewport height */
  dyVh: number;
  /** Side of the leader end where the label extends */
  side: 'left' | 'right' | 'center';
}

// Per-species leader-line offsets tuned against 3D projected bounds so labels never occlude heroes,
// left editorial text (<42%), right curved rail (>91%), or bottom-right interactive cards.
const LEADER_OFFSETS: Record<string, LeaderOffset> = {
  'sea-turtle': { dxVw: -2.6, dyVh: -16.5, side: 'center' }, // above shell, clear of sunlit quiz below
  'manta-ray': { dxVw: -1.8, dyVh: 20.5, side: 'center' }, // below banked lower wingtip
  'humpback-whale': { dxVw: -1.5, dyVh: 20.5, side: 'center' }, // below whale belly & fluke
  lanternfish: { dxVw: -2.0, dyVh: -17.0, side: 'center' }, // above DSL, clear of twilight quiz below
  'crystal-jelly': { dxVw: 0.0, dyVh: 22.0, side: 'center' }, // below lion's-mane tentacle tips
  'giant-squid': { dxVw: -1.8, dyVh: 18.5, side: 'center' }, // below trailing arms
  anglerfish: { dxVw: -0.8, dyVh: 18.5, side: 'center' }, // below broadside jaw/fins
  'vampire-squid': { dxVw: -0.8, dyVh: 20.0, side: 'center' }, // below webbed cloak
  siphonophore: { dxVw: -1.8, dyVh: -18.0, side: 'center' }, // above glowing ribbon
  'hydrothermal-vent': { dxVw: 0.0, dyVh: -17.5, side: 'center' }, // above plume, clear of thermal slider
  shipwreck: { dxVw: -4.0, dyVh: -14.0, side: 'center' }, // above bow/mast
  'whale-fall': { dxVw: -2.5, dyVh: 13.5, side: 'center' }, // below ribcage foreground
  'hadal-snailfish': { dxVw: -2.5, dyVh: -15.0, side: 'center' }, // above snailfish, clear of hull stress card
  'hadal-amphipod': { dxVw: -5.5, dyVh: -17.0, side: 'left' }, // up-left clear of right rail & hull card
};

const DEFAULT_OFFSET: LeaderOffset = { dxVw: 0, dyVh: -16, side: 'center' };

function useViewport() {
  const [size, setSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

export function ZoneInteractions() {
  const diveStarted = useDiveStore((s) => s.diveStarted);
  const sectionIndex = useDiveStore((s) => s.sectionIndex);
  const isTraveling = useDiveStore((s) => s.isTraveling);
  const visitedCreatures = useDiveStore((s) => s.visitedCreatures);
  const selectCreature = useDiveStore((s) => s.selectCreature);
  const selectedCreature = useDiveStore((s) => s.selectedCreature);
  const diveLogOpen = useDiveStore((s) => s.diveLogOpen);
  const sourcesOpen = useDiveStore((s) => s.sourcesOpen);
  const ventMitigation = useDiveStore((s) => s.ventMitigation);
  const setVentMitigation = useDiveStore((s) => s.setVentMitigation);
  const pressureEqualize = useDiveStore((s) => s.pressureEqualize);
  const setPressureEqualize = useDiveStore((s) => s.setPressureEqualize);

  const viewport = useViewport();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [holdingPressure, setHoldingPressure] = useState(false);
  const holdRafRef = useRef<number>(0);

  // Pressure click-and-hold progressive equalization ramp
  useEffect(() => {
    if (!holdingPressure) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const cur = useDiveStore.getState().pressureEqualize;
      const next = Math.min(1, cur + dt * 0.42);
      setPressureEqualize(next);
      if (next >= 1) {
        setHoldingPressure(false);
        if (useDiveStore.getState().audioEnabled) audioEngine.playDing();
        return;
      }
      holdRafRef.current = requestAnimationFrame(step);
    };
    holdRafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(holdRafRef.current);
  }, [holdingPressure, setPressureEqualize]);

  if (!diveStarted || isTraveling) return null;

  const anyPanelOpen = Boolean(selectedCreature || diveLogOpen || sourcesOpen);
  const currentStop = FILM_STOPS[sectionIndex] ?? FILM_STOPS[0];
  const reticles = STOP_RETICLES[sectionIndex] ?? [];

  const quizKey = currentStop.depth === 46 ? 'sunlit' : currentStop.depth === 480 ? 'twilight' : null;
  const quiz = quizKey ? QUIZZES[quizKey] : null;
  const chosenIdx = quiz ? answers[quiz.id] : undefined;
  const quizCorrect =
    quiz && chosenIdx !== undefined ? quiz.options[chosenIdx]?.correct : false;

  const handleQuizPick = (quizId: string, idx: number, isCorrect: boolean) => {
    setAnswers((prev) => ({ ...prev, [quizId]: idx }));
    if (isCorrect && useDiveStore.getState().audioEnabled) {
      audioEngine.playDing();
    }
  };

  return (
    <div className="fixed inset-0 z-[12] pointer-events-none select-none">
      {/* Species interactive reticle markers (dot locked to 3D body center; label offset outside hero with SVG leader line) */}
      {!anyPanelOpen &&
        reticles.map((creatureId) => {
          const creature = CREATURES[creatureId];
          if (!creature) return null;
          const logged = visitedCreatures.includes(creature.id);
          const stroke = logged ? '#7FE3B0' : '#35C4E8';
          const cfg = LEADER_OFFSETS[creatureId] ?? DEFAULT_OFFSET;
          const dx = Math.round((cfg.dxVw / 100) * viewport.w);
          const dy = Math.round((cfg.dyVh / 100) * viewport.h);
          const len = Math.hypot(dx, dy) || 1;
          const startPad = 14; // start cleanly outside the core marker ring
          const sx = 18 + (dx / len) * startPad;
          const sy = 18 + (dy / len) * startPad;
          const ex = 18 + dx;
          const ey = 18 + dy;
          const tickDir = cfg.side === 'left' ? -16 : cfg.side === 'right' ? 16 : 0;
          const tx = ex + tickDir;
          const isAbove = dy < 0;

          const labelAlignStyle =
            cfg.side === 'left'
              ? {
                  left: tx - 6,
                  top: ey,
                  transform: 'translate(-100%, -50%)',
                }
              : cfg.side === 'right'
                ? {
                    left: tx + 6,
                    top: ey,
                    transform: 'translate(0%, -50%)',
                  }
                : {
                    left: ex,
                    top: isAbove ? ey - 6 : ey + 6,
                    transform: isAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0%)',
                  };

          return (
            <button
              key={creatureId}
              ref={(el) => registerReticleElement(creatureId, el)}
              type="button"
              onClick={() => selectCreature(creature.id)}
              style={{ left: 0, top: 0, opacity: 0, pointerEvents: 'none' }}
              aria-label={`Inspect ${creature.name}`}
              className="group absolute w-9 h-9 flex items-center justify-center will-change-transform cursor-pointer transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
            >
              {/* Crisp diagonal/elbow SVG leader line extending clear of hero silhouette */}
              <svg
                aria-hidden="true"
                width="36"
                height="36"
                viewBox="0 0 36 36"
                className="hidden sm:block absolute left-0 top-0 overflow-visible pointer-events-none"
              >
                <path
                  d={
                    tickDir !== 0
                      ? `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)} L ${tx.toFixed(1)} ${ey.toFixed(1)}`
                      : `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`
                  }
                  fill="none"
                  stroke={stroke}
                  strokeOpacity="0.62"
                  strokeWidth="1"
                />
                <circle
                  cx={tx}
                  cy={ey}
                  r="2.2"
                  fill={stroke}
                  fillOpacity="0.9"
                />
              </svg>

              {/* Minimal body-center crosshair marker */}
              <span className="relative flex items-center justify-center w-9 h-9">
                <span
                  aria-hidden="true"
                  className={`reticle-pulse-ring absolute inset-1 rounded-full border ${
                    logged ? 'border-[#7FE3B0]/65' : 'border-[#35C4E8]/70'
                  }`}
                />
                <IconReticleMarker
                  className="w-5 h-5 transition-transform group-hover:scale-125"
                  color={stroke}
                />
              </span>

              {/* Offset chamfered label card — completely clear of the hero body */}
              <span
                className="hidden sm:flex flex-col items-start px-2.5 py-1 chamfer-panel text-left absolute pointer-events-none transition-colors group-hover:brightness-110"
                style={{
                  ...labelAlignStyle,
                  ['--ch-size' as string]: '6px',
                }}
              >
                <span className="type-hud-label !text-[9px] text-[#D9F2F7] whitespace-nowrap flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      logged ? 'bg-[#7FE3B0]' : 'bg-[#35C4E8]'
                    }`}
                  />
                  {creature.name}
                </span>
                <span className="type-latin text-[10px] leading-tight whitespace-nowrap">
                  {creature.scientificName}
                </span>
              </span>
            </button>
          );
        })}

      {/* Zone-specific unique tactile interactions (bottom-right above Discovery % / clear of StopOverlay) */}
      {!anyPanelOpen && quiz && (
        <div
          className="fixed left-4 right-11 md:left-auto md:right-20 bottom-[76px] md:bottom-28 md:w-[20rem] max-w-sm chamfer-panel p-3.5 sm:p-4 pointer-events-auto"
          style={{ ['--ch-size' as string]: '11px' }}
        >
          <p className="type-hud-label !text-[10px] text-[#35C4E8] mb-1.5">
            {quiz.eyebrow}
          </p>
          <p className="text-sm font-light text-[#D9F2F7] leading-snug mb-3">
            {quiz.question}
          </p>
          <div className="flex flex-col gap-1.5">
            {quiz.options.map((opt, idx) => {
              const picked = chosenIdx === idx;
              const isRight = picked && opt.correct;
              const isWrong = picked && !opt.correct;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => handleQuizPick(quiz.id, idx, opt.correct)}
                  className={`chamfer-btn w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] ${
                    isRight ? '!text-[#03263F]' : isWrong ? 'chamfer-btn-threat' : ''
                  }`}
                  style={
                    isRight
                      ? {
                          ['--ch-size' as string]: '7px',
                          ['--ch-bg' as string]: '#7FE3B0',
                          ['--ch-border' as string]: '#7FE3B0',
                        }
                      : { ['--ch-size' as string]: '7px' }
                  }
                >
                  <span>{opt.label}</span>
                  {isRight && <Check className="w-3.5 h-3.5 text-[#03263F] shrink-0" />}
                </button>
              );
            })}
          </div>
          {quizCorrect && (
            <p className="mt-2.5 pt-2 border-t border-[#7FE3B0]/35 text-[11px] font-light text-[#7FE3B0] leading-relaxed">
              {quiz.fact}
            </p>
          )}
        </div>
      )}

      {/* Midnight Zone — Hydrothermal Vent Drag Slider (drains red heat wash, brightens teal) */}
      {!anyPanelOpen && currentStop.depth === 2550 && (
        <div
          className="fixed left-4 right-11 md:left-auto md:right-20 bottom-[76px] md:bottom-28 md:w-[20rem] max-w-sm chamfer-panel p-3.5 sm:p-4 pointer-events-auto"
          style={{ ['--ch-size' as string]: '11px' }}
        >
          <p className="type-hud-label !text-[10px] text-[#E8A33D] mb-1">
            THERMAL SHIELD · VENT PLUME
          </p>
          <p className="text-xs font-light text-[#D9F2F7]/85 mb-3">
            Drag to purge superheated mineral wash and restore clear teal optics.
          </p>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(ventMitigation * 100)}
            onChange={(e) => setVentMitigation(Number(e.target.value) / 100)}
            aria-label="Thermal vent shield slider"
            className="descent-slider w-full cursor-pointer"
          />
          <div className="mt-2 flex items-center justify-between type-hud-label !text-[10px]">
            <span className={ventMitigation > 0.7 ? 'text-[#7FE3B0]' : 'text-[#E23B2E]'}>
              {ventMitigation > 0.85 ? 'COOL TEAL LOCKED' : 'HEAT WASH ACTIVE'}
            </span>
            <span className="font-mono-tabular text-[#D9F2F7]">
              {Math.round(ventMitigation * 100)}%
            </span>
          </div>
        </div>
      )}

      {/* Hadal Zone — Pressure Click-and-Hold (clears magenta damage grade to calm blue) */}
      {!anyPanelOpen && currentStop.depth === 8150 && (
        <div
          className="fixed left-4 right-11 md:left-auto md:right-20 bottom-[76px] md:bottom-28 md:w-[20rem] max-w-sm chamfer-panel p-3.5 sm:p-4 pointer-events-auto"
          style={{ ['--ch-size' as string]: '11px' }}
        >
          <p className="type-hud-label !text-[10px] text-[#E23B2E] mb-1">
            HULL STRESS · {pressureEqualize >= 1 ? 'EQUALIZED' : '820 ATM'}
          </p>
          <p className="text-xs font-light text-[#D9F2F7]/85 mb-3">
            {pressureEqualize >= 1
              ? 'Viewport stabilized. Hydrostatic balance restored to deep blue.'
              : 'Click and hold to equalize pressure and clear optical distortion.'}
          </p>
          <div className="w-full h-1.5 bg-[#D9F2F7]/15 mb-3 overflow-hidden">
            <div
              className={`h-full transition-all duration-75 ${
                pressureEqualize >= 1 ? 'bg-[#7FE3B0]' : 'bg-[#35C4E8]'
              }`}
              style={{ width: `${Math.round(pressureEqualize * 100)}%` }}
            />
          </div>
          <button
            type="button"
            onPointerDown={() => {
              if (pressureEqualize < 1) setHoldingPressure(true);
            }}
            onPointerUp={() => setHoldingPressure(false)}
            onPointerLeave={() => setHoldingPressure(false)}
            onKeyDown={(e) => {
              if ((e.code === 'Space' || e.code === 'Enter') && pressureEqualize < 1) {
                e.preventDefault();
                setHoldingPressure(true);
              }
            }}
            onKeyUp={() => setHoldingPressure(false)}
            className={`chamfer-btn w-full py-2.5 cursor-pointer font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] ${
              pressureEqualize >= 1
                ? '!text-[#03263F]'
                : holdingPressure
                  ? 'chamfer-btn-active'
                  : 'chamfer-btn-threat'
            }`}
            style={
              pressureEqualize >= 1
                ? {
                    ['--ch-size' as string]: '8px',
                    ['--ch-bg' as string]: '#7FE3B0',
                    ['--ch-border' as string]: '#7FE3B0',
                  }
                : { ['--ch-size' as string]: '8px' }
            }
          >
            {pressureEqualize >= 1
              ? 'HULL EQUALIZED ✓'
              : holdingPressure
                ? `EQUALIZING · ${Math.round(pressureEqualize * 100)}%`
                : 'HOLD TO EQUALIZE'}
          </button>
        </div>
      )}
    </div>
  );
}
