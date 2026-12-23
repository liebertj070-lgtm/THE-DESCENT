import { useEffect, useRef } from 'react';
import { CREATURES, getOceanPhysics } from '../data/descent';
import { FILM_STOPS } from '../data/stops';
import { useDiveStore } from '../store/useDiveStore';

const TOTAL_CREATURES = Object.keys(CREATURES).length;

interface BioPoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  energy: number;
  hue: string;
}

const LEFT_PEEK_ZONES = [
  { label: 'SUNLIT', depth: 38, plate: '/assets/descent/zone-sunlit.jpg' },
  { label: 'TWILIGHT', depth: 480, plate: '/assets/descent/zone-twilight.jpg' },
  { label: 'MIDNIGHT', depth: 2550, plate: '/assets/descent/zone-midnight.jpg' },
];

const RIGHT_PEEK_ZONES = [
  { label: 'ABYSSAL', depth: 5200, plate: '/assets/descent/zone-abyssal.jpg' },
  { label: 'HADAL', depth: 8150, plate: '/assets/descent/zone-hadal.jpg' },
];

interface ChallengerFinaleProps {
  onQuickAscent: () => void;
  onJumpToDepth: (depthMeters: number) => void;
}

export function ChallengerFinale({
  onQuickAscent,
  onJumpToDepth,
}: ChallengerFinaleProps) {
  const diveStarted = useDiveStore((s) => s.diveStarted);
  const sectionIndex = useDiveStore((s) => s.sectionIndex);
  const isTraveling = useDiveStore((s) => s.isTraveling);
  const maxDepthReached = useDiveStore((s) => s.maxDepthReached);
  const diveStartTime = useDiveStore((s) => s.diveStartTime);
  const visitedCreatures = useDiveStore((s) => s.visitedCreatures);
  const setDiveLogOpen = useDiveStore((s) => s.setDiveLogOpen);
  const diveLogOpen = useDiveStore((s) => s.diveLogOpen);
  const sourcesOpen = useDiveStore((s) => s.sourcesOpen);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isFinale = diveStarted && sectionIndex === FILM_STOPS.length - 1 && !isTraveling;

  // Cursor-reactive bioluminescent field over zone-challenger.jpg
  useEffect(() => {
    if (!isFinale) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = window.innerWidth;
    let h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const onResize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    window.addEventListener('resize', onResize);

    const colors = ['#35C4E8', '#7FE3B0', '#D9F2F7', '#37B6DE'];
    const count = 210;
    const points: BioPoint[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.22,
      radius: 1.2 + Math.random() * 2.4,
      energy: Math.random() * 0.18,
      hue: colors[i % colors.length],
    }));

    const pointer = { x: w * 0.5, y: h * 0.5, active: false };
    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);

    let rafId = 0;
    const frame = () => {
      ctx.clearRect(0, 0, w, h);

      // Soft cursor wake halo
      if (pointer.active) {
        const wake = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          4,
          pointer.x,
          pointer.y,
          170
        );
        wake.addColorStop(0, 'rgba(53, 196, 232, 0.22)');
        wake.addColorStop(0.55, 'rgba(127, 227, 176, 0.09)');
        wake.addColorStop(1, 'rgba(3, 38, 63, 0)');
        ctx.fillStyle = wake;
        ctx.fillRect(pointer.x - 180, pointer.y - 180, 360, 360);
      }

      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10;
        if (p.y > h + 10) p.y = -10;

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 180) {
            const lift = 1 - dist / 180;
            p.energy = Math.min(1, p.energy + lift * 0.12);
            if (dist > 1) {
              p.x += (dx / dist) * lift * 1.15;
              p.y += (dy / dist) * lift * 1.15;
            }
          }
        }
        p.energy = Math.max(0.08, p.energy * 0.965);

        const r = p.radius * (1 + p.energy * 1.85);
        ctx.globalAlpha = 0.2 + p.energy * 0.8;
        ctx.fillStyle = p.hue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();

        if (p.energy > 0.35) {
          ctx.globalAlpha = (p.energy - 0.35) * 0.45;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, [isFinale]);

  if (!isFinale) return null;

  const anyModal = diveLogOpen || sourcesOpen;
  const physics = getOceanPhysics(maxDepthReached);
  const discoveryPct = Math.min(
    100,
    Math.round((visitedCreatures.length / TOTAL_CREATURES) * 100)
  );
  const durationSeconds = diveStartTime
    ? Math.max(1, Math.round((Date.now() - diveStartTime) / 1000))
    : 60;

  return (
    <section
      aria-label="Challenger Deep Finale and Dive Log"
      className="fixed inset-0 z-[15] overflow-hidden select-none pointer-events-none"
    >
      {/* Darkness veil over zone-challenger.jpg so bioluminescence glows vividly */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 72% 72% at 50% 50%, rgba(3, 38, 63, 0.56) 0%, rgba(1, 10, 20, 0.9) 100%)',
        }}
      />

      {/* Cursor-reactive bioluminescent particle field */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-screen h-screen pointer-events-none"
      />

      {/* Zones peeking left edge */}
      {!anyModal && (
        <div
          aria-label="Return to upper ocean zones"
          className="hidden lg:flex flex-col gap-3 fixed -left-6 top-1/2 -translate-y-1/2 pointer-events-auto"
        >
          {LEFT_PEEK_ZONES.map((z) => (
            <button
              key={z.label}
              type="button"
              onClick={() => onJumpToDepth(z.depth)}
              className="group relative w-28 h-20 overflow-hidden chamfer-panel transition-transform duration-300 hover:translate-x-5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
              style={{ ['--ch-size' as string]: '10px' }}
              title={`Jump to ${z.label}`}
            >
              <img
                src={z.plate}
                alt={z.label}
                className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#03263F]/85 via-[#03263F]/45 to-transparent"
              />
              <span className="absolute bottom-2 left-8 type-hud-label !text-[9px] text-[#D9F2F7] group-hover:text-[#35C4E8]">
                {z.label}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Zones peeking right edge */}
      {!anyModal && (
        <div
          aria-label="Return to deep ocean zones"
          className="hidden lg:flex flex-col gap-3 fixed -right-6 top-1/2 -translate-y-1/2 pointer-events-auto"
        >
          {RIGHT_PEEK_ZONES.map((z) => (
            <button
              key={z.label}
              type="button"
              onClick={() => onJumpToDepth(z.depth)}
              className="group relative w-28 h-20 overflow-hidden chamfer-panel transition-transform duration-300 hover:-translate-x-5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
              style={{ ['--ch-size' as string]: '10px' }}
              title={`Jump to ${z.label}`}
            >
              <img
                src={z.plate}
                alt={z.label}
                className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-l from-[#03263F]/85 via-[#03263F]/45 to-transparent"
              />
              <span className="absolute bottom-2 right-8 type-hud-label !text-[9px] text-[#D9F2F7] group-hover:text-[#35C4E8]">
                {z.label}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Centered Finale Dive Log Card */}
      {!anyModal && (
        <div className="absolute inset-0 flex items-center justify-center px-5">
          <div className="w-full max-w-2xl chamfer-panel p-6 sm:p-9 text-center pointer-events-auto">
            <p className="type-hud-label text-[#35C4E8] mb-2">
              10 · CHALLENGER DEEP · 10,935 M
            </p>
            <h2 className="type-headline !text-[clamp(2rem,5vw,3.75rem)] mb-3">
              <span className="type-headline-thin">YOU FOUND </span>
              <span className="type-headline-keyword">LIGHT</span>
            </h2>
            <p className="type-body mx-auto text-center mb-6">
              Move your cursor across the abyssal dark behind you to awaken the living floor. Here is what your dive recorded.
            </p>

            {/* Oversized bold stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-y border-[#35C4E8]/25 mb-7">
              <div>
                <span className="type-hud-label !text-[10px] text-[#D9F2F7]/60 block mb-1">
                  Max Depth
                </span>
                <span className="type-stat text-2xl sm:text-3xl text-[#D9F2F7]">
                  {Math.round(maxDepthReached).toLocaleString()}
                  <span className="text-xs text-[#35C4E8] ml-0.5">M</span>
                </span>
              </div>
              <div>
                <span className="type-hud-label !text-[10px] text-[#D9F2F7]/60 block mb-1">
                  Pressure
                </span>
                <span className="type-stat text-2xl sm:text-3xl text-[#D9F2F7]">
                  {physics.pressureMPa.toFixed(0)}
                  <span className="text-xs text-[#35C4E8] ml-0.5">MPa</span>
                </span>
              </div>
              <div>
                <span className="type-hud-label !text-[10px] text-[#D9F2F7]/60 block mb-1">
                  Discovery
                </span>
                <span className="type-stat text-2xl sm:text-3xl text-[#7FE3B0]">
                  {discoveryPct}%
                </span>
              </div>
              <div>
                <span className="type-hud-label !text-[10px] text-[#D9F2F7]/60 block mb-1">
                  Dive Time
                </span>
                <span className="type-stat text-2xl sm:text-3xl text-[#D9F2F7]">
                  {Math.floor(durationSeconds / 60) > 0
                    ? `${Math.floor(durationSeconds / 60)}m ${durationSeconds % 60}s`
                    : `${durationSeconds}s`}
                </span>
              </div>
            </div>

            {/* Primary solid pale SURFACE CTA + full AI journal button */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onQuickAscent}
                className="chamfer-btn px-8 py-3.5 !text-[12px] font-bold tracking-[0.2em] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
                style={{
                  ['--ch-size' as string]: '10px',
                  ['--ch-bg' as string]: '#D9F2F7',
                  ['--ch-border' as string]: '#D9F2F7',
                  color: '#03263F',
                }}
              >
                SURFACE
              </button>

              <button
                type="button"
                onClick={() => setDiveLogOpen(true)}
                className="chamfer-btn px-6 py-3.5 !text-[12px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
                style={{ ['--ch-size' as string]: '10px' }}
              >
                Open Full Dive Log
              </button>
            </div>

            <p className="mt-5 pt-3 border-t border-[#35C4E8]/18 type-hud-label !text-[9px] sm:!text-[10px] tracking-[0.18em] text-[#D9F2F7]/55">
              Made by Ogbologu Chukwueloka David
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
