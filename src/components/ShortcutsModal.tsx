import { Compass, Eye, HelpCircle, MousePointer, MoveDown, Volume2, X } from 'lucide-react';
import { useDiveStore } from '../store/useDiveStore';

export function ShortcutsModal() {
  const shortcutsOpen = useDiveStore((s) => s.shortcutsOpen);
  const setShortcutsOpen = useDiveStore((s) => s.setShortcutsOpen);

  if (!shortcutsOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Navigation and Keyboard Shortcuts Guide"
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#010d17]/82 backdrop-blur-sm pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) setShortcutsOpen(false);
      }}
    >
      <div className="w-full max-w-xl chamfer-panel p-6 sm:p-7 text-[#D9F2F7] max-h-[85vh] flex flex-col shadow-[0_0_50px_rgba(3,38,63,0.85)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <p className="type-hud-label text-[#35C4E8] mb-1 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Pilot Manual & Shortcuts</span>
            </p>
            <h2 className="type-headline !text-2xl sm:!text-3xl">
              <span className="type-headline-thin">HOW TO </span>
              <span className="type-headline-keyword">NAVIGATE</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            aria-label="Close shortcuts guide"
            className="chamfer-btn p-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
            style={{ ['--ch-size' as string]: '6px' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="type-body !text-xs sm:!text-[13px] text-[#D9F2F7]/75 mb-4">
          The Descent is a cinematographic voyage through 10,935 meters of Pacific water. Use your keyboard, mouse, or touch gestures to explore.
        </p>

        {/* Shortcuts & Interactions Grid */}
        <div className="overflow-y-auto ocean-scroll space-y-3.5 pr-1 flex-1">
          {/* Navigation Section */}
          <div className="p-3.5 rounded-md bg-[#063A5C]/65 border border-[#35C4E8]/25">
            <div className="flex items-center gap-2 mb-2 text-[#35C4E8]">
              <MoveDown className="w-4 h-4" />
              <h3 className="type-hud-label !text-xs text-[#35C4E8]">Descent & Ascent</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Descend next stop</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  ↓ / Space
                </span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Ascend prev stop</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  ↑ / PgUp
                </span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Smooth scroll</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  Wheel / Swipe
                </span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Direct stop click</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  Depth Rail
                </span>
              </div>
            </div>
          </div>

          {/* Fluid Ocean Wake Physics */}
          <div className="p-3.5 rounded-md bg-[#063A5C]/65 border border-[#35C4E8]/25">
            <div className="flex items-center gap-2 mb-2 text-[#7FE3B0]">
              <MousePointer className="w-4 h-4" />
              <h3 className="type-hud-label !text-xs text-[#7FE3B0]">Fluid Ocean Wake & Cursor</h3>
            </div>
            <div className="space-y-1.5 text-xs text-[#D9F2F7]/80 leading-relaxed">
              <p>
                <strong className="text-[#D9F2F7] font-semibold">Thrash the Water:</strong> Sweep your cursor or drag on touch to generate hydrodynamic water lensing, buoyant micro-bubbles, and responsive hydrophone turbulence audio.
              </p>
              <p>
                <strong className="text-[#D9F2F7] font-semibold">Challenger Deep Awakening:</strong> At 10,935 m, move your cursor across the dark ocean silt to spark living bioluminescent particulate.
              </p>
            </div>
          </div>

          {/* Organisms & Dossiers */}
          <div className="p-3.5 rounded-md bg-[#063A5C]/65 border border-[#35C4E8]/25">
            <div className="flex items-center gap-2 mb-2 text-[#35C4E8]">
              <Eye className="w-4 h-4" />
              <h3 className="type-hud-label !text-xs text-[#35C4E8]">Creature Dossiers & Actions</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Inspect organism</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  Click Hero
                </span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Toggle cinema HUD</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  H
                </span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Close open panels</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  Esc
                </span>
              </div>
              <div className="flex items-center justify-between p-2 rounded bg-[#03263F]/75 border border-[#35C4E8]/15">
                <span className="text-[#D9F2F7]/80">Open this guide</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#35C4E8]/15 text-[#35C4E8] font-bold border border-[#35C4E8]/30">
                  ?
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-[#35C4E8]/20 flex items-center justify-between text-xs">
          <span className="text-[#D9F2F7]/50 font-mono text-[11px]">
            Press <kbd className="text-[#35C4E8] font-bold">[ Esc ]</kbd> to return to dive
          </span>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            className="chamfer-btn chamfer-btn-solid px-4 py-1.5 font-bold tracking-[0.14em] !text-[11px] uppercase cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
            style={{ ['--ch-size' as string]: '6px' }}
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
