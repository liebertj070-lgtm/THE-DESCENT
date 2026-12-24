import React, { useEffect, useMemo, useState } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import {
  CREATURES,
  DIVE_EVENTS,
  getOceanPhysics,
  MAX_DEPTH_METERS,
  OCEAN_ZONES,
  ZoneId,
} from '../data/descent';
import { useDiveStore } from '../store/useDiveStore';
import { IconGlobeReticle } from './Icons';

const TOTAL_CREATURES = Object.keys(CREATURES).length;

const ZONE_COORDINATES: Record<ZoneId, { lat: string; lon: string }> = {
  surface: { lat: '11°22′24″ N', lon: '142°35′30″ E' },
  sunlit: { lat: '11°22′18″ N', lon: '142°35′22″ E' },
  twilight: { lat: '11°21′54″ N', lon: '142°34′48″ E' },
  midnight: { lat: '11°21′12″ N', lon: '142°33′56″ E' },
  abyssal: { lat: '11°20′38″ N', lon: '142°33′14″ E' },
  hadal: { lat: '11°19′44″ N', lon: '142°32′28″ E' },
  challenger: { lat: '11°19′05″ N', lon: '142°31′54″ E' },
};

// Quadratic bezier right-edge curve from bottom (y=360) -> top (y=20)
function pointOnCurve(t: number): { x: number; y: number } {
  const p0 = { x: 26, y: 358 };
  const p1 = { x: 54, y: 189 };
  const p2 = { x: 26, y: 20 };
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

/**
 * Isolated high-frequency telemetry counters.
 * Subscribes to live depth & flight speed so the rest of the HUD (SVG rails, audio controls,
 * discovery panel, headers) never re-renders during 60fps camera transit.
 */
const TelemetryBar = React.memo(function TelemetryBar() {
  const depth = useDiveStore((s) => s.depth);
  const isTraveling = useDiveStore((s) => s.isTraveling);
  const flightDirection = useDiveStore((s) => s.flightDirection);
  const flightSpeedMps = useDiveStore((s) => s.flightSpeedMps);
  const threatActive = useDiveStore((s) => s.depth > 6000 || Math.abs(s.depth - 2550) < 120);
  const extremePressure = useDiveStore((s) => s.depth > 6000);
  const ventThreat = useDiveStore((s) => Math.abs(s.depth - 2550) < 120);

  const physics = useMemo(() => getOceanPhysics(depth), [depth]);

  return (
    <div
      className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom,16px))] sm:bottom-6 left-1/2 -translate-x-1/2 chamfer-panel px-2.5 sm:px-6 py-1.5 sm:py-2 transition-transform ${
        threatActive ? 'chamfer-panel-threat' : ''
      } ${extremePressure ? 'pressure-creak-active' : ''}`}
      style={{ ['--ch-size' as string]: '9px' }}
    >
      <div className="flex items-center gap-2 sm:gap-7 whitespace-nowrap">
        <div className="text-center">
          <span
            className={`type-hud-label !text-[8px] sm:!text-[10px] block transition-colors ${
              threatActive
                ? 'text-[#E23B2E]'
                : isTraveling
                  ? 'text-[#35C4E8]'
                  : 'text-[#D9F2F7]/60'
            }`}
          >
            {isTraveling
              ? `${flightDirection === -1 ? '▲' : '▼'} ${Math.max(1, Math.round(flightSpeedMps))} M/S`
              : 'Depth'}
          </span>
          <span
            className={`type-stat text-[13px] sm:text-2xl leading-none transition-colors ${
              isTraveling ? 'text-[#35C4E8]' : 'text-[#D9F2F7]'
            }`}
          >
            {Math.round(depth).toLocaleString()}
            <span className="text-[9px] sm:text-[11px] font-medium text-[#35C4E8] ml-0.5">M</span>
          </span>
        </div>

        <div
          className={`h-5 sm:h-7 w-px ${
            threatActive ? 'bg-[#E23B2E]/40' : 'bg-[#35C4E8]/25'
          }`}
        />

        <div className="text-center">
          <span className="type-hud-label !text-[8px] sm:!text-[10px] text-[#D9F2F7]/60 block">
            Temp
          </span>
          <span
            className={`type-stat text-[13px] sm:text-xl leading-none ${
              ventThreat ? 'text-[#E8A33D]' : 'text-[#D9F2F7]'
            }`}
          >
            {physics.tempC.toFixed(1)}°C
          </span>
        </div>

        <div
          className={`h-5 sm:h-7 w-px ${
            threatActive ? 'bg-[#E23B2E]/40' : 'bg-[#35C4E8]/25'
          }`}
        />

        <div className="text-center">
          <span
            className={`type-hud-label !text-[8px] sm:!text-[10px] block ${
              threatActive ? 'text-[#E23B2E]' : 'text-[#D9F2F7]/60'
            }`}
          >
            Press
            <span className="hidden sm:inline">ure</span>
          </span>
          <span className="type-stat text-[13px] sm:text-xl text-[#D9F2F7] leading-none">
            {physics.pressureMPa.toFixed(1)}
            <span className="text-[8px] sm:text-[10px] font-medium text-[#35C4E8] ml-0.5">MPa</span>
          </span>
        </div>
      </div>
    </div>
  );
});

/**
 * Isolated curved depth progress rail with animated indicator marker.
 */
const CurvedProgressRail = React.memo(function CurvedProgressRail({
  onJumpToDepth,
}: {
  onJumpToDepth: (depthMeters: number) => void;
}) {
  const scrollProgress = useDiveStore((s) => s.scrollProgress);
  const currentZoneId = useDiveStore((s) => s.currentZone.id);
  const threatActive = useDiveStore((s) => s.depth > 6000 || Math.abs(s.depth - 2550) < 120);

  const railT = Math.max(0, Math.min(1, scrollProgress));
  const markerPt = pointOnCurve(railT);

  return (
    <nav
      aria-label="Ocean depth progress rail"
      className="flex flex-col items-center fixed right-1.5 sm:right-4 top-1/2 -translate-y-1/2 pointer-events-auto"
    >
      <div className="relative w-10 h-[220px] sm:w-14 sm:h-[320px] md:w-16 md:h-[360px] max-h-[48vh]">
        <svg
          viewBox="0 0 64 380"
          className="w-full h-full overflow-visible"
          aria-hidden="true"
        >
          {/* Curved dotted rail */}
          <path
            d="M 26 358 Q 54 189 26 20"
            fill="none"
            stroke={threatActive ? 'rgba(226, 59, 46, 0.42)' : 'rgba(53, 196, 232, 0.38)'}
            strokeWidth="1.5"
            strokeDasharray="2 6"
          />
          {/* Terminal cyan dot at TOP end */}
          <circle
            cx="26"
            cy="20"
            r="4"
            fill={threatActive ? '#E23B2E' : '#35C4E8'}
          />
          <circle
            cx="26"
            cy="20"
            r="8"
            fill="none"
            stroke={threatActive ? 'rgba(226, 59, 46, 0.4)' : 'rgba(53, 196, 232, 0.38)'}
            strokeWidth="1"
          />
          {/* Start tick at bottom */}
          <circle
            cx="26"
            cy="358"
            r="2.4"
            fill="rgba(217, 242, 247, 0.52)"
          />

          {/* Moving triangle marker sliding bottom -> top */}
          <g
            transform={`translate(${markerPt.x}, ${markerPt.y})`}
            className="transition-transform duration-150"
          >
            <polygon
              points="-12,0 -3,-5 -3,5"
              fill={threatActive ? '#E23B2E' : '#35C4E8'}
            />
            <circle
              cx="0"
              cy="0"
              r="2.6"
              fill="#D9F2F7"
            />
          </g>
        </svg>

        {/* Interactive zone markers placed along the curved rail using percentage coordinates */}
        {OCEAN_ZONES.map((zone, idx) => {
          const t = idx / (OCEAN_ZONES.length - 1);
          const pt = pointOnCurve(t);
          const active = currentZoneId === zone.id;
          const targetD =
            zone.id === 'surface'
              ? 0
              : zone.id === 'challenger'
                ? MAX_DEPTH_METERS
                : Math.round((zone.minDepth + zone.maxDepth) * 0.35);
          return (
            <button
              key={zone.id}
              type="button"
              onClick={() => onJumpToDepth(targetD)}
              title={`${zone.name} (${zone.minDepth.toLocaleString()} m)`}
              aria-label={`Jump to ${zone.name}`}
              style={{
                left: `${(pt.x / 64) * 100}%`,
                top: `${(pt.y / 380) * 100}%`,
              }}
              className="group absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] rounded-full"
            >
              <span
                className={`block rounded-full transition-all ${
                  active
                    ? 'w-1.5 h-1.5 sm:w-2 sm:h-2 bg-[#D9F2F7]'
                    : 'w-1 h-1 bg-[#35C4E8]/45 group-hover:w-2 group-hover:h-2 group-hover:bg-[#35C4E8]'
                }`}
              />
              <span className="hidden md:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-6 top-1/2 -translate-y-1/2 px-2 py-1 chamfer-panel whitespace-nowrap type-hud-label !text-[10px] text-[#D9F2F7]">
                {zone.name} · {zone.minDepth.toLocaleString()}m
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});

/**
 * Isolated active dive event micro-tag updating only when depth crosses 25m increments.
 */
const ActiveEventMicroTag = React.memo(function ActiveEventMicroTag() {
  const depthQuantized = useDiveStore((s) => Math.round(s.depth / 25) * 25);
  const activeEvent = useMemo(() => {
    let best = DIVE_EVENTS[0];
    let bestDist = Infinity;
    for (const ev of DIVE_EVENTS) {
      const weight = ev.depth > 1000 ? 150 : ev.depth > 200 ? 55 : 18;
      const normDist = Math.abs(ev.depth - depthQuantized) / weight;
      if (normDist < bestDist) {
        bestDist = normDist;
        best = ev;
      }
    }
    return bestDist < 1.35 ? best : null;
  }, [depthQuantized]);

  if (!activeEvent) return null;
  return (
    <div className="hidden lg:block fixed top-[74px] left-7 max-w-xs pointer-events-none">
      <p className="type-hud-label !text-[10px] text-[#35C4E8]/85">
        {activeEvent.title}
      </p>
    </div>
  );
});

interface DiveHUDProps {
  onJumpToDepth: (depthMeters: number) => void;
}

export function DiveHUD({ onJumpToDepth }: DiveHUDProps) {
  const diveStarted = useDiveStore((s) => s.diveStarted);
  const currentZone = useDiveStore((s) => s.currentZone);
  const audioEnabled = useDiveStore((s) => s.audioEnabled);
  const setAudioEnabled = useDiveStore((s) => s.setAudioEnabled);
  const hudCollapsed = useDiveStore((s) => s.hudCollapsed);
  const visitedCreatures = useDiveStore((s) => s.visitedCreatures);
  const lastSightingTime = useDiveStore((s) => s.lastSightingTime);
  const hoveredCreatureId = useDiveStore((s) => s.hoveredCreatureId);
  const selectedCreature = useDiveStore((s) => s.selectedCreature);
  const diveLogOpen = useDiveStore((s) => s.diveLogOpen);
  const sourcesOpen = useDiveStore((s) => s.sourcesOpen);
  const threatActive = useDiveStore((s) => s.depth > 6000 || Math.abs(s.depth - 2550) < 120);

  const [mintFlash, setMintFlash] = useState(false);

  useEffect(() => {
    if (lastSightingTime <= 0) return;
    setMintFlash(true);
    if (useDiveStore.getState().audioEnabled) {
      audioEngine.playDing();
    }
    const timer = window.setTimeout(() => setMintFlash(false), 950);
    return () => window.clearTimeout(timer);
  }, [lastSightingTime]);

  const hoveredCreature = hoveredCreatureId ? CREATURES[hoveredCreatureId] : null;
  const anyPanelOpen = Boolean(selectedCreature || diveLogOpen || sourcesOpen);

  const discoveryPct = Math.min(
    100,
    Math.round((visitedCreatures.length / TOTAL_CREATURES) * 100)
  );
  const coords = ZONE_COORDINATES[currentZone.id];

  if (!diveStarted) return null;

  const toggleAudio = () => {
    if (audioEnabled) {
      audioEngine.stop();
      setAudioEnabled(false);
    } else {
      audioEngine.start();
      audioEngine.updateDepth(useDiveStore.getState().depth);
      setAudioEnabled(true);
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Danger-only threat red vignette wash (extreme hadal pressure or hydrothermal vent) */}
      {threatActive && (
        <div
          aria-hidden="true"
          className="ocean-threat-wash fixed inset-0 pointer-events-none transition-opacity duration-500"
        />
      )}

      {/* Screen-reader live region announcing zone changes */}
      <div className="sr-only" aria-live="polite">
        {currentZone.name}. {currentZone.caption}
      </div>

      {/* TOP-LEFT: Wordmark + subtle active zone tag */}
      <div className="fixed top-[max(1rem,env(safe-area-inset-top,16px))] left-[max(1rem,env(safe-area-inset-left,16px))] sm:top-6 sm:left-7 flex flex-col gap-0.5 sm:gap-1 max-w-[40vw] sm:max-w-none">
        <div className="flex items-baseline gap-1 sm:gap-1.5 font-display uppercase tracking-[0.12em] sm:tracking-[0.14em] leading-none whitespace-nowrap">
          <span className="text-[13px] sm:text-lg font-extralight text-[#D9F2F7]/85">THE</span>
          <span
            className={`text-[13px] sm:text-lg font-bold tracking-[0.08em] sm:tracking-[0.1em] ${
              threatActive ? 'text-[#E23B2E]' : 'text-[#35C4E8]'
            }`}
          >
            DESCENT
          </span>
        </div>
        {!hudCollapsed && (
          <div className="type-hud-label !text-[9px] sm:!text-[10px] flex items-center gap-1.5 sm:gap-2 truncate">
            <span className={threatActive ? 'text-[#E23B2E]' : 'text-[#35C4E8]'}>
              {currentZone.name}
            </span>
          </div>
        )}
      </div>

      {/* TOP-CENTER: Coordinates readout (lat/long, changes per zone) */}
      {!hudCollapsed && (
        <div
          className={`flex fixed top-[54px] md:top-6 left-1/2 -translate-x-1/2 items-center gap-2 sm:gap-2.5 px-3 sm:px-4 py-1 sm:py-1.5 chamfer-panel max-w-[90vw] ${
            threatActive ? 'chamfer-panel-threat' : ''
          }`}
          style={{ ['--ch-size' as string]: '8px' }}
        >
          <IconGlobeReticle
            className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0"
            color={threatActive ? '#E23B2E' : '#35C4E8'}
          />
          <span className="type-hud-label !text-[9px] sm:!text-[10px] font-mono-tabular text-[#D9F2F7] whitespace-nowrap">
            {coords.lat}
          </span>
          <span aria-hidden="true" className="text-[#35C4E8]/45 text-[9px] sm:text-[10px]">
            /
          </span>
          <span className="type-hud-label !text-[9px] sm:!text-[10px] font-mono-tabular text-[#D9F2F7]/85 whitespace-nowrap">
            {coords.lon}
          </span>
        </div>
      )}

      {/* Diegetic hover inspection cue for clickable 3D organisms */}
      {hoveredCreature && !anyPanelOpen && (
        <div
          className="fixed top-[88px] md:top-[76px] right-4 sm:right-7 px-3.5 py-2 chamfer-panel"
          style={{ ['--ch-size' as string]: '8px' }}
        >
          <span className="type-hud-label text-[#D9F2F7] font-semibold">
            {hoveredCreature.name}
          </span>
          <span aria-hidden="true" className="text-[#D9F2F7]/40 mx-1.5">
            ·
          </span>
          <span className="type-latin text-xs">{hoveredCreature.scientificName}</span>
        </div>
      )}

      {/* RIGHT EDGE: Isolated curved dotted progress rail */}
      {!hudCollapsed && <CurvedProgressRail onJumpToDepth={onJumpToDepth} />}

      {/* Active dive event micro-tag */}
      {!hudCollapsed && <ActiveEventMicroTag />}

      {/* BOTTOM-LEFT: Audio toggle with animated equalizer bars */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom,16px))] left-[max(0.75rem,env(safe-area-inset-left,12px))] sm:bottom-6 sm:left-7 pointer-events-auto">
        <button
          type="button"
          onClick={toggleAudio}
          aria-pressed={audioEnabled}
          aria-label={audioEnabled ? 'Mute hydrophone audio' : 'Enable hydrophone audio'}
          className={`chamfer-btn px-2.5 sm:px-3.5 py-2 sm:py-2.5 flex items-center gap-2 sm:gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] ${
            threatActive ? 'chamfer-btn-threat' : ''
          }`}
        >
          <span className="flex items-end gap-[2px] sm:gap-[2.5px] h-3.5 w-3.5 sm:w-4" aria-hidden="true">
            <span
              className={`eq-bar w-[2px] sm:w-[2.5px] h-full ${
                audioEnabled ? 'eq-bar-live-1 bg-[#35C4E8]' : 'eq-bar-muted bg-[#D9F2F7]/50'
              }`}
            />
            <span
              className={`eq-bar w-[2px] sm:w-[2.5px] h-full ${
                audioEnabled ? 'eq-bar-live-2 bg-[#35C4E8]' : 'eq-bar-muted bg-[#D9F2F7]/50'
              }`}
            />
            <span
              className={`eq-bar w-[2px] sm:w-[2.5px] h-full ${
                audioEnabled ? 'eq-bar-live-3 bg-[#7FE3B0]' : 'eq-bar-muted bg-[#D9F2F7]/50'
              }`}
            />
            <span
              className={`eq-bar w-[2px] sm:w-[2.5px] h-full ${
                audioEnabled ? 'eq-bar-live-4 bg-[#35C4E8]' : 'eq-bar-muted bg-[#D9F2F7]/50'
              }`}
            />
          </span>
          <span className="hidden md:inline">{audioEnabled ? 'Sound On' : 'Sound Off'}</span>
        </button>
      </div>

      {/* BOTTOM-CENTER: Isolated depth / temp / pressure telemetry */}
      {!hudCollapsed && <TelemetryBar />}

      {/* BOTTOM-RIGHT: Discovery % (global collectible counter from sightings) */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom,16px))] right-[max(0.75rem,env(safe-area-inset-right,12px))] sm:bottom-6 sm:right-7">
        <div
          className={`chamfer-panel px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-right transition-colors ${
            mintFlash
              ? 'mint-flash-active'
              : threatActive
                ? 'chamfer-panel-threat'
                : ''
          }`}
          style={
            mintFlash
              ? {
                  ['--ch-size' as string]: '8px',
                  ['--ch-border' as string]: '#7FE3B0',
                  ['--ch-bg' as string]: 'rgba(12, 62, 58, 0.92)',
                }
              : { ['--ch-size' as string]: '8px' }
          }
        >
          <span
            className={`type-hud-label !text-[8px] sm:!text-[9px] block ${
              mintFlash ? 'text-[#7FE3B0]' : 'text-[#D9F2F7]/60'
            }`}
          >
            {mintFlash ? (
              'Logged!'
            ) : (
              <>
                <span className="sm:hidden">Disc</span>
                <span className="hidden sm:inline">Discovery</span>
              </>
            )}
          </span>
          <div className="flex items-baseline justify-end gap-1 sm:gap-1.5 leading-none mt-0.5">
            <span className="type-stat text-[14px] sm:text-2xl text-[#7FE3B0]">
              {discoveryPct}%
            </span>
            <span className="type-hud-label !text-[9px] font-mono-tabular text-[#D9F2F7]/55 hidden sm:inline">
              {visitedCreatures.length}/{TOTAL_CREATURES}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
