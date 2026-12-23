import { ExternalLink, X } from 'lucide-react';
import { VERIFIED_SOURCES } from '../data/descent';
import { useDiveStore } from '../store/useDiveStore';

export function SourcesPanel() {
  const sourcesOpen = useDiveStore((s) => s.sourcesOpen);
  const setSourcesOpen = useDiveStore((s) => s.setSourcesOpen);

  if (!sourcesOpen) return null;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#010d17]/78 pointer-events-auto">
      <div className="w-full max-w-xl chamfer-panel p-6 text-[#D9F2F7] max-h-[82vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <p className="type-hud-label text-[#35C4E8] mb-1">
              Oceanographic Verification
            </p>
            <h2 className="type-headline !text-3xl sm:!text-4xl">
              <span className="type-headline-thin">SOURCES & </span>
              <span className="type-headline-keyword">RECORDS</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSourcesOpen(false)}
            aria-label="Close sources panel"
            className="chamfer-btn p-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
            style={{ ['--ch-size' as string]: '6px' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="type-body !text-[15px] mb-4">
          All zone depths, hydrostatic pressures, temperatures, light attenuation curves, and
          species records are sourced locally from public oceanographic institutions.
        </p>

        <div className="overflow-y-auto ocean-scroll space-y-3 pr-1">
          {VERIFIED_SOURCES.map((src) => (
            <div key={src.id} className="p-3.5 rounded-md bg-[#063A5C]/65 border border-[#35C4E8]/22">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-medium text-[#D9F2F7]">{src.title}</h3>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="type-hud-label text-[#35C4E8] hover:text-[#D9F2F7] inline-flex items-center gap-1 shrink-0"
                >
                  <span>Visit</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="text-xs text-[#35C4E8]/80 mt-0.5">{src.organization}</p>
              <p className="text-xs font-light text-[#D9F2F7]/80 mt-1.5">{src.factScope}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
