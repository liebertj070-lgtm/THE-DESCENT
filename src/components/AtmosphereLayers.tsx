import { useEffect, useRef } from 'react';
import { useDiveStore } from '../store/useDiveStore';

type SilhouetteKind = 'fish' | 'ray' | 'jelly' | 'particle';

interface ForeSilhouette {
  kind: SilhouetteKind;
  left: string;
  top: string;
  width: number;
  height: number;
  rotate: number;
  blur: number;
  opacity: number;
  fill: string;
  duration: string;
  delay: string;
  flipX?: boolean;
}

const FOREGROUND_SILHOUETTES: ForeSilhouette[] = [
  {
    kind: 'fish',
    left: '-12%',
    top: '86%',
    width: 280,
    height: 110,
    rotate: 6,
    blur: 24,
    opacity: 0.14,
    fill: '#011321',
    duration: '24s',
    delay: '0s',
  },
  {
    kind: 'ray',
    left: '82%',
    top: '76%',
    width: 300,
    height: 160,
    rotate: -12,
    blur: 26,
    opacity: 0.12,
    fill: '#021827',
    duration: '28s',
    delay: '-5s',
  },
  {
    kind: 'jelly',
    left: '-10%',
    top: '-10%',
    width: 170,
    height: 210,
    rotate: 10,
    blur: 24,
    opacity: 0.1,
    fill: '#042436',
    duration: '30s',
    delay: '-3s',
  },
  {
    kind: 'particle',
    left: '90%',
    top: '6%',
    width: 160,
    height: 110,
    rotate: 16,
    blur: 24,
    opacity: 0.11,
    fill: '#062C40',
    duration: '20s',
    delay: '-7s',
  },
];

function SilhouetteGraphic({ kind, fill }: { kind: SilhouetteKind; fill: string }) {
  if (kind === 'fish') {
    return (
      <svg viewBox="0 0 260 100" className="w-full h-full" fill={fill}>
        <path d="M 8 50 C 42 22, 112 14, 174 34 C 194 40, 210 38, 224 28 L 252 10 L 238 50 L 252 90 L 224 72 C 210 62, 194 60, 174 66 C 112 86, 42 78, 8 50 Z" />
        <path d="M 102 22 C 122 4, 146 6, 158 26 Z" />
        <path d="M 118 74 C 132 90, 148 92, 158 72 Z" />
      </svg>
    );
  }
  if (kind === 'ray') {
    return (
      <svg viewBox="0 0 320 170" className="w-full h-full" fill={fill}>
        <path d="M 18 82 C 58 64, 108 16, 168 12 C 194 10, 206 54, 232 68 C 266 84, 294 84, 316 86 C 288 92, 258 96, 224 106 C 198 114, 190 156, 162 158 C 102 162, 54 102, 18 82 Z" />
        <path d="M 222 86 L 318 118 L 218 98 Z" opacity="0.65" />
      </svg>
    );
  }
  if (kind === 'jelly') {
    return (
      <svg viewBox="0 0 180 230" className="w-full h-full" fill={fill}>
        <path d="M 20 88 C 24 30, 62 12, 90 12 C 118 12, 156 30, 160 88 C 132 100, 48 100, 20 88 Z" />
        <path d="M 48 94 C 42 138, 60 170, 50 218 L 58 218 C 70 168, 54 138, 60 94 Z" opacity="0.72" />
        <path d="M 84 96 C 92 142, 74 176, 86 224 L 95 224 C 84 174, 104 142, 96 96 Z" opacity="0.8" />
        <path d="M 122 94 C 132 136, 114 172, 126 216 L 134 216 C 122 170, 142 136, 134 94 Z" opacity="0.68" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 180 120" className="w-full h-full" fill={fill}>
      <path d="M 22 64 C 14 34, 54 10, 96 18 C 138 24, 168 42, 158 72 C 148 102, 104 112, 66 102 C 38 94, 28 88, 22 64 Z" />
    </svg>
  );
}

export function AtmosphereLayers() {
  const resolvedQuality = useDiveStore((s) => s.resolvedQuality);
  const diveStarted = useDiveStore((s) => s.diveStarted);
  const ventMitigation = useDiveStore((s) => s.ventMitigation);
  const pressureEqualize = useDiveStore((s) => s.pressureEqualize);
  // Quantized threat level (0.0 to 1.0 in steps of 0.1) so React only re-renders on genuine changes
  const isVent = useDiveStore((s) => Math.abs(s.depth - 2550) < 140);
  const threatStrength = useDiveStore((s) => {
    if (s.depth > 6000) {
      return Math.min(0.8, Math.round(((s.depth - 6000) / 4200) * 10) / 10 * 0.8);
    }
    if (Math.abs(s.depth - 2550) < 140) {
      return Math.round((1 - Math.abs(s.depth - 2550) / 140) * 10) / 10;
    }
    return 0;
  });

  const fgParallaxRef = useRef<HTMLDivElement | null>(null);
  const causticsRef = useRef<HTMLDivElement | null>(null);

  // Foreground oversized DOF parallax + shallow caustics opacity (zero React re-renders)
  useEffect(() => {
    if (!diveStarted) return;

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let rafId = 0;

    const onMove = (e: PointerEvent) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 56;
      targetY = (e.clientY / window.innerHeight - 0.5) * 38;
    };

    let lastOp = -1;
    let lastX = -999;
    let lastY = -999;

    const tick = () => {
      curX += (targetX - curX) * 0.065;
      curY += (targetY - curY) * 0.065;
      const moved = Math.abs(curX - lastX) > 0.08 || Math.abs(curY - lastY) > 0.08;
      if (moved) {
        lastX = curX;
        lastY = curY;
        if (fgParallaxRef.current) {
          fgParallaxRef.current.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;
        }
        if (causticsRef.current) {
          causticsRef.current.style.transform = `translate3d(${(curX * 0.32).toFixed(1)}px, ${(curY * 0.25).toFixed(1)}px, 0)`;
        }
      }
      if (causticsRef.current) {
        const curDepth = useDiveStore.getState().depth;
        const curQuality = useDiveStore.getState().resolvedQuality;
        const cOp =
          curQuality === 'low' ? 0 : Math.max(0, Math.min(1, 1 - curDepth / 210)) * 0.42;
        const rounded = cOp > 0.005 ? Math.round(cOp * 100) / 100 : 0;
        if (rounded !== lastOp) {
          lastOp = rounded;
          causticsRef.current.style.opacity = String(rounded);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    rafId = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(rafId);
    };
  }, [diveStarted]);

  if (!diveStarted) return null;

  const ventThreat = isVent ? threatStrength : 0;
  const pressureThreat = !isVent ? threatStrength : 0;

  // Quality guardrail: low cuts foreground DOF entirely, medium reduces silhouette count
  const silhouettes =
    resolvedQuality === 'high'
      ? FOREGROUND_SILHOUETTES
      : resolvedQuality === 'medium'
        ? FOREGROUND_SILHOUETTES.slice(0, 3)
        : [];

  return (
    <div aria-hidden="true" className="fixed inset-0 z-[3] pointer-events-none overflow-hidden select-none">
      {/* Shallow zone additive tileable /assets/descent/caustics.png */}
      <div
        ref={causticsRef}
        className="absolute -inset-12 will-change-transform"
        style={{ opacity: 0 }}
      >
        <div className="caustics-layer-a absolute inset-0" />
        <div className="caustics-layer-b absolute inset-0" />
      </div>

      {/* Threat overlay sweep (/assets/descent/net-mesh.png + heat wash) at vent / extreme pressure */}
      {threatStrength > 0.02 && (
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            opacity:
              ventThreat > pressureThreat
                ? threatStrength * 0.58 * (1 - ventMitigation * 0.88)
                : threatStrength * 0.55 * (1 - pressureEqualize * 0.85),
          }}
        >
          <div className="threat-net-mesh absolute -inset-16" />
          <div
            className="absolute inset-0"
            style={{
              background:
                ventThreat > pressureThreat
                  ? 'radial-gradient(ellipse 80% 65% at 50% 85%, rgba(232, 163, 61, 0.3) 0%, rgba(226, 59, 46, 0.32) 55%, rgba(226, 59, 46, 0.08) 100%)'
                  : 'radial-gradient(ellipse 75% 75% at 50% 50%, rgba(210, 42, 148, 0.14) 0%, rgba(196, 36, 134, 0.36) 72%, rgba(226, 59, 46, 0.3) 100%)',
            }}
          />
        </div>
      )}

      {/* Teal optical brighten response as user drags vent shield slider */}
      {ventThreat > 0.1 && ventMitigation > 0.05 && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: ventThreat * ventMitigation * 0.42,
            background:
              'radial-gradient(ellipse 82% 72% at 50% 55%, rgba(127, 227, 176, 0.24) 0%, rgba(53, 196, 232, 0.18) 55%, rgba(6, 58, 92, 0) 100%)',
          }}
        />
      )}

      {/* Calm deep blue optical recovery when hadal pressure is equalized */}
      {pressureThreat > 0.05 && pressureEqualize > 0.05 && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: pressureEqualize * 0.32,
            background:
              'radial-gradient(ellipse 80% 75% at 50% 50%, rgba(53, 196, 232, 0.22) 0%, rgba(6, 58, 92, 0.18) 65%, rgba(3, 38, 63, 0) 100%)',
          }}
        />
      )}

      {/* Soft foreground parallax silhouettes (GPU-only transform, zero live CSS blur filter over WebGL) */}
      {silhouettes.length > 0 && (
        <div ref={fgParallaxRef} className="absolute -inset-12 will-change-transform">
          {silhouettes.map((item, i) => (
            <div
              key={i}
              className="current-orb-drift absolute will-change-transform"
              style={{
                left: item.left,
                top: item.top,
                width: `${item.width}px`,
                height: `${item.height}px`,
                opacity: item.opacity * 0.72,
                animationDuration: item.duration,
                animationDelay: item.delay,
              }}
            >
              <div
                className="w-full h-full"
                style={{
                  transform: `rotate(${item.rotate}deg)${item.flipX ? ' scaleX(-1)' : ''}`,
                }}
              >
                <SilhouetteGraphic kind={item.kind} fill={item.fill} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
