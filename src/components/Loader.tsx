import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import { useDiveStore } from '../store/useDiveStore';
import { IconWaveform } from './Icons';

interface LoaderProps {
  onBeginDescent: () => void;
}

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+-#';
const LOADER_LABELS = ['CALIBRATING', 'DEPTH', 'PRESSURE', 'SIGNAL'];
const MAJOR_TICKS = [25, 50, 75, 100];

function ScrambleLabel({ target, active, delayMs = 0 }: { target: string; active: boolean; delayMs?: number }) {
  const [text, setText] = useState(target);

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    let intervalId = 0;
    const timeoutId = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        frame += 1;
        const resolvedCount = Math.floor(frame / 2);
        const next = target
          .split('')
          .map((ch, idx) => {
            if (idx < resolvedCount) return ch;
            return SCRAMBLE_GLYPHS[(idx * 7 + frame * 13) % SCRAMBLE_GLYPHS.length];
          })
          .join('');
        setText(next);
        if (resolvedCount >= target.length) {
          setText(target);
          window.clearInterval(intervalId);
        }
      }, 42);
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [active, delayMs, target]);

  return <span>{text}</span>;
}

export function Loader({ onBeginDescent }: LoaderProps) {
  const sceneReady = useDiveStore((s) => s.sceneReady);
  const loadProgress = useDiveStore((s) => s.loadProgress);
  const loadStatus = useDiveStore((s) => s.loadStatus);
  const diveStarted = useDiveStore((s) => s.diveStarted);
  const audioEnabled = useDiveStore((s) => s.audioEnabled);
  const setAudioEnabled = useDiveStore((s) => s.setAudioEnabled);

  // Smooth visual dial progression synced to real scene + asset preload milestones
  const [displayProgress, setDisplayProgress] = useState(0);
  const [loaderDismissed, setLoaderDismissed] = useState(false);
  const [exitingGate, setExitingGate] = useState(false);

  useEffect(() => {
    const target = sceneReady ? 100 : Math.min(97, Math.max(4, loadProgress));
    const interval = window.setInterval(() => {
      setDisplayProgress((prev) => {
        if (prev >= target) {
          if (target === 100) {
            window.clearInterval(interval);
          }
          return target;
        }
        const step = sceneReady ? Math.max(3, Math.ceil((target - prev) * 0.14)) : Math.max(1, Math.ceil((target - prev) * 0.12));
        return Math.min(target, prev + step);
      });
    }, 32);
    return () => window.clearInterval(interval);
  }, [loadProgress, sceneReady]);

  useEffect(() => {
    if (displayProgress >= 100 && sceneReady && !loaderDismissed) {
      const t = window.setTimeout(() => setLoaderDismissed(true), 320);
      return () => window.clearTimeout(t);
    }
  }, [displayProgress, loaderDismissed, sceneReady]);

  if (diveStarted && !exitingGate) return null;

  const toggleSound = () => {
    if (audioEnabled) {
      audioEngine.stop();
      setAudioEnabled(false);
    } else {
      audioEngine.start();
      audioEngine.updateDepth(0);
      setAudioEnabled(true);
    }
  };

  const handleBegin = () => {
    if (exitingGate) return;
    setExitingGate(true);
    onBeginDescent();
    window.setTimeout(() => {
      setExitingGate(false);
    }, 750);
  };

  // Dial SVG geometry
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - displayProgress / 100);

  return (
    <div
      className={`fixed inset-0 z-30 select-none overflow-hidden transition-opacity duration-700 ${
        exitingGate ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
    >
      {/* TITLE GATE (revealed beneath the fading solid deep-blue loader) */}
      <div className="absolute inset-0 bg-[#03263F] overflow-hidden">
        {/* Background plate with slow scale loop */}
        <img
          src="/assets/descent/title-surface.jpg"
          alt="Sunlit Pacific ocean surface"
          className="title-plate-drift absolute inset-0 w-full h-full object-cover opacity-80"
        />
        {/* Deep abyssal navy gradient wash for crisp foreground contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(3, 38, 63, 0.42) 0%, rgba(6, 58, 92, 0.48) 46%, rgba(3, 38, 63, 0.88) 100%)',
          }}
        />
        {/* Constant cinema vignette + grain parity on title gate */}
        <div aria-hidden="true" className="ocean-vignette absolute inset-0 pointer-events-none" />
        <div aria-hidden="true" className="ocean-grain-overlay absolute inset-0 pointer-events-none" />

        {/* Square corner marks */}
        <span aria-hidden="true" className="absolute top-6 left-6 w-3 h-3 border-t border-l border-[#35C4E8]" />
        <span aria-hidden="true" className="absolute top-6 right-6 w-3 h-3 border-t border-r border-[#35C4E8]" />
        <span aria-hidden="true" className="absolute bottom-6 left-6 w-3 h-3 border-b border-l border-[#35C4E8]" />
        <span aria-hidden="true" className="absolute bottom-6 right-6 w-3 h-3 border-b border-r border-[#35C4E8]" />

        <div className="relative z-10 h-full w-full flex flex-col items-center justify-center px-6 text-center">
          {/* Hero display title: "THE" thin/outline + "DESCENT" heavy solid 110–140px mask-reveal */}
          <h1
            className="font-display uppercase tracking-[0.04em] leading-[0.88] flex flex-col items-center mb-6"
            aria-label="THE DESCENT"
          >
            <span
              className={`type-headline-outline text-[clamp(2.4rem,5.2vw,4.25rem)] font-extralight tracking-[0.26em] ${
                loaderDismissed ? 'title-mask-reveal' : 'opacity-0'
              }`}
            >
              THE
            </span>
            <span
              className={`text-[clamp(4.1rem,11.2vw,8.75rem)] font-extrabold text-[#D9F2F7] tracking-[0.03em] ${
                loaderDismissed ? 'title-mask-reveal-delay' : 'opacity-0'
              }`}
            >
              DESCENT
            </span>
          </h1>

          {/* One concise subtitle */}
          <p
            className={`type-body text-center mb-8 transition-opacity duration-700 delay-300 ${
              loaderDismissed ? 'opacity-100' : 'opacity-0'
            }`}
          >
            One unbroken dive from sunlit Pacific swell to the Challenger Deep at 10,935 meters.
          </p>

          {/* Sound-on prompt */}
          <button
            type="button"
            onClick={toggleSound}
            className={`mb-7 inline-flex items-center gap-2.5 type-hud-label transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] px-3 py-1.5 ${
              audioEnabled ? 'text-[#7FE3B0]' : 'text-[#D9F2F7]/80 hover:text-[#35C4E8]'
            } ${loaderDismissed ? 'opacity-100' : 'opacity-0'}`}
          >
            <IconWaveform
              className="w-4 h-4"
              color={audioEnabled ? '#7FE3B0' : '#35C4E8'}
            />
            <span>
              {audioEnabled ? 'Hydrophone audio enabled' : 'Best experienced with sound on · Enable audio'}
            </span>
          </button>

          {/* ONE primary CTA button */}
          <button
            type="button"
            onClick={handleBegin}
            disabled={!loaderDismissed}
            className={`chamfer-btn chamfer-btn-solid px-9 py-3.5 !text-[12px] font-bold tracking-[0.2em] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#03263F] whitespace-nowrap transition-all ${
              loaderDismissed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
            }`}
          >
            BEGIN THE DIVE
          </button>
        </div>

        {/* Title gate small letterspaced creator credit */}
        <p
          className={`absolute bottom-8 left-1/2 -translate-x-1/2 z-10 type-hud-label !text-[9px] sm:!text-[10px] tracking-[0.18em] text-[#D9F2F7]/60 whitespace-nowrap transition-opacity duration-700 delay-500 ${
            loaderDismissed ? 'opacity-100' : 'opacity-0'
          }`}
        >
          Made by Ogbologu Chukwueloka David
        </p>
      </div>

      {/* STAGE 1: Solid deep-blue circular tick-dial loader */}
      <div
        className={`absolute inset-0 bg-[#03263F] flex items-center justify-center transition-opacity duration-700 ${
          loaderDismissed ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
        }`}
        aria-hidden={loaderDismissed}
      >
        {/* Square corner marks */}
        <span aria-hidden="true" className="absolute top-6 left-6 w-3.5 h-3.5 border-t border-l border-[#35C4E8]" />
        <span aria-hidden="true" className="absolute top-6 right-6 w-3.5 h-3.5 border-t border-r border-[#35C4E8]" />
        <span aria-hidden="true" className="absolute bottom-6 left-6 w-3.5 h-3.5 border-b border-l border-[#35C4E8]" />
        <span aria-hidden="true" className="absolute bottom-6 right-6 w-3.5 h-3.5 border-b border-r border-[#35C4E8]" />

        {/* Top-left scramble-decode micro-labels */}
        <div className="absolute top-9 left-10 flex flex-col gap-1.5 text-left">
          {LOADER_LABELS.map((label, idx) => {
            const isActive = displayProgress >= idx * 22;
            const valueText =
              idx === 0
                ? `${displayProgress}%`
                : idx === 1
                  ? '00,000 M'
                  : idx === 2
                    ? '0.10 MPA'
                    : sceneReady
                      ? 'LOCKED'
                      : 'PRELOAD';
            return (
              <div key={label} className="type-hud-label !text-[10px] flex items-center gap-3">
                <span className="text-[#35C4E8] w-24">
                  <ScrambleLabel target={label} active={!loaderDismissed} delayMs={idx * 120} />
                </span>
                <span
                  className={`font-mono-tabular ${
                    isActive ? 'text-[#D9F2F7]/90' : 'text-[#D9F2F7]/35'
                  }`}
                >
                  {valueText}
                </span>
              </div>
            );
          })}
        </div>

        {/* Center circular tick dial (25 / 50 / 75 / 100) */}
        <div className="relative w-[260px] h-[260px] flex items-center justify-center">
          <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90" aria-hidden="true">
            {/* Subtle base track */}
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="rgba(53, 196, 232, 0.16)"
              strokeWidth="1"
            />

            {/* 60 radial ticks */}
            {Array.from({ length: 60 }).map((_, i) => {
              const angle = (i / 60) * Math.PI * 2;
              const isQuarter = i % 15 === 0;
              const inner = isQuarter ? radius - 14 : radius - 7;
              const outer = radius - 2;
              const lit = (i / 60) * 100 <= displayProgress;
              return (
                <line
                  key={i}
                  x1={cx + Math.cos(angle) * inner}
                  y1={cy + Math.sin(angle) * inner}
                  x2={cx + Math.cos(angle) * outer}
                  y2={cy + Math.sin(angle) * outer}
                  stroke={lit ? '#35C4E8' : 'rgba(217, 242, 247, 0.22)'}
                  strokeWidth={isQuarter ? 2 : 1}
                />
              );
            })}

            {/* Progress arc */}
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="#35C4E8"
              strokeWidth="2"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="butt"
              className="transition-[stroke-dashoffset] duration-75"
            />
          </svg>

          {/* 25 / 50 / 75 / 100 radial milestone labels */}
          {MAJOR_TICKS.map((mark) => {
            const angleDeg = (mark / 100) * 360 - 90;
            const rad = (angleDeg * Math.PI) / 180;
            const labelR = radius + 22;
            const x = cx + Math.cos(rad) * labelR;
            const y = cy + Math.sin(rad) * labelR;
            const reached = displayProgress >= mark;
            return (
              <span
                key={mark}
                style={{ left: `${x}px`, top: `${y}px` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 type-hud-label !text-[10px] font-mono-tabular ${
                  reached ? 'text-[#35C4E8]' : 'text-[#D9F2F7]/40'
                }`}
              >
                {mark}
              </span>
            );
          })}

          {/* Center percentage readout */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="type-stat text-5xl text-[#D9F2F7]">
              {displayProgress}
              <span className="text-xl font-medium text-[#35C4E8] ml-0.5">%</span>
            </span>
            <span className="type-hud-label !text-[9px] text-[#D9F2F7]/70 mt-1.5 max-w-[160px] text-center leading-tight tracking-[0.16em]">
              {sceneReady ? 'DEPTH COLUMN' : loadStatus}
            </span>
          </div>
        </div>

        {/* Loader bottom-right creator credit */}
        <p className="absolute bottom-9 right-9 sm:right-10 type-hud-label !text-[9px] sm:!text-[10px] tracking-[0.18em] text-[#D9F2F7]/55 whitespace-nowrap">
          Made by Ogbologu Chukwueloka David
        </p>
      </div>
    </div>
  );
}
