import { useEffect, useRef } from 'react';

interface WarpTransitionProps {
  active: boolean;
  durationMs?: number;
  onComplete: () => void;
}

interface StreakParticle {
  angle: number;
  radius: number;
  speed: number;
  length: number;
  width: number;
  color: string;
  alpha: number;
}

const STREAK_COLORS = ['#35C4E8', '#37B6DE', '#D9F2F7', '#1B93C4', '#7FE3B0'];

export function WarpTransition({
  active,
  durationMs = 2500,
  onComplete,
}: WarpTransitionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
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

    const maxR = Math.hypot(w, h) * 0.62;
    const count = 190;
    const particles: StreakParticle[] = Array.from({ length: count }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: Math.random() * maxR * 0.55 + 14,
      speed: 260 + Math.random() * 880,
      length: 34 + Math.random() * 145,
      width: 0.9 + Math.random() * 2.1,
      color: STREAK_COLORS[i % STREAK_COLORS.length],
      alpha: 0.35 + Math.random() * 0.65,
    }));

    let rafId = 0;
    const startTime = performance.now();
    let prevTime = startTime;

    const frame = (now: number) => {
      const elapsed = now - startTime;
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;

      const t = Math.min(1, elapsed / durationMs);
      // Smooth envelope: rapid plunge in, sustained warp cruise, seamless dissolve into sunlit ocean
      const envelope =
        t < 0.18
          ? t / 0.18
          : t > 0.68
            ? Math.max(0, 1 - (t - 0.68) / 0.32)
            : 1;
      const speedFactor = 0.45 + Math.sin(t * Math.PI) * 2.25;

      ctx.clearRect(0, 0, w, h);

      // Zero dark veil — let the live 3D ocean remain 100% visible throughout the plunge

      const cx = w / 2;
      const cy = h / 2;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.radius += p.speed * speedFactor * dt * (0.45 + p.radius / maxR);
        if (p.radius > maxR) {
          p.radius = 12 + Math.random() * 48;
          p.angle = Math.random() * Math.PI * 2;
        }

        const normR = p.radius / maxR;
        const streakLen = p.length * (0.4 + normR * 1.4) * speedFactor * 0.6;
        const rInner = Math.max(6, p.radius - streakLen);

        const x0 = cx + Math.cos(p.angle) * rInner;
        const y0 = cy + Math.sin(p.angle) * rInner;
        const x1 = cx + Math.cos(p.angle) * p.radius;
        const y1 = cy + Math.sin(p.angle) * p.radius;

        const grad = ctx.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, 'rgba(53, 196, 232, 0)');
        grad.addColorStop(1, p.color);

        ctx.globalAlpha = p.alpha * envelope * Math.min(1, normR * 2.2);
        ctx.strokeStyle = grad;
        ctx.lineWidth = p.width * (0.6 + normR * 0.9);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (t < 1) {
        rafId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, w, h);
        onComplete();
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [active, durationMs, onComplete]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-40 w-screen h-screen pointer-events-none"
    />
  );
}
