import { create } from 'zustand';
import {
  CREATURES,
  CreatureData,
  getOceanPhysics,
  OceanZone,
  scrollProgressToDepth,
} from '../data/descent';

export type QualityTier = 'auto' | 'high' | 'medium' | 'low';
export type ResolvedQuality = 'high' | 'medium' | 'low';

interface DiveState {
  // Core dive progress & physics
  scrollProgress: number;
  depth: number;
  maxDepthReached: number;
  sectionIndex: number;
  isTraveling: boolean;
  flightFromIndex: number;
  flightToIndex: number;
  flightProgress: number;
  flightDirection: 1 | -1;
  flightSpeedMps: number;
  arrivalId: number;
  currentZone: OceanZone;
  diveStarted: boolean;
  diveStartTime: number | null;
  sceneReady: boolean;
  loadProgress: number;
  loadStatus: string;

  // Rendering & accessibility
  qualitySetting: QualityTier;
  resolvedQuality: ResolvedQuality;

  // Interactive telemetry
  audioEnabled: boolean;
  hudCollapsed: boolean;
  visitedCreatures: string[];
  lastSightingTime: number;
  ventMitigation: number;
  pressureEqualize: number;
  selectedCreature: CreatureData | null;
  hoveredCreatureId: string | null;
  activeEventId: string | null;

  // Panels
  diveLogOpen: boolean;
  sourcesOpen: boolean;
  shortcutsOpen: boolean;
  ascending: boolean;

  // Actions
  setSceneReady: (ready: boolean) => void;
  setLoadProgress: (progress: number) => void;
  setLoadStatus: (status: string) => void;
  startDive: () => void;
  setScrollProgress: (progress: number) => void;
  updateFlightTick: (
    progress: number,
    flightProgress: number,
    flightSpeedMps: number
  ) => void;
  setSectionIndex: (index: number) => void;
  setIsTraveling: (traveling: boolean) => void;
  setFlightState: (partial: {
    flightFromIndex?: number;
    flightToIndex?: number;
    flightProgress?: number;
    flightDirection?: 1 | -1;
    flightSpeedMps?: number;
  }) => void;
  markArrival: () => void;
  setQualitySetting: (tier: QualityTier) => void;
  setResolvedQuality: (tier: ResolvedQuality) => void;
  setAudioEnabled: (enabled: boolean) => void;
  setHudCollapsed: (collapsed: boolean) => void;
  selectCreature: (creatureId: string | null) => void;
  setHoveredCreatureId: (creatureId: string | null) => void;
  setVentMitigation: (value: number) => void;
  setPressureEqualize: (value: number) => void;
  setActiveEventId: (eventId: string | null) => void;
  setDiveLogOpen: (open: boolean) => void;
  setSourcesOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setAscending: (ascending: boolean) => void;
}

const initialPhysics = getOceanPhysics(0);

export const useDiveStore = create<DiveState>((set, get) => ({
  scrollProgress: 0,
  depth: 0,
  maxDepthReached: 0,
  sectionIndex: 0,
  isTraveling: false,
  flightFromIndex: 0,
  flightToIndex: 0,
  flightProgress: 0,
  flightDirection: 1,
  flightSpeedMps: 0,
  arrivalId: 0,
  currentZone: initialPhysics.zone,
  diveStarted: false,
  diveStartTime: null,
  sceneReady: false,
  loadProgress: 0,
  loadStatus: 'INITIALIZING SCENE',

  qualitySetting: 'auto',
  resolvedQuality: 'high',

  audioEnabled: true,
  hudCollapsed: false,
  visitedCreatures: [],
  lastSightingTime: 0,
  ventMitigation: 0,
  pressureEqualize: 0,
  selectedCreature: null,
  hoveredCreatureId: null,
  activeEventId: null,

  diveLogOpen: false,
  sourcesOpen: false,
  shortcutsOpen: false,
  ascending: false,

  setSceneReady: (ready) => set({ sceneReady: ready }),
  setLoadProgress: (progress) => set({ loadProgress: progress }),
  setLoadStatus: (status) => set({ loadStatus: status }),
  startDive: () =>
    set((state) => ({
      diveStarted: true,
      diveStartTime: state.diveStartTime ?? Date.now(),
    })),

  setScrollProgress: (progress) => {
    const clamped = Math.max(0, Math.min(1, progress));
    const depth = scrollProgressToDepth(clamped);
    const physics = getOceanPhysics(depth);
    const prevMax = get().maxDepthReached;
    set({
      scrollProgress: clamped,
      depth,
      maxDepthReached: Math.max(prevMax, depth),
      currentZone: physics.zone,
    });
  },

  updateFlightTick: (progress, flightProgress, flightSpeedMps) => {
    const clamped = Math.max(0, Math.min(1, progress));
    const depth = scrollProgressToDepth(clamped);
    const physics = getOceanPhysics(depth);
    const prevMax = get().maxDepthReached;
    set({
      scrollProgress: clamped,
      depth,
      maxDepthReached: Math.max(prevMax, depth),
      currentZone: physics.zone,
      flightProgress,
      flightSpeedMps,
    });
  },

  setSectionIndex: (sectionIndex) => set({ sectionIndex }),
  setIsTraveling: (isTraveling) => set({ isTraveling }),
  setFlightState: (partial) => set(partial),
  markArrival: () => set((state) => ({ arrivalId: state.arrivalId + 1, flightSpeedMps: 0 })),
  setQualitySetting: (qualitySetting) => set({ qualitySetting }),
  setResolvedQuality: (resolvedQuality) => set({ resolvedQuality }),
  setAudioEnabled: (audioEnabled) => set({ audioEnabled }),
  setHudCollapsed: (hudCollapsed) => set({ hudCollapsed }),

  selectCreature: (creatureId) => {
    if (!creatureId) {
      set({ selectedCreature: null });
      return;
    }
    const creature = CREATURES[creatureId];
    if (!creature) return;
    set((state) => {
      const isNew = !state.visitedCreatures.includes(creatureId);
      return {
        selectedCreature: creature,
        visitedCreatures: isNew
          ? [...state.visitedCreatures, creatureId]
          : state.visitedCreatures,
        lastSightingTime: isNew ? performance.now() : state.lastSightingTime,
      };
    });
  },
  setHoveredCreatureId: (hoveredCreatureId) =>
    set((state) =>
      state.hoveredCreatureId === hoveredCreatureId ? state : { hoveredCreatureId }
    ),
  setVentMitigation: (value) =>
    set({ ventMitigation: Math.max(0, Math.min(1, value)) }),
  setPressureEqualize: (value) =>
    set({ pressureEqualize: Math.max(0, Math.min(1, value)) }),

  setActiveEventId: (activeEventId) => set({ activeEventId }),
  setDiveLogOpen: (diveLogOpen) => set({ diveLogOpen, sourcesOpen: false, shortcutsOpen: false }),
  setSourcesOpen: (sourcesOpen) => set({ sourcesOpen, diveLogOpen: false, shortcutsOpen: false }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen, diveLogOpen: false, sourcesOpen: false }),
  setAscending: (ascending) => set({ ascending }),
}));
