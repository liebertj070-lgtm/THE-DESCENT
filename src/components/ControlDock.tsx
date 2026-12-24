import { HelpCircle } from 'lucide-react';
import { MAX_DEPTH_METERS, OCEAN_ZONES } from '../data/descent';
import { QualityTier, useDiveStore } from '../store/useDiveStore';
import { IconChevron } from './Icons';

interface ControlDockProps {
  onQuickAscent: () => void;
  onJumpToDepth: (depthMeters: number) => void;
}

export function ControlDock({
  onQuickAscent,
  onJumpToDepth,
}: ControlDockProps) {
  const diveStarted = useDiveStore((s) => s.diveStarted);
  const threatActive = useDiveStore(
    (s) => s.depth > 6000 || Math.abs(s.depth - 2550) < 120
  );
  const canSurface = useDiveStore((s) => s.depth > 12);
  const currentZone = useDiveStore((s) => s.currentZone);
  const qualitySetting = useDiveStore((s) => s.qualitySetting);
  const setQualitySetting = useDiveStore((s) => s.setQualitySetting);
  const hudCollapsed = useDiveStore((s) => s.hudCollapsed);
  const setHudCollapsed = useDiveStore((s) => s.setHudCollapsed);
  const diveLogOpen = useDiveStore((s) => s.diveLogOpen);
  const setDiveLogOpen = useDiveStore((s) => s.setDiveLogOpen);
  const sourcesOpen = useDiveStore((s) => s.sourcesOpen);
  const setSourcesOpen = useDiveStore((s) => s.setSourcesOpen);
  const shortcutsOpen = useDiveStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useDiveStore((s) => s.setShortcutsOpen);

  if (!diveStarted) return null;

  const cycleQuality = () => {
    const order: QualityTier[] = ['auto', 'high', 'medium', 'low'];
    const next = order[(order.indexOf(qualitySetting) + 1) % order.length];
    setQualitySetting(next);
  };

  return (
    <nav
      aria-label="Primary dive controls"
      className="fixed top-[max(1rem,env(safe-area-inset-top,16px))] right-[max(1rem,env(safe-area-inset-right,16px))] sm:top-6 sm:right-7 z-20 flex items-center justify-end gap-1 sm:gap-1.5 xl:gap-2 pointer-events-auto"
    >
      {!hudCollapsed && (
        <>
          <label className="hidden" aria-hidden="true">
            <span className="sr-only">Jump to ocean zone</span>
            <select
              value={currentZone.id}
              onChange={(e) => {
                const z = OCEAN_ZONES.find((zone) => zone.id === e.target.value);
                if (!z) return;
                const targetD =
                  z.id === 'surface'
                    ? 0
                    : z.id === 'challenger'
                      ? MAX_DEPTH_METERS
                      : Math.round((z.minDepth + z.maxDepth) * 0.35);
                onJumpToDepth(targetD);
              }}
            >
              {OCEAN_ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={cycleQuality}
            className="hidden xl:inline-flex chamfer-btn !text-[11px] !tracking-[0.14em] px-3 py-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
            title="Cycle rendering quality tier"
          >
            Q:{qualitySetting}
          </button>

          <button
            type="button"
            onClick={() => setDiveLogOpen(!diveLogOpen)}
            className={`chamfer-btn !text-[10px] sm:!text-[11px] !tracking-[0.1em] sm:!tracking-[0.14em] px-2 sm:px-2.5 xl:px-3 py-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] ${
              diveLogOpen ? 'chamfer-btn-active font-semibold' : ''
            }`}
          >
            Log
          </button>

          <button
            type="button"
            onClick={() => setSourcesOpen(!sourcesOpen)}
            className={`hidden xl:inline-flex chamfer-btn !text-[11px] !tracking-[0.14em] px-3 py-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] ${
              sourcesOpen ? 'chamfer-btn-active font-semibold' : ''
            }`}
          >
            Sources
          </button>

          {canSurface && (
            <button
              type="button"
              onClick={onQuickAscent}
              className="chamfer-btn chamfer-btn-solid !text-[10px] sm:!text-[11px] !tracking-[0.1em] sm:!tracking-[0.14em] px-2 sm:px-2.5 xl:px-3 py-1.5 font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
            >
              Surface
            </button>
          )}
        </>
      )}

      <button
        type="button"
        onClick={() => setShortcutsOpen(!shortcutsOpen)}
        aria-label="Navigation and shortcuts guide"
        className={`chamfer-btn p-1.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8] ${
          shortcutsOpen ? 'chamfer-btn-active font-semibold' : ''
        }`}
        title="Pilot Guide & Shortcuts (?)"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => setHudCollapsed(!hudCollapsed)}
        aria-expanded={!hudCollapsed}
        aria-label={hudCollapsed ? 'Show HUD' : 'Hide HUD'}
        className="chamfer-btn p-1.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
        title="Toggle HUD (H)"
      >
        <IconChevron
          className={`w-3.5 h-3.5 transition-transform ${hudCollapsed ? 'rotate-180' : ''}`}
          color="currentColor"
        />
      </button>
    </nav>
  );
}
