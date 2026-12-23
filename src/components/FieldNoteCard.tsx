import { ExternalLink, X } from 'lucide-react';
import { CreatureData } from '../data/descent';
import { useDiveStore } from '../store/useDiveStore';

function getInsetPlate(creature: CreatureData): string {
  if (creature.id === 'manta-ray') return '/assets/descent/inset-manta.jpg';
  if (creature.id === 'humpback-whale' || creature.id === 'whale-fall') {
    return '/assets/descent/inset-whale.jpg';
  }
  if (creature.id === 'giant-squid' || creature.id === 'vampire-squid') {
    return '/assets/descent/inset-squid.jpg';
  }
  switch (creature.zoneId) {
    case 'sunlit':
      return '/assets/descent/zone-sunlit.jpg';
    case 'twilight':
      return '/assets/descent/zone-twilight.jpg';
    case 'midnight':
      return '/assets/descent/zone-midnight.jpg';
    case 'abyssal':
      return '/assets/descent/zone-abyssal.jpg';
    case 'hadal':
      return '/assets/descent/zone-hadal.jpg';
    default:
      return '/assets/descent/zone-challenger.jpg';
  }
}

export function FieldNoteCard() {
  const selectedCreature = useDiveStore((s) => s.selectedCreature);
  const selectCreature = useDiveStore((s) => s.selectCreature);

  if (!selectedCreature) return null;

  const plateSrc = getInsetPlate(selectedCreature);

  return (
    <aside
      aria-label={`Field note for ${selectedCreature.name}`}
      className="fixed top-20 left-4 sm:top-auto sm:bottom-24 sm:left-6 z-25 w-[92vw] max-w-md chamfer-panel overflow-hidden text-[#D9F2F7] pointer-events-auto max-h-[76vh] flex flex-col"
    >
      {/* Inset photographic plate */}
      <div className="relative h-36 w-full shrink-0 overflow-hidden bg-[#03263F]">
        <img
          src={plateSrc}
          alt={selectedCreature.name}
          className="w-full h-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(3, 38, 63, 0.2) 0%, rgba(3, 38, 63, 0.88) 100%)',
          }}
        />
        <div className="absolute top-3 left-4 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#7FE3B0]" aria-hidden="true" />
          <span className="type-hud-label !text-[10px] text-[#D9F2F7]">SIGHTING LOGGED</span>
        </div>
        <button
          type="button"
          onClick={() => selectCreature(null)}
          aria-label="Close field note"
          className="chamfer-btn p-1.5 absolute top-3 right-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
          style={{ ['--ch-size' as string]: '6px' }}
        >
          <X className="w-4 h-4" />
        </button>
        <div className="absolute bottom-2.5 left-4 right-4">
          <h2 className="font-display text-2xl font-light uppercase tracking-[0.04em] text-[#D9F2F7] leading-tight">
            {selectedCreature.name}
          </h2>
          <p className="text-xs text-[#D9F2F7]/75 mt-0.5 flex items-center gap-2">
            <span className="type-latin">{selectedCreature.scientificName}</span>
            <span aria-hidden="true" className="text-[#D9F2F7]/35">
              ·
            </span>
            <span className="font-mono-tabular">~{selectedCreature.depthMeters.toLocaleString()} m</span>
          </p>
        </div>
      </div>

      {/* Card body rendered instantaneously from local data in src/data/descent.ts */}
      <div className="p-4 sm:p-5 overflow-y-auto ocean-scroll">
        <div className="space-y-3 text-[#D9F2F7]/90">
          <p className="type-body !text-[16px]">{selectedCreature.summary}</p>

          <div className="pt-2 border-t border-[#35C4E8]/20 space-y-2.5 text-sm font-light">
            <div>
              <span className="type-hud-label text-[#35C4E8]/85 block mb-0.5">
                Habitat Depth
              </span>
              <span className="text-[#D9F2F7]">{selectedCreature.depthRange}</span>
            </div>

            <div>
              <span className="type-hud-label text-[#35C4E8]/85 block mb-0.5">
                Survival Adaptation
              </span>
              <span className="text-[#D9F2F7]">{selectedCreature.survivalAdaptation}</span>
            </div>

            <div>
              <span className="type-hud-label text-[#7FE3B0] block mb-0.5">
                Observation Note
              </span>
              <span className="text-[#D9F2F7]/90">{selectedCreature.surprisingFact}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-[#35C4E8]/20">
            <span className="type-hud-label text-[#D9F2F7]/55 block mb-1">
              Reference Source
            </span>
            <a
              href={selectedCreature.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-[#35C4E8] hover:text-[#D9F2F7] truncate max-w-full"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="truncate">{selectedCreature.sourceTitle}</span>
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}
