import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { CREATURES, getOceanPhysics } from '../data/descent';
import { useDiveStore } from '../store/useDiveStore';

export function DiveLog() {
  const diveLogOpen = useDiveStore((s) => s.diveLogOpen);
  const setDiveLogOpen = useDiveStore((s) => s.setDiveLogOpen);
  const maxDepthReached = useDiveStore((s) => s.maxDepthReached);
  const diveStartTime = useDiveStore((s) => s.diveStartTime);
  const visitedCreatures = useDiveStore((s) => s.visitedCreatures);

  const [journalEntry, setJournalEntry] = useState('');
  const [loading, setLoading] = useState(false);

  const durationSeconds = diveStartTime
    ? Math.max(1, Math.round((Date.now() - diveStartTime) / 1000))
    : 45;

  const visitedNames = visitedCreatures
    .map((id) => CREATURES[id]?.name)
    .filter((v): v is string => Boolean(v));

  useEffect(() => {
    if (!diveLogOpen) return;
    let cancelled = false;
    setLoading(true);

    fetch('/api/dive-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        maxDepth: Math.round(maxDepthReached),
        durationSeconds,
        visitedCreatures: visitedNames,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Fallback');
        const data = (await res.json()) as { entry?: string };
        if (!cancelled && data.entry) {
          setJournalEntry(data.entry);
        } else if (!cancelled) {
          throw new Error('Empty');
        }
      })
      .catch(() => {
        if (cancelled) return;
        const physics = getOceanPhysics(maxDepthReached);
        const specimens =
          visitedNames.length > 0
            ? `Key biological and geological observations logged: ${visitedNames.join(', ')}.`
            : 'The descent proceeded quietly through the open pelagic water column.';
        setJournalEntry(
          `Expedition telemetry confirms a maximum depth of ${Math.round(maxDepthReached).toLocaleString()} meters (${physics.zone.name}), where hydrostatic pressure reached ${physics.pressureMPa.toFixed(1)} MPa (${Math.round(physics.pressureAtm)} atm) at ${physics.tempC.toFixed(1)} °C. Over ${durationSeconds} seconds of immersion, sunlight gave way completely to marine snow and living cold bioluminescence. ${specimens}`
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diveLogOpen]);

  if (!diveLogOpen) return null;

  const physics = getOceanPhysics(maxDepthReached);

  const downloadShareCard = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 0, 675);
    grad.addColorStop(0, '#0B5A86');
    grad.addColorStop(0.48, '#063A5C');
    grad.addColorStop(1, '#03263F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 675);

    // Subtle depth contour lines
    ctx.strokeStyle = 'rgba(53, 196, 232, 0.32)';
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 36, 1128, 603);

    ctx.fillStyle = '#35C4E8';
    ctx.font = '500 16px Barlow, sans-serif';
    ctx.fillText('THE DESCENT · MARIANA TRENCH EXPEDITION LOG', 72, 92);

    ctx.fillStyle = '#D9F2F7';
    ctx.font = '700 68px Barlow, sans-serif';
    ctx.fillText(`${Math.round(maxDepthReached).toLocaleString()} m REACHED`, 72, 174);

    ctx.fillStyle = 'rgba(217, 242, 247, 0.85)';
    ctx.font = '400 20px Barlow, sans-serif';
    ctx.fillText(
      `Zone: ${physics.zone.name}  |  Pressure: ${physics.pressureMPa.toFixed(1)} MPa  |  Time: ${durationSeconds}s`,
      72,
      228
    );

    // Wrap journal text
    ctx.fillStyle = 'rgba(217, 242, 247, 0.92)';
    ctx.font = '300 24px Barlow, sans-serif';
    const words = journalEntry.split(' ');
    let line = '';
    let y = 305;
    for (const w of words) {
      const test = line + w + ' ';
      if (ctx.measureText(test).width > 1040) {
        ctx.fillText(line.trim(), 72, y);
        line = w + ' ';
        y += 36;
      } else {
        line = test;
      }
    }
    if (line.trim()) ctx.fillText(line.trim(), 72, y);

    ctx.fillStyle = '#7FE3B0';
    ctx.font = '500 16px Barlow, sans-serif';
    ctx.fillText(
      `Encounters logged: ${visitedNames.length ? visitedNames.join(' · ') : 'Open water column'}`,
      72,
      580
    );

    ctx.fillStyle = 'rgba(217, 242, 247, 0.55)';
    ctx.font = '500 12px Barlow, sans-serif';
    ctx.fillText('MADE BY OGBOLOGU CHUKWUELOKA DAVID', 72, 612);

    const link = document.createElement('a');
    link.download = `the-descent-${Math.round(maxDepthReached)}m.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#010d17]/78 pointer-events-auto">
      <div className="w-full max-w-xl chamfer-panel p-6 text-[#D9F2F7]">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <p className="type-hud-label text-[#35C4E8] mb-1">
              Expedition Summary
            </p>
            <h2 className="type-headline !text-3xl sm:!text-4xl">
              <span className="type-headline-thin">YOUR DIVE </span>
              <span className="type-headline-keyword">LOG</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setDiveLogOpen(false)}
            aria-label="Close dive log"
            className="chamfer-btn p-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
            style={{ ['--ch-size' as string]: '6px' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-[#35C4E8]/22 mb-4">
          <div>
            <span className="type-hud-label text-[#D9F2F7]/60 block">Max Depth</span>
            <span className="type-stat text-2xl text-[#D9F2F7]">
              {Math.round(maxDepthReached).toLocaleString()} m
            </span>
          </div>
          <div>
            <span className="type-hud-label text-[#D9F2F7]/60 block">Max Pressure</span>
            <span className="type-stat text-2xl text-[#D9F2F7]">
              {physics.pressureMPa.toFixed(1)} MPa
            </span>
          </div>
          <div>
            <span className="type-hud-label text-[#D9F2F7]/60 block">Duration</span>
            <span className="type-stat text-2xl text-[#D9F2F7]">{durationSeconds}s</span>
          </div>
          <div>
            <span className="type-hud-label text-[#D9F2F7]/60 block">Sightings</span>
            <span className="type-stat text-2xl text-[#7FE3B0]">{visitedNames.length}</span>
          </div>
        </div>

        {loading ? (
          <p className="py-6 type-hud-label text-[#35C4E8] font-mono-tabular">
            Compiling scientific dive entry...
          </p>
        ) : (
          <p className="type-body mb-5">
            {journalEntry}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#35C4E8]/22">
          <span className="type-hud-label text-[#D9F2F7]/65">
            Deepest zone: <strong className="text-[#35C4E8] font-semibold">{physics.zone.name}</strong>
          </span>
          <button
            type="button"
            onClick={downloadShareCard}
            disabled={loading}
            className="chamfer-btn chamfer-btn-solid px-4 py-2 font-semibold flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35C4E8]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Shareable Card</span>
          </button>
        </div>

        <p className="mt-4 pt-3 border-t border-[#35C4E8]/15 text-center type-hud-label !text-[9px] sm:!text-[10px] tracking-[0.18em] text-[#D9F2F7]/50">
          Made by Ogbologu Chukwueloka David
        </p>
      </div>
    </div>
  );
}
