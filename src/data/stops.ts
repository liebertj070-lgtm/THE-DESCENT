import { ZoneId } from './descent';

export interface FilmStop {
  index: number;
  depth: number;
  zoneId: ZoneId;
  plate: string;
  eyebrow: string;
  headlinePrefix: string;
  headlineKeyword: string;
  headlineOutline?: string;
  body: string;
  karaoke?: boolean;
  flightDurationSec?: number;
}

// Each hero creature owns its own dedicated stop depth so no two heroes share a frame.
export const FILM_STOPS: FilmStop[] = [
  {
    index: 0,
    depth: 4,
    zoneId: 'surface',
    plate: '/assets/descent/title-surface.jpg',
    eyebrow: '00 · AIR–SEA INTERFACE · 0–4 M',
    headlinePrefix: 'A THIN SKY',
    headlineKeyword: 'SHATTERS',
    body: 'Sunlight breaks into liquid glass across the swell. Beneath this trembling membrane wait seven vertical miles of ocean. At four meters, the entire horizon bends overhead into Snell’s window.',
    flightDurationSec: 3.1,
  },
  {
    index: 1,
    depth: 46,
    zoneId: 'sunlit',
    plate: '/assets/descent/inset-sea-turtle.jpg',
    eyebrow: '01 · EPIPELAGIC · 46 M',
    headlinePrefix: 'SCARLET TURNS',
    headlineKeyword: 'GHOST',
    headlineOutline: 'FIRST',
    body: 'Seawater drinks warm colors first. By twenty meters, red wavelengths dissolve into jade and steel blue while green sea turtles glide across carbonate ledges under dancing caustic ribbons.',
    flightDurationSec: 3.2,
  },
  {
    index: 2,
    depth: 118,
    zoneId: 'sunlit',
    plate: '/assets/descent/inset-manta.jpg',
    eyebrow: '02 · PELAGIC CURRENT · 118 M',
    headlinePrefix: 'WINGS BENEATH',
    headlineKeyword: 'NOON',
    body: 'Oceanic manta rays bank effortlessly through fading shafts of Pacific light, wide pectoral wings slicing clean arcs across the outer reef current.',
    karaoke: true,
    flightDurationSec: 3.3,
  },
  {
    index: 3,
    depth: 165,
    zoneId: 'sunlit',
    plate: '/assets/descent/inset-whale.jpg',
    eyebrow: '03 · OUTER REEF EDGE · 165 M',
    headlinePrefix: 'CATHEDRAL OF',
    headlineKeyword: 'BONE',
    body: 'Where photosynthesis begins to fail, a humpback whale passes like drifting weather. Fifteen meters of calm mass, its tubercled fins carved to stall silence itself.',
    flightDurationSec: 3.4,
  },
  {
    index: 4,
    depth: 480,
    zoneId: 'twilight',
    plate: '/assets/descent/zone-twilight.jpg',
    eyebrow: '04 · MESOPELAGIC · 480 M',
    headlinePrefix: 'STARLIGHT',
    headlineKeyword: 'RISES',
    headlineOutline: 'AT DUSK',
    body: 'Daylight drops below a whisper. Each night, billions of lanternfish migrate upward from this scattering layer—Earth’s largest living tide—erasing their silhouettes with blue ventral photophores.',
    flightDurationSec: 3.6,
  },
  {
    index: 5,
    depth: 740,
    zoneId: 'twilight',
    plate: '/assets/descent/inset-crown-jelly.jpg',
    eyebrow: '05 · LOWER TWILIGHT · 740 M',
    headlinePrefix: 'BELLS OF',
    headlineKeyword: 'GLASS',
    body: 'A bioluminescent crown jellyfish pulses through ink-blue cold, flashing rotating rings of electric cyan light around its crimson bell in the stillness of the twilight bloom.',
    flightDurationSec: 3.3,
  },
  {
    index: 6,
    depth: 960,
    zoneId: 'twilight',
    plate: '/assets/descent/inset-squid.jpg',
    eyebrow: '06 · TWILIGHT FLOOR · 960 M',
    headlinePrefix: 'SHADOW IN',
    headlineKeyword: 'TRANSIT',
    body: 'Right above the aphotic gate, deep optical sensors resolve a giant squid sweeping horizontally through cold twilight—arms tucked tight behind dinner-plate eyes.',
    flightDurationSec: 3.4,
  },
  {
    index: 7,
    depth: 1450,
    zoneId: 'midnight',
    plate: '/assets/descent/zone-midnight.jpg',
    eyebrow: '07 · BATHYPELAGIC · 1,450 M',
    headlinePrefix: 'NIGHT WITHOUT',
    headlineKeyword: 'MEMORY',
    body: 'No solar photon has ever visited this abyss. A humpback anglerfish cruises the dark carrying a cold bacterial star suspended inches ahead of needle teeth.',
    karaoke: true,
    flightDurationSec: 3.6,
  },
  {
    index: 8,
    depth: 1900,
    zoneId: 'midnight',
    plate: '/assets/descent/inset-vampire-squid.jpg',
    eyebrow: '08 · MIDNIGHT DRIFT · 1,900 M',
    headlinePrefix: 'CLOAK OF',
    headlineKeyword: 'EMBER',
    body: 'Neither true squid nor octopus, the vampire squid glides through oxygen-minimum darkness on paddle fins tipped with luminous sapphire photophores.',
    flightDurationSec: 3.4,
  },
  {
    index: 9,
    depth: 2220,
    zoneId: 'midnight',
    plate: '/assets/descent/inset-siphonophore.jpg',
    eyebrow: '09 · COLONIAL DRIFT · 2,220 M',
    headlinePrefix: 'RIBBON OF',
    headlineKeyword: 'FIRE',
    body: 'A giant siphonophore stretches across perpetual black—dozens of specialized zooids linked into one luminous superorganism breathing in slow helix coils.',
    flightDurationSec: 3.3,
  },
  {
    index: 10,
    depth: 2550,
    zoneId: 'midnight',
    plate: '/assets/descent/inset-hydrothermal-vent.jpg',
    eyebrow: '10 · RIFT VENT FIELD · 2,550 M',
    headlinePrefix: 'IRON SMOKE',
    headlineKeyword: 'BLOOMS',
    body: 'Sulfuric chimneys breathe near 400 °C into freezing silence. Without sun or leaf, chemosynthetic microbes turn poison into harvest for forests of giant crimson tube worms.',
    flightDurationSec: 3.6,
  },
  {
    index: 11,
    depth: 5200,
    zoneId: 'abyssal',
    plate: '/assets/descent/zone-abyssal.jpg',
    eyebrow: '11 · ABYSSAL PLAINS · 5,200 M',
    headlinePrefix: 'WINTER OF',
    headlineKeyword: 'DUST',
    headlineOutline: 'ENDLESS',
    body: 'Across ancient sediment plains, a fallen whale and weathered iron ribs anchor fragile oases of life. Bone-eating Osedax worms dissolve mineral marrow across decades.',
    flightDurationSec: 3.8,
  },
  {
    index: 12,
    depth: 8150,
    zoneId: 'hadal',
    plate: '/assets/descent/zone-hadal.jpg',
    eyebrow: '12 · MARIANA TRENCH · 8,150 M',
    headlinePrefix: 'GRAVITY',
    headlineKeyword: 'FOLDS',
    headlineOutline: 'INWARD',
    body: 'Basalt canyons narrow under eight hundred atmospheres of hydrostatic weight. Stabilized by cellular TMAO molecules, pale hadal snailfish drift near the biochemical frontier of bony life.',
    flightDurationSec: 3.9,
  },
  {
    index: 13,
    depth: 10935,
    zoneId: 'challenger',
    plate: '/assets/descent/zone-challenger.jpg',
    eyebrow: '13 · CHALLENGER DEEP · 10,935 M',
    headlinePrefix: 'THE DARK',
    headlineKeyword: 'ANSWERS',
    body: 'You reached the quietest floor on Earth. Move your cursor across the abyssal silt and watch your own wake ignite living light.',
    flightDurationSec: 3.7,
  },
];

export function findNearestStopIndex(depthMeters: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < FILM_STOPS.length; i++) {
    const dist = Math.abs(FILM_STOPS[i].depth - depthMeters);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}
