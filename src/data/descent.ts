export type ZoneId =
  | 'surface'
  | 'sunlit'
  | 'twilight'
  | 'midnight'
  | 'abyssal'
  | 'hadal'
  | 'challenger';

export interface OceanZone {
  id: ZoneId;
  name: string;
  scientificName: string;
  minDepth: number;
  maxDepth: number;
  caption: string;
  description: string;
  ambientHex: string;
  fogHex: string;
  fogDensity: number;
}

export interface DiveEvent {
  id: string;
  depth: number;
  title: string;
  subtitle: string;
  zoneId: ZoneId;
  kind: 'hero' | 'medium' | 'ambient' | 'caption';
}

export interface SourceReference {
  id: string;
  title: string;
  organization: string;
  url: string;
  factScope: string;
}

export interface CreatureData {
  id: string;
  name: string;
  scientificName: string;
  zoneId: ZoneId;
  depthMeters: number;
  depthRange: string;
  reactionToLight: 'indifferent' | 'attracted' | 'flee' | 'bioluminescent_off';
  summary: string;
  survivalAdaptation: string;
  surprisingFact: string;
  sourceTitle: string;
  sourceUrl: string;
}

export const MAX_DEPTH_METERS = 10935;

export const OCEAN_ZONES: OceanZone[] = [
  {
    id: 'surface',
    name: 'The Surface',
    scientificName: 'Air–Sea Interface',
    minDepth: 0,
    maxDepth: 2,
    caption: 'Warm wind, blinding glare, and the thin skin of the sea.',
    description: 'Sunlit waves conceal seven vertical miles of darkness below.',
    ambientHex: '#18a4c4',
    fogHex: '#0b688a',
    fogDensity: 0.008,
  },
  {
    id: 'sunlit',
    name: 'Sunlit Zone',
    scientificName: 'Epipelagic (0–200 m)',
    minDepth: 2,
    maxDepth: 200,
    caption: 'Red vanishes first. Life dances inside shattered light.',
    description:
      'Enough sunlight penetrates here to power photosynthesis across the ocean food web.',
    ambientHex: '#0d7aa3',
    fogHex: '#064a6e',
    fogDensity: 0.015,
  },
  {
    id: 'twilight',
    name: 'Twilight Zone',
    scientificName: 'Mesopelagic (200–1,000 m)',
    minDepth: 200,
    maxDepth: 1000,
    caption: 'The blue turns to ink. Living sparks replace the sun.',
    description:
      'Sunlight fades past photosynthesis; temperature drops steeply across the thermocline.',
    ambientHex: '#062647',
    fogHex: '#031329',
    fogDensity: 0.022,
  },
  {
    id: 'midnight',
    name: 'Midnight Zone',
    scientificName: 'Bathypelagic (1,000–4,000 m)',
    minDepth: 1000,
    maxDepth: 4000,
    caption: 'No daylight has ever touched this water. Only our beam.',
    description:
      'Perpetual night. Every predator carries its own cold chemical lantern or hunts by vibration.',
    ambientHex: '#020712',
    fogHex: '#01040b',
    fogDensity: 0.028,
  },
  {
    id: 'abyssal',
    name: 'Abyssal Zone',
    scientificName: 'Abyssopelagic (4,000–6,000 m)',
    minDepth: 4000,
    maxDepth: 6000,
    caption: 'Endless snow falls through freezing silence onto ancient silt.',
    description:
      'Near-freezing abyssal plains nourished slowly by organic detritus drifting from miles above.',
    ambientHex: '#010308',
    fogHex: '#010205',
    fogDensity: 0.032,
  },
  {
    id: 'hadal',
    name: 'Hadal Zone',
    scientificName: 'Hadalpelagic (6,000–10,935 m)',
    minDepth: 6000,
    maxDepth: 10910,
    caption: 'The trench walls close in. Steel groans under a thousand atmospheres.',
    description:
      'Subduction trenches where hydrostatic pressure exceeds 1,000 times sea-level air pressure.',
    ambientHex: '#010205',
    fogHex: '#000103',
    fogDensity: 0.036,
  },
  {
    id: 'challenger',
    name: 'Challenger Deep',
    scientificName: 'Mariana Trench Floor (~10,935 m)',
    minDepth: 10910,
    maxDepth: MAX_DEPTH_METERS,
    caption: 'Even at the bottom of the world, the dark answers back.',
    description:
      'The deepest surveyed point in Earth’s oceans, ~10,935 meters below sea level.',
    ambientHex: '#000103',
    fogHex: '#000002',
    fogDensity: 0.038,
  },
];

// Non-linear scroll progress breakpoints: [progress, depthMeters]
// Richer, slower travel in shallow reef, set pieces, and trench finale.
const DEPTH_CURVE: [number, number][] = [
  [0.0, 0],
  [0.035, 0], // Hover above surface waves before plunging
  [0.06, 6], // Plunge & Snell's window
  [0.14, 38], // Coral reef wall & sea turtle
  [0.2, 95], // Boids fish school & manta rays
  [0.25, 165], // Humpback whale pass
  [0.28, 220], // Twilight threshold
  [0.35, 480], // Deep scattering layer
  [0.41, 740], // Bioluminescent jellyfish bloom
  [0.46, 960], // Giant squid silhouette
  [0.52, 1450], // Anglerfish
  [0.57, 2050], // Vampire squid & giant siphonophore
  [0.64, 2550], // Hydrothermal vent field
  [0.71, 3800], // Deep shipwreck
  [0.77, 4650], // Abyssal plains, sea cucumbers & brittle stars
  [0.83, 5200], // Whale fall oasis
  [0.88, 6800], // Trench walls closing in
  [0.93, 8300], // Hadal amphipods & snailfish
  [0.97, 10935], // Challenger Deep arrival
  [1.0, 10935], // Finale reflection & dive log
];

export function scrollProgressToDepth(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  for (let i = 0; i < DEPTH_CURVE.length - 1; i++) {
    const [p0, d0] = DEPTH_CURVE[i];
    const [p1, d1] = DEPTH_CURVE[i + 1];
    if (t <= p1) {
      const span = p1 - p0;
      const local = span > 0 ? (t - p0) / span : 0;
      return d0 + (d1 - d0) * local;
    }
  }
  return MAX_DEPTH_METERS;
}

export function depthToScrollProgress(depthMeters: number): number {
  const d = Math.max(0, Math.min(MAX_DEPTH_METERS, depthMeters));
  if (d === 0) return 0.04;
  for (let i = 0; i < DEPTH_CURVE.length - 1; i++) {
    const [p0, d0] = DEPTH_CURVE[i];
    const [p1, d1] = DEPTH_CURVE[i + 1];
    if (d <= d1 && d1 > d0) {
      const local = (d - d0) / (d1 - d0);
      return p0 + (p1 - p0) * local;
    }
  }
  return 0.985;
}

// Piecewise compressed 3D world Y mapping so float32 stays crisp across 11 km
const WORLD_Y_CURVE: [number, number][] = [
  [0, 0],
  [200, -140],
  [1000, -340],
  [4000, -680],
  [6000, -860],
  [10935, -1140],
];

export function depthToWorldY(depthMeters: number): number {
  const d = Math.max(0, Math.min(MAX_DEPTH_METERS, depthMeters));
  for (let i = 0; i < WORLD_Y_CURVE.length - 1; i++) {
    const [d0, y0] = WORLD_Y_CURVE[i];
    const [d1, y1] = WORLD_Y_CURVE[i + 1];
    if (d <= d1) {
      const local = (d - d0) / (d1 - d0);
      return y0 + (y1 - y0) * local;
    }
  }
  return -1140;
}

export function getZoneForDepth(depthMeters: number): OceanZone {
  for (const zone of OCEAN_ZONES) {
    if (depthMeters >= zone.minDepth && depthMeters <= zone.maxDepth) {
      return zone;
    }
  }
  return OCEAN_ZONES[OCEAN_ZONES.length - 1];
}

export interface OceanPhysics {
  depth: number;
  pressureMPa: number;
  pressureAtm: number;
  pressurePsi: number;
  tempC: number;
  lightPercent: number;
  redRatio: number;
  greenRatio: number;
  blueRatio: number;
  headlampFactor: number;
  zone: OceanZone;
}

export function getOceanPhysics(depthMeters: number): OceanPhysics {
  const d = Math.max(0, Math.min(MAX_DEPTH_METERS, depthMeters));
  // Hydrostatic pressure: P = P0 + rho * g * h (rho ~1025-1050 kg/m3, ~0.01008 MPa/m avg)
  const pressureMPa = 0.101325 + d * 0.010085;
  const pressureAtm = pressureMPa / 0.101325;
  const pressurePsi = pressureMPa * 145.0377;

  // Temperature profile (thermocline 80m -> 1000m, localized vent anomaly near 2550m)
  let tempC = 27.0;
  if (d <= 80) {
    tempC = 27.0 - (d / 80) * 3.0;
  } else if (d <= 1000) {
    const t = (d - 80) / 920;
    tempC = 24.0 - Math.pow(t, 0.65) * 19.8;
  } else if (d <= 4000) {
    const t = (d - 1000) / 3000;
    tempC = 4.2 - t * 2.1;
  } else {
    const t = (d - 4000) / (MAX_DEPTH_METERS - 4000);
    tempC = 2.1 - t * 0.5;
  }
  // Subtle ambient thermal anomaly passing the hydrothermal vent plume (~2550m)
  const ventDist = Math.abs(d - 2550);
  if (ventDist < 120) {
    tempC += (1 - ventDist / 120) * 8.4;
  }

  // Wavelength attenuation (red gone ~15m, green ~140m, blue ~950m)
  const redRatio = Math.exp(-d * 0.16);
  const greenRatio = Math.exp(-d * 0.022);
  const blueRatio = Math.exp(-d * 0.0052);
  const lightPercent = Math.max(0, 100 * Math.exp(-d * 0.014));

  // Headlamp intensity ramps up smoothly from 220m to 1050m, then cuts at finale (>10905m)
  let headlampFactor = 0;
  if (d > 180) {
    headlampFactor = Math.min(1, (d - 180) / 720);
  }
  if (d > 10860) {
    headlampFactor *= Math.max(0, 1 - (d - 10860) / 55);
  }

  return {
    depth: d,
    pressureMPa,
    pressureAtm,
    pressurePsi,
    tempC,
    lightPercent,
    redRatio,
    greenRatio,
    blueRatio,
    headlampFactor,
    zone: getZoneForDepth(d),
  };
}

// 34 distinct layered events across the dive ("always something new")
export const DIVE_EVENTS: DiveEvent[] = [
  { id: 'ev-surface', depth: 0, title: 'Open Pacific Swell', subtitle: '0 m · Sunlight fractures across rolling surface waves', zoneId: 'surface', kind: 'hero' },
  { id: 'ev-plunge', depth: 4, title: 'Submersion & Snell’s Window', subtitle: '4 m · Overhead sky collapses into a shimmering circular lens', zoneId: 'surface', kind: 'hero' },
  { id: 'ev-bubbles', depth: 10, title: 'Entrained Bubble Veil', subtitle: '10 m · Silver micro-bubbles catch shallow caustic shafts', zoneId: 'sunlit', kind: 'ambient' },
  { id: 'ev-red-loss', depth: 18, title: 'Red Wavelength Extinction', subtitle: '18 m · Warm crimson reef tones fade toward cool teal', zoneId: 'sunlit', kind: 'caption' },
  { id: 'ev-reef', depth: 32, title: 'Epipelagic Coral Wall', subtitle: '32 m · Caustic ribbons ripple across carbonate ledges', zoneId: 'sunlit', kind: 'hero' },
  { id: 'ev-turtle', depth: 46, title: 'Green Sea Turtle', subtitle: '46 m · Slow wing-like flipper strokes along the drop-off', zoneId: 'sunlit', kind: 'hero' },
  { id: 'ev-boids', depth: 82, title: 'Pelagic Baitball School', subtitle: '82 m · Hundreds of reef fish part smoothly around the hull', zoneId: 'sunlit', kind: 'hero' },
  { id: 'ev-manta', depth: 118, title: 'Oceanic Manta Rays', subtitle: '118 m · Silhouetted wings banking beneath fading god rays', zoneId: 'sunlit', kind: 'hero' },
  { id: 'ev-whale', depth: 165, title: 'Humpback Whale Pass', subtitle: '165 m · A 15-meter leviathan glides silently through the blue', zoneId: 'sunlit', kind: 'hero' },
  { id: 'ev-twilight-gate', depth: 215, title: 'Mesopelagic Threshold', subtitle: '215 m · Photosynthesis ends; the thermocline chills the hull', zoneId: 'twilight', kind: 'caption' },
  { id: 'ev-comb-jellies', depth: 320, title: 'Iridescent Ctenophores', subtitle: '320 m · Comb-row cilia diffract faint blue ambient scatter', zoneId: 'twilight', kind: 'medium' },
  { id: 'ev-dsl', depth: 480, title: 'Deep Scattering Layer', subtitle: '480 m · Lanternfish swarm rising in Earth’s largest daily migration', zoneId: 'twilight', kind: 'hero' },
  { id: 'ev-salps', depth: 610, title: 'Drifting Salp Chains', subtitle: '610 m · Translucent colonial ribbons suspended in midwater', zoneId: 'twilight', kind: 'ambient' },
  { id: 'ev-jelly-bloom', depth: 740, title: 'Bioluminescent Jellyfish Bloom', subtitle: '740 m · Pulsing bells ignite electric cyan halos in the gloom', zoneId: 'twilight', kind: 'hero' },
  { id: 'ev-twilight-frontier', depth: 850, title: 'Lower Mesopelagic Frontier', subtitle: '850 m · Ambient downwelling photons diminish to less than 0.01%', zoneId: 'twilight', kind: 'caption' },
  { id: 'ev-giant-squid', depth: 960, title: 'Giant Squid Silhouette', subtitle: '960 m · Ten-meter arms sweep past the outer edge of visibility', zoneId: 'twilight', kind: 'hero' },
  { id: 'ev-aphotic', depth: 1050, title: 'Aphotic Boundary', subtitle: '1,050 m · Zero solar photons remain; headlamp assumes full command', zoneId: 'midnight', kind: 'caption' },
  { id: 'ev-angler', depth: 1450, title: 'Humpback Anglerfish', subtitle: '1,450 m · Bacterial esca lure drifts like a cold emerald ember', zoneId: 'midnight', kind: 'hero' },
  { id: 'ev-vampire', depth: 1900, title: 'Vampire Squid', subtitle: '1,900 m · Velvety cloak lined with defensive blue photophores', zoneId: 'midnight', kind: 'hero' },
  { id: 'ev-siphonophore', depth: 2220, title: 'Giant Siphonophore Chain', subtitle: '2,220 m · A colonial superorganism spiralling across the dark', zoneId: 'midnight', kind: 'hero' },
  { id: 'ev-vents', depth: 2550, title: 'Hydrothermal Black Smokers', subtitle: '2,550 m · Superheated mineral plumes & chemosynthetic tube worms', zoneId: 'midnight', kind: 'hero' },
  { id: 'ev-brine-shimmer', depth: 3150, title: 'Bathypelagic Snowstorm', subtitle: '3,150 m · Dense marine snow catches every tilt of the spotlight', zoneId: 'midnight', kind: 'ambient' },
  { id: 'ev-shipwreck', depth: 3800, title: 'Deep-Water Timber & Iron Wreck', subtitle: '3,800 m · Encrusted ribs emerge slowly as your beam sweeps across', zoneId: 'midnight', kind: 'hero' },
  { id: 'ev-abyss-plain', depth: 4200, title: 'Abyssal Sediment Plains', subtitle: '4,200 m · Tracks and burrows scar miles of ancient pelagic ooze', zoneId: 'abyssal', kind: 'caption' },
  { id: 'ev-cucumbers', depth: 4650, title: 'Abyssal Sea Cucumbers & Brittle Stars', subtitle: '4,650 m · Slow benthic grazers sifting fallen detritus', zoneId: 'abyssal', kind: 'medium' },
  { id: 'ev-whalefall', depth: 5200, title: 'Whale Fall Oasis', subtitle: '5,200 m · A sunken skeleton sustaining life for decades in the dark', zoneId: 'abyssal', kind: 'hero' },
  { id: 'ev-sea-angels', depth: 5750, title: 'Abyssal Phantom Medusae', subtitle: '5,750 m · Pale trailing curtains drift above the trench rim', zoneId: 'abyssal', kind: 'ambient' },
  { id: 'ev-trench-entry', depth: 6250, title: 'Mariana Trench Subduction Rim', subtitle: '6,250 m · Jagged basalt walls narrow on both flanks', zoneId: 'hadal', kind: 'hero' },
  { id: 'ev-pressure-creak', depth: 7300, title: '730 Atmospheres', subtitle: '7,300 m · Ambient cold settles near 1.8 °C against the viewport', zoneId: 'hadal', kind: 'caption' },
  { id: 'ev-snailfish', depth: 8100, title: 'Mariana Hadal Snailfish', subtitle: '8,100 m · Gelatinous pioneer thriving near the limit for bony fish', zoneId: 'hadal', kind: 'hero' },
  { id: 'ev-amphipods', depth: 9400, title: 'Hadal Amphipod Swarm', subtitle: '9,400 m · Armored scavengers darting through the spotlight cone', zoneId: 'hadal', kind: 'hero' },
  { id: 'ev-final-walls', depth: 10400, title: 'Sirena & Challenger Slope', subtitle: '10,400 m · Final basalt canyons descending into flat trench floor', zoneId: 'hadal', kind: 'medium' },
  { id: 'ev-lights-out', depth: 10915, title: 'Headlamp Shutdown', subtitle: '10,915 m · Systems dim into absolute darkness', zoneId: 'challenger', kind: 'caption' },
  { id: 'ev-challenger-finale', depth: 10935, title: 'Challenger Deep', subtitle: '10,935 m · Move the cursor to awaken the living bioluminescent floor', zoneId: 'challenger', kind: 'hero' },
];

export const CREATURES: Record<string, CreatureData> = {
  'sea-turtle': {
    id: 'sea-turtle',
    name: 'Green Sea Turtle',
    scientificName: 'Chelonia mydas',
    zoneId: 'sunlit',
    depthMeters: 46,
    depthRange: '0–140 m (epipelagic reefs & seagrass beds)',
    reactionToLight: 'indifferent',
    summary:
      'A migratory marine reptile whose streamlined carapace and paddle-like forelimbs convert downstrokes into effortless underwater flight.',
    survivalAdaptation:
      'Slow resting heart rate and oxygen-storing myoglobin allow single feeding or resting dives lasting well over an hour.',
    surprisingFact:
      'Adult green sea turtles are predominantly herbivorous, grazing seagrass meadows to keep coastal beds healthy and productive.',
    sourceTitle: 'NOAA Fisheries — Green Sea Turtle',
    sourceUrl: 'https://www.fisheries.noaa.gov/species/green-turtle',
  },
  'manta-ray': {
    id: 'manta-ray',
    name: 'Oceanic Manta Ray',
    scientificName: 'Mobula birostris',
    zoneId: 'sunlit',
    depthMeters: 118,
    depthRange: '0–1,000 m (foraging dives into the mesopelagic)',
    reactionToLight: 'indifferent',
    summary:
      'The largest ray on Earth, spanning up to 7 meters wingtip to wingtip, gliding across open reefs while filtering zooplankton.',
    survivalAdaptation:
      'Cephalic lobes unfurl into a funnel that channels plankton-rich water across specialized gill rakers without clogging.',
    surprisingFact:
      'Manta rays possess the largest brain-to-body ratio of any cold-blooded fish and have shown behaviors consistent with self-awareness.',
    sourceTitle: 'NOAA Fisheries — Giant Manta Ray',
    sourceUrl: 'https://www.fisheries.noaa.gov/species/giant-manta-ray',
  },
  'humpback-whale': {
    id: 'humpback-whale',
    name: 'Humpback Whale',
    scientificName: 'Megaptera novaeangliae',
    zoneId: 'sunlit',
    depthMeters: 165,
    depthRange: '0–200 m (documented feeding dives to ~200+ m)',
    reactionToLight: 'indifferent',
    summary:
      'A 14-to-17-meter baleen whale known for scalloped pectoral fins nearly a third of its body length and complex vocal songs.',
    survivalAdaptation:
      'Expandable ventral throat pleats double the mouth volume during lunge feeding, engulfing tens of tons of water in seconds.',
    surprisingFact:
      'Leading-edge tubercles on its pectoral fins delay stall at steep angles—a design studied by aerospace engineers for wind turbines.',
    sourceTitle: 'NOAA Fisheries — Humpback Whale',
    sourceUrl: 'https://www.fisheries.noaa.gov/species/humpback-whale',
  },
  'lanternfish': {
    id: 'lanternfish',
    name: 'Lanternfish (Deep Scattering Layer)',
    scientificName: 'Myctophidae',
    zoneId: 'twilight',
    depthMeters: 480,
    depthRange: '200–1,000 m by day; 10–100 m at night',
    reactionToLight: 'flee',
    summary:
      'Small mesopelagic fish lined with ventral photophores that collectively form the densest vertebrate biomass on the planet.',
    survivalAdaptation:
      'Ventral light organs match the intensity and blue color of downwelling twilight to erase their silhouette from predators below (counter-illumination).',
    surprisingFact:
      'Their nightly ascent to feed near the surface is Earth’s largest animal migration and early sonar operators mistook the layer for a false seafloor.',
    sourceTitle: 'NOAA Ocean Exploration — Deep Scattering Layer',
    sourceUrl: 'https://oceanexplorer.noaa.gov/facts/bioluminescence.html',
  },
  'crystal-jelly': {
    id: 'crystal-jelly',
    name: 'Bioluminescent Crown Jelly',
    scientificName: 'Atolla wyvillei',
    zoneId: 'twilight',
    depthMeters: 740,
    depthRange: '400–2,000 m',
    reactionToLight: 'bioluminescent_off',
    summary:
      'A deep-sea medusa whose grooved bell flashes rotating pinwheels of electric blue light when disturbed.',
    survivalAdaptation:
      'Its circular bioluminescent "burglar alarm" flash is thought to attract even larger predators to attack whatever is biting the jellyfish.',
    surprisingFact:
      'Deep-sea jellyfish light research led to the isolation of fluorescent proteins that revolutionized cellular imaging across modern biology.',
    sourceTitle: 'MBARI — Bioluminescence in the Deep Sea',
    sourceUrl: 'https://www.mbari.org/know-your-ocean/deep-sea-bioluminescence/',
  },
  'giant-squid': {
    id: 'giant-squid',
    name: 'Giant Squid',
    scientificName: 'Architeuthis dux',
    zoneId: 'twilight',
    depthMeters: 960,
    depthRange: '300–1,000+ m',
    reactionToLight: 'flee',
    summary:
      'An elusive deep-water cephalopod reaching 10–13 meters total length, armed with serrated sucker rings and two long feeding tentacles.',
    survivalAdaptation:
      'Eyes the size of dinner plates—among the largest in the animal kingdom—gather scarce photons to spot looming sperm whales.',
    surprisingFact:
      'The giant squid was never filmed alive in its natural deep-ocean habitat until 2012, during a joint expedition off Japan.',
    sourceTitle: 'NOAA Ocean Exploration — Giant Squid',
    sourceUrl: 'https://oceanexplorer.noaa.gov/facts/giant-squid.html',
  },
  'anglerfish': {
    id: 'anglerfish',
    name: 'Humpback Anglerfish',
    scientificName: 'Melanocetus johnsonii',
    zoneId: 'midnight',
    depthMeters: 1450,
    depthRange: '1,000–3,000 m',
    reactionToLight: 'attracted',
    summary:
      'A compact bathypelagic ambush predator whose distensible stomach and inward-curving teeth handle prey larger than its own body.',
    survivalAdaptation:
      'A modified dorsal fin spine (illicium) suspends a luminous tip (esca) packed with symbiotic bioluminescent bacteria.',
    surprisingFact:
      'Only females carry the glowing fishing lure; males are tiny swimmers equipped with oversized olfactory organs to locate a mate in the dark.',
    sourceTitle: 'MBARI — Blackdevils & Deep-Sea Anglerfishes',
    sourceUrl: 'https://www.mbari.org/animal/blackdevil-anglerfish/',
  },
  'vampire-squid': {
    id: 'vampire-squid',
    name: 'Vampire Squid',
    scientificName: 'Vampyroteuthis infernalis',
    zoneId: 'midnight',
    depthMeters: 1900,
    depthRange: '600–2,000+ m (oxygen minimum zones)',
    reactionToLight: 'bioluminescent_off',
    summary:
      'An ancient cephalopod—neither true squid nor octopus—drifting effortlessly in oxygen-poor midwater.',
    survivalAdaptation:
      'Instead of dark ink, which is invisible in the midnight zone, it ejects a sticky cloud of glowing blue bioluminescent mucus.',
    surprisingFact:
      'Its two long retractile filaments catch sinking marine snow, making it the only known cephalopod that feeds primarily on detritus.',
    sourceTitle: 'MBARI — Vampire Squid',
    sourceUrl: 'https://www.mbari.org/animal/vampire-squid/',
  },
  'siphonophore': {
    id: 'siphonophore',
    name: 'Praya Giant Siphonophore',
    scientificName: 'Praya dubia',
    zoneId: 'midnight',
    depthMeters: 2220,
    depthRange: '700–3,000 m',
    reactionToLight: 'bioluminescent_off',
    summary:
      'A colonial organism composed of thousands of specialized zooids linked into a pulsing, glowing ribbon tens of meters long.',
    survivalAdaptation:
      'Two large swimming bells coordinate slow propulsion while trailing curtain tentacles paralyze small crustaceans on contact.',
    surprisingFact:
      'Individual siphonophore colonies observed off deep canyons can stretch longer than a blue whale, yet remain only centimeters wide.',
    sourceTitle: 'MBARI — Giant Siphonophores',
    sourceUrl: 'https://www.mbari.org/animal/giant-siphonophore/',
  },
  'hydrothermal-vent': {
    id: 'hydrothermal-vent',
    name: 'Hydrothermal Black Smoker & Tube Worms',
    scientificName: 'Riftia pachyptila',
    zoneId: 'midnight',
    depthMeters: 2550,
    depthRange: '2,000–4,000+ m along mid-ocean ridges',
    reactionToLight: 'indifferent',
    summary:
      'Volcanic seafloor chimneys venting 350–400 °C mineral-rich fluid that precipitates into towering dark sulfide spires.',
    survivalAdaptation:
      'Giant tube worms possess no mouth or gut; symbiotic bacteria inside their trophosome convert hydrogen sulfide into organic carbon via chemosynthesis.',
    surprisingFact:
      'Discovered in 1977 near the Galápagos Rift, hydrothermal vents proved that complex ecosystems can thrive completely independent of sunlight.',
    sourceTitle: 'NOAA Ocean Exploration — Hydrothermal Vents',
    sourceUrl: 'https://oceanexplorer.noaa.gov/facts/hydrothermal-vents.html',
  },
  'shipwreck': {
    id: 'shipwreck',
    name: 'Abyssal Timber & Iron Wreck',
    scientificName: 'Bathypelagic Artificial Reef',
    zoneId: 'midnight',
    depthMeters: 3800,
    depthRange: '3,000–4,500 m',
    reactionToLight: 'indifferent',
    summary:
      'A sunken vessel preserved by cold, low-oxygen bottom waters, acting as a rare hard-substrate island on flat sediment.',
    survivalAdaptation:
      'Iron-oxidizing microbes form slow-growing "rusticle" icicles while deep-sea corals and squat lobsters colonize exposed timber and hull plates.',
    surprisingFact:
      'Below 2,000 meters, wooden hulls are shielded from shallow shipworms only until specialized deep-sea wood-boring bivalves (*Xylophaga*) arrive.',
    sourceTitle: 'NOAA Ocean Exploration — Deep-Sea Shipwrecks',
    sourceUrl: 'https://oceanexplorer.noaa.gov/explorations/deepwater-wrecks/',
  },
  'whale-fall': {
    id: 'whale-fall',
    name: 'Whale Fall Community',
    scientificName: 'Osedax & Bathyal Scavengers',
    zoneId: 'abyssal',
    depthMeters: 5200,
    depthRange: '1,000–6,000+ m',
    reactionToLight: 'indifferent',
    summary:
      'A sunken whale skeleton delivering decades of concentrated nutrients to an otherwise food-scarce seafloor.',
    survivalAdaptation:
      'Root-like tendrils of *Osedax* ("bone-eating") worms secrete acid to dissolve dense bone mineral and extract trapped lipids.',
    surprisingFact:
      'A single great whale carcass drops as much organic carbon to one spot on the abyssal floor as 2,000 years of normal marine snow.',
    sourceTitle: 'MBARI — Whale Falls',
    sourceUrl: 'https://www.mbari.org/know-your-ocean/whale-falls/',
  },
  'hadal-snailfish': {
    id: 'hadal-snailfish',
    name: 'Mariana Hadal Snailfish',
    scientificName: 'Pseudoliparis swirei',
    zoneId: 'hadal',
    depthMeters: 8100,
    depthRange: '6,900–8,200+ m',
    reactionToLight: 'attracted',
    summary:
      'A pale, scaleless, tadpole-shaped fish thriving in the upper Mariana Trench where crushing pressure prevents swim bladders.',
    survivalAdaptation:
      'High cellular concentrations of TMAO (trimethylamine N-oxide) stabilize folded proteins against ~800 atmospheres of hydrostatic pressure.',
    surprisingFact:
      'Biochemists estimate that above ~8,200–8,400 m, osmotic limits prevent bony fishes from accumulating enough TMAO to survive deeper.',
    sourceTitle: 'NOAA / University of Washington — Mariana Snailfish',
    sourceUrl: 'https://oceanexplorer.noaa.gov/facts/deepest-ocean.html',
  },
  'hadal-amphipod': {
    id: 'hadal-amphipod',
    name: 'Hadal Trench Amphipod',
    scientificName: 'Hirondellea gigas',
    zoneId: 'hadal',
    depthMeters: 9400,
    depthRange: '7,000–10,935 m',
    reactionToLight: 'attracted',
    summary:
      'Armored, shrimp-like crustaceans patrolling the deepest trenches in dense scavenging swarms.',
    survivalAdaptation:
      'Researchers discovered these amphipods build an aluminum hydroxide gel shield over their exoskeletons to protect shells from dissolving under extreme pressure.',
    surprisingFact:
      'When baited landers reach Challenger Deep at nearly 11 km depth, *Hirondellea gigas* typically arrive within minutes.',
    sourceTitle: 'WHOI — Life in the Hadal Zone',
    sourceUrl: 'https://www.whoi.edu/know-your-ocean/ocean-topics/how-the-ocean-works/ocean-zones/hadal-zone/',
  },
};

export const VERIFIED_SOURCES: SourceReference[] = [
  {
    id: 'src-noaa-zones',
    title: 'Layers of the Ocean (Epipelagic to Hadalpelagic)',
    organization: 'NOAA National Weather Service & Ocean Exploration',
    url: 'https://www.noaa.gov/jetstream/ocean/layers-of-ocean',
    factScope: 'Depth boundaries (200 m, 1,000 m, 4,000 m, 6,000 m), thermocline, and light attenuation.',
  },
  {
    id: 'src-noaa-challenger',
    title: 'Challenger Deep Hydrostatic & CTD Depth Survey (~10,935 m ± 6 m)',
    organization: 'NOAA / Caladan Oceanic Cooperative Research',
    url: 'https://oceanexplorer.noaa.gov/facts/deepest-ocean.html',
    factScope: 'Challenger Deep maximum depth (~10,935 m), ~111 MPa (~1,100 atm) pressure, and 1–4 °C temperature.',
  },
  {
    id: 'src-whoi-hadal',
    title: 'Hadal Zone Ecology & Trench Pressures',
    organization: 'Woods Hole Oceanographic Institution (WHOI)',
    url: 'https://www.whoi.edu/know-your-ocean/ocean-topics/how-the-ocean-works/ocean-zones/hadal-zone/',
    factScope: 'Mariana Trench geology, amphipod adaptations, and chemosynthesis vs. marine snow.',
  },
  {
    id: 'src-mbari-bio',
    title: 'Midwater Bioluminescence, Vampire Squid & Whale Falls',
    organization: 'Monterey Bay Aquarium Research Institute (MBARI)',
    url: 'https://www.mbari.org/know-your-ocean/deep-sea-bioluminescence/',
    factScope: 'Anglerfish, vampire squid detritus feeding, giant siphonophores, and Osedax whale-fall succession.',
  },
  {
    id: 'src-noaa-vents',
    title: 'Hydrothermal Vent Chemosynthesis (1977 Discovery)',
    organization: 'NOAA Ocean Exploration',
    url: 'https://oceanexplorer.noaa.gov/facts/hydrothermal-vents.html',
    factScope: 'Black smoker sulfide chimneys and Riftia pachyptila tube worm symbiosis.',
  },
];
