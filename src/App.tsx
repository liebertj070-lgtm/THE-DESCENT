import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { audioEngine } from './audio/AudioEngine';
import { AtmosphereLayers } from './components/AtmosphereLayers';
import { ChallengerFinale } from './components/ChallengerFinale';
import { ControlDock } from './components/ControlDock';
import { DiveHUD } from './components/DiveHUD';
import { DiveLog } from './components/DiveLog';
import { DiveScene } from './components/DiveScene';
import { FieldNoteCard } from './components/FieldNoteCard';
import { Loader } from './components/Loader';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SourcesPanel } from './components/SourcesPanel';
import { StopOverlay } from './components/StopOverlay';
import { WarpTransition } from './components/WarpTransition';
import { ZoneBackdrop } from './components/ZoneBackdrop';
import { ZoneInteractions } from './components/ZoneInteractions';
import {
  CREATURES,
  depthToScrollProgress,
  DIVE_EVENTS,
  OCEAN_ZONES,
  scrollProgressToDepth,
} from './data/descent';
import { FILM_STOPS, findNearestStopIndex } from './data/stops';
import { useDiveStore } from './store/useDiveStore';

function syncSectionQueryParam(index: number) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('section', String(index));
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore history errors in sandboxed frames
  }
}

export default function App() {
  const activeTweenRef = useRef<gsap.core.Tween | null>(null);
  const flightLockRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);
  const [warping, setWarping] = useState(false);

  const setScrollProgress = useDiveStore((s) => s.setScrollProgress);
  const updateFlightTick = useDiveStore((s) => s.updateFlightTick);
  const setSectionIndex = useDiveStore((s) => s.setSectionIndex);
  const setIsTraveling = useDiveStore((s) => s.setIsTraveling);
  const setFlightState = useDiveStore((s) => s.setFlightState);
  const markArrival = useDiveStore((s) => s.markArrival);
  const startDive = useDiveStore((s) => s.startDive);
  const setAscending = useDiveStore((s) => s.setAscending);

  const cancelActiveScrollTween = useCallback(() => {
    if (activeTweenRef.current) {
      activeTweenRef.current.kill();
      activeTweenRef.current = null;
    }
    flightLockRef.current = false;
    setIsTraveling(false);
    setAscending(false);
    setFlightState({ flightProgress: 0, flightSpeedMps: 0 });
  }, [setAscending, setFlightState, setIsTraveling]);

  // Smooth section-locked 3D curved camera flight between stops (strictly 3.1-3.9s, input locked)
  const flyToSection = useCallback(
    (nextIndex: number, customDurationSec?: number) => {
      const stateNow = useDiveStore.getState();
      const clamped = Math.max(0, Math.min(FILM_STOPS.length - 1, nextIndex));
      const fromIndex = stateNow.sectionIndex;
      if (clamped === fromIndex && stateNow.diveStarted && Math.abs(stateNow.depth - FILM_STOPS[clamped].depth) < 1) {
        return;
      }
      const fromDepth = stateNow.depth;
      const stop = FILM_STOPS[clamped];
      const currentProgress = stateNow.scrollProgress;
      const targetProgress = depthToScrollProgress(stop.depth);
      const direction: 1 | -1 = targetProgress >= currentProgress ? 1 : -1;
      const rawDuration = customDurationSec ?? stop.flightDurationSec ?? 3.4;
      const duration = Math.max(3.1, Math.min(3.9, rawDuration));

      cancelActiveScrollTween();
      flightLockRef.current = true;
      setIsTraveling(true);
      setAscending(direction === -1);
      setSectionIndex(clamped);
      setFlightState({
        flightFromIndex: fromIndex,
        flightToIndex: clamped,
        flightProgress: 0,
        flightDirection: direction,
        flightSpeedMps: 0,
      });
      syncSectionQueryParam(clamped);

      if (useDiveStore.getState().audioEnabled) {
        audioEngine.playWhoosh(Math.min(2.6, duration * 0.72));
      }

      const proxy = { t: 0 };
      let prevDepth = fromDepth;
      let prevTime = performance.now();

      activeTweenRef.current = gsap.to(proxy, {
        t: 1,
        duration,
        ease: 'power2.inOut',
        onUpdate: () => {
          const p = currentProgress + (targetProgress - currentProgress) * proxy.t;
          const now = performance.now();
          const dtSec = Math.max((now - prevTime) / 1000, 0.016);
          const dNow = scrollProgressToDepth(p);
          const speed = Math.abs(dNow - prevDepth) / dtSec;
          prevDepth = dNow;
          prevTime = now;
          updateFlightTick(p, proxy.t, speed);
        },
        onComplete: () => {
          activeTweenRef.current = null;
          setScrollProgress(targetProgress);
          setFlightState({
            flightFromIndex: clamped,
            flightToIndex: clamped,
            flightProgress: 1,
            flightSpeedMps: 0,
          });
          flightLockRef.current = false;
          setIsTraveling(false);
          setAscending(false);
          markArrival();
        },
      });
    },
    [
      cancelActiveScrollTween,
      markArrival,
      setAscending,
      setFlightState,
      setIsTraveling,
      setScrollProgress,
      setSectionIndex,
      updateFlightTick,
    ]
  );

  // Hydrate initial ?section=N deep link on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('section');
    if (raw === null) return;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed >= FILM_STOPS.length) return;
    const stop = FILM_STOPS[parsed];
    setSectionIndex(parsed);
    setScrollProgress(depthToScrollProgress(stop.depth));
    if (parsed > 0) {
      startDive();
      markArrival();
    }
  }, [markArrival, setScrollProgress, setSectionIndex, startDive]);

  // Auto-start hydrophone audio on entry; resume cleanly on first user gesture if browser suspends autoplay
  useEffect(() => {
    const ensureAudio = () => {
      const state = useDiveStore.getState();
      if (!state.audioEnabled) return;
      audioEngine.start();
      audioEngine.updateDepth(state.depth);
    };

    ensureAudio();

    const onFirstGesture = () => {
      ensureAudio();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
    };

    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture);
    window.addEventListener('touchstart', onFirstGesture, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
    };
  }, []);

  const handleBeginDescent = useCallback(() => {
    if (flightLockRef.current) return;
    if (useDiveStore.getState().audioEnabled) {
      audioEngine.start();
      audioEngine.updateDepth(useDiveStore.getState().depth);
    }
    setWarping(true);
    startDive();
    flyToSection(1, 3.2);
  }, [flyToSection, startDive]);

  const handleWarpComplete = useCallback(() => {
    setWarping(false);
  }, []);

  const handleJumpToDepth = useCallback(
    (depthMeters: number) => {
      if (flightLockRef.current) return;
      startDive();
      const nearest = findNearestStopIndex(depthMeters);
      flyToSection(nearest, 3.5);
    },
    [flyToSection, startDive]
  );

  const handleQuickAscent = useCallback(() => {
    if (flightLockRef.current) return;
    flyToSection(0, 3.6);
  }, [flyToSection]);

  const stepSection = useCallback(
    (dir: 1 | -1) => {
      const state = useDiveStore.getState();
      if (!state.diveStarted || flightLockRef.current) return;
      if (state.diveLogOpen || state.sourcesOpen || state.shortcutsOpen || state.selectedCreature) return;
      const next = Math.max(0, Math.min(FILM_STOPS.length - 1, state.sectionIndex + dir));
      if (next !== state.sectionIndex) {
        flyToSection(next);
      }
    },
    [flyToSection]
  );

  const handleNextStop = useCallback(() => {
    stepSection(1);
  }, [stepSection]);

  // Section-locked input controller: ONE wheel/swipe/key gesture = ONE section, locked during flight
  useEffect(() => {
    const isInteractiveScrollTarget = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest('.ocean-scroll, input, textarea, select, [role="dialog"]'));
    };

    const onWheel = (e: WheelEvent) => {
      if (isInteractiveScrollTarget(e.target)) return;
      const state = useDiveStore.getState();
      if (!state.diveStarted) return;
      e.preventDefault();
      if (flightLockRef.current) return;
      if (Math.abs(e.deltaY) < 18) return;
      stepSection(e.deltaY > 0 ? 1 : -1);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isInteractiveScrollTarget(e.target)) {
        touchStartYRef.current = null;
        return;
      }
      touchStartYRef.current = e.touches[0]?.clientY ?? null;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (touchStartYRef.current === null) return;
      const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
      const deltaY = touchStartYRef.current - endY;
      touchStartYRef.current = null;
      if (Math.abs(deltaY) < 42) return;
      stepSection(deltaY > 0 ? 1 : -1);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (inInput) return;

      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.code === 'Space') {
        e.preventDefault();
        if (!useDiveStore.getState().diveStarted) {
          handleBeginDescent();
        } else {
          stepSection(1);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        stepSection(-1);
      } else if (e.key.toLowerCase() === 'h') {
        const curr = useDiveStore.getState().hudCollapsed;
        useDiveStore.getState().setHudCollapsed(!curr);
      } else if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        const curr = useDiveStore.getState().shortcutsOpen;
        useDiveStore.getState().setShortcutsOpen(!curr);
      } else if (e.key === 'Escape') {
        cancelActiveScrollTween();
        const s = useDiveStore.getState();
        s.selectCreature(null);
        s.setDiveLogOpen(false);
        s.setSourcesOpen(false);
        s.setShortcutsOpen(false);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cancelActiveScrollTween, handleBeginDescent, stepSection]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#03263F] text-[#D9F2F7]">
      {/* Phase 4: Zone photographic backdrop plates underneath the 3D scene */}
      <ZoneBackdrop />

      {/* 3D WebGL Ocean Viewport */}
      <DiveScene />

      {/* Phase 5: Additive caustics.png, net-mesh.png threat sweep & foreground DOF parallax */}
      <AtmosphereLayers />

      {/* Constant cinema vignette (near-black navy corners, luminous center) */}
      <div
        aria-hidden="true"
        className="ocean-vignette fixed inset-0 z-[5] pointer-events-none"
      />

      {/* Wired film grain overlay (/assets/descent/grain.png) */}
      <div
        aria-hidden="true"
        className="ocean-grain-overlay fixed inset-0 z-[6] pointer-events-none"
      />

      {/* Real semantic HTML text in DOM for SEO, screen readers & copyability */}
      <section className="sr-only" aria-label="Ocean Depth Documentary Script">
        <h1>THE DESCENT — Mariana Trench Ocean Dive</h1>
        {OCEAN_ZONES.map((z) => (
          <article key={z.id}>
            <h2>
              {z.name} ({z.scientificName})
            </h2>
            <p>{z.caption}</p>
            <p>{z.description}</p>
          </article>
        ))}
        <ul>
          {DIVE_EVENTS.map((ev) => (
            <li key={ev.id}>
              {ev.depth}m — {ev.title}: {ev.subtitle}
            </li>
          ))}
        </ul>
        <ul>
          {Object.values(CREATURES).map((c) => (
            <li key={c.id}>
              {c.name} ({c.scientificName}): {c.summary} {c.survivalAdaptation}
            </li>
          ))}
        </ul>
      </section>

      {/* Initial Surface Plunge Loader & Title Gate */}
      <Loader onBeginDescent={handleBeginDescent} />

      {/* Phase 2 Particle-Warp Plunge Transition into Sunlit Zone */}
      <WarpTransition active={warping} durationMs={2500} onComplete={handleWarpComplete} />

      {/* Phase 4 Section-Locked Film Stop Choreography */}
      <StopOverlay onNextStop={handleNextStop} />

      {/* Phase 6: Species Reticles, Quiz Stops, Vent Slider & Pressure Hold */}
      <ZoneInteractions />

      {/* Phase 7: Challenger Deep Bioluminescent Finale & Centered Dive Log */}
      <ChallengerFinale
        onQuickAscent={handleQuickAscent}
        onJumpToDepth={handleJumpToDepth}
      />

      {/* Live Telemetry HUD & Curved Progress Rail */}
      <DiveHUD onJumpToDepth={handleJumpToDepth} />

      {/* Top-Right Chamfered Control Links */}
      <ControlDock
        onQuickAscent={handleQuickAscent}
        onJumpToDepth={handleJumpToDepth}
      />

      {/* Interactive Field Note, Dive Log, Sources & Navigation Shortcuts Guide */}
      <FieldNoteCard />
      <DiveLog />
      <SourcesPanel />
      <ShortcutsModal />
    </main>
  );
}
