import * as THREE from 'three';
import { depthToWorldY } from '../data/descent';
import { FILM_STOPS } from '../data/stops';
import { ResolvedQuality } from '../store/useDiveStore';
import {
  AnimatedEntity,
  createAmphipodSwarm,
  createBaitballAndPredators,
  createBioluminescentJellyfish,
  createBoidsSchool,
  createCombJellyCluster,
  createDeepScatteringLayer,
  createGiantSiphonophore,
  createHadalSnailfish,
  createHeroReefFish,
  createSalpChain,
} from './creatures';
import {
  createZoneModelManager,
  ModelKey,
  NormalizedModelAsset,
} from './modelLoader';
import { injectOceanShader, OceanUniforms } from './shaders';
import { ProceduralTextures } from './textures';

export interface ZoneChunk {
  id: string;
  minY: number;
  maxY: number;
  group: THREE.Group;
  entities: AnimatedEntity[];
  customUpdate?: (time: number, dt: number, camY: number) => void;
}

interface HeroGlbSlot {
  creatureId: string;
  modelKey: ModelKey;
  parent: THREE.Object3D;
  glbScale: number;
  isJelly?: boolean;
  jellyPhase?: number;
  mountedMesh: THREE.Object3D | null;
  accentLight?: {
    color: number;
    intensity: number;
    distance: number;
    decay: number;
    position: [number, number, number];
    bulbRadius?: number;
    bulbColor?: number;
  };
  fillLight?: {
    color: number;
    intensity: number;
    distance: number;
    decay: number;
    position: [number, number, number];
  };
}

interface AmbientGlbSeed {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
  scale: number;
  isJelly: boolean;
}

interface AmbientGlbSpec {
  modelKey: ModelKey;
  scaleRange: [number, number];
  /** [depthMeters, x, z, radiusX, radiusZ, speed] */
  placements: Array<[number, number, number, number, number, number]>;
}

interface AmbientGlbLayer {
  mesh: THREE.InstancedMesh;
  seeds: AmbientGlbSeed[];
}

export interface OceanZonesHandle {
  root: THREE.Group;
  chunks: ZoneChunk[];
  clickables: THREE.Object3D[];
  speciesAnchors: Record<string, THREE.Object3D>;
  getModelStatus: () => ReadonlyMap<ModelKey, 'loading' | 'glb' | 'fallback'>;
  preloadZone: (zoneId: string) => void;
  preloadForStop: (stopIndex: number) => void;
  preloadModels: (
    keys: ModelKey[],
    onProgress?: (fraction: number, loadedCount: number, total: number, key: ModelKey) => void
  ) => Promise<void>;
  mountZoneImmediate: (zoneId: string) => void;
  update: (
    time: number,
    dt: number,
    camPos: THREE.Vector3,
    headlampPos: THREE.Vector3,
    headlampDir: THREE.Vector3,
    headlampIntensity: number
  ) => void;
  dispose: () => void;
}

function tagClickable(root: THREE.Object3D, creatureId: string) {
  root.userData.creatureId = creatureId;
  root.traverse((child) => {
    child.userData.creatureId = creatureId;
  });
}

/**
 * Lightweight empty anchor carrying only the hero GLB's swimming motion path.
 * Avoids building/rendering heavy procedural fallback geometry that would otherwise
 * briefly flash before swapping to the GLB model.
 */
function createHeroGlbAnchor(
  onUpdate: (group: THREE.Group, time: number) => void
): AnimatedEntity {
  const group = new THREE.Group();
  return {
    group,
    update: (time) => onUpdate(group, time),
  };
}

function buildDisplacedTerrain(
  width: number,
  depth: number,
  segW: number,
  segD: number,
  heightFn: (x: number, z: number) => number,
  material: THREE.Material
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, depth, segW, segD);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightFn(x, z));
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function buildOceanZones(
  textures: ProceduralTextures,
  uniforms: OceanUniforms,
  quality: ResolvedQuality,
  maxAniso = 4
): OceanZonesHandle {
  const root = new THREE.Group();
  const chunks: ZoneChunk[] = [];
  const clickables: THREE.Object3D[] = [];
  const speciesAnchors: Record<string, THREE.Object3D> = {};
  const modelManager = createZoneModelManager(uniforms, maxAniso);

  const attachAnchor = (
    parent: THREE.Object3D,
    creatureId: string,
    x = 0,
    y = 0,
    z = 0
  ) => {
    const anchor = new THREE.Object3D();
    anchor.position.set(x, y, z);
    parent.add(anchor);
    speciesAnchors[creatureId] = anchor;
    return anchor;
  };

  interface ChunkGlbRuntime {
    id: string;
    group: THREE.Group;
    heroSlots: HeroGlbSlot[];
    ambientSpecs: AmbientGlbSpec[];
    ambientLayers: AmbientGlbLayer[];
    state: 'idle' | 'loading' | 'mounted';
    token: number;
  }

  const chunkRuntimes = new Map<string, ChunkGlbRuntime>();
  const registerChunkRuntime = (
    id: string,
    group: THREE.Group,
    heroSlots: HeroGlbSlot[],
    ambientSpecs: AmbientGlbSpec[]
  ) => {
    chunkRuntimes.set(id, {
      id,
      group,
      heroSlots,
      ambientSpecs,
      ambientLayers: [],
      state: 'idle',
      token: 0,
    });
  };

  const capCount = (base: number) => {
    if (quality === 'low') return Math.max(1, Math.ceil(base * 0.5));
    if (quality === 'medium') return Math.max(1, Math.ceil(base * 0.75));
    return base;
  };

  const _ambDummy = new THREE.Object3D();
  const _activeZoneIds = new Set<string>();
  const _lightWorldPos = new THREE.Vector3();
  let disposed = false;

  // Fixed pool of 7 THREE.PointLight instances on `root` so EVERY hero rim/accent light and
  // environment light (ventLight, ventRim, wreckRim, wfRim) illuminates the active zone
  // simultaneously with zero lights dropped and zero shader recompiles across zones.
  const ACTIVE_LIGHT_POOL_SIZE = 7;
  const activeLightPool: THREE.PointLight[] = [];
  for (let i = 0; i < ACTIVE_LIGHT_POOL_SIZE; i++) {
    const pt = new THREE.PointLight(0xffffff, 0, 22, 1.4);
    pt.visible = true;
    root.add(pt);
    activeLightPool.push(pt);
  }

  // Virtual hero GLB lights (mapped into activeLightPool each frame)
  interface VirtualHeroLight {
    slot: HeroGlbSlot;
    localPos: [number, number, number];
    color: number;
    distance: number;
    decay: number;
    intensity: number;
  }
  const virtualHeroLights: VirtualHeroLight[] = [];

  // Virtual static lights hoisted from chunk hierarchies (original PointLights removed & disposed)
  interface HoistedLight {
    anchor: THREE.Object3D;
    chunkId: string;
    chunkGroup: THREE.Group;
    color: number;
    distance: number;
    decay: number;
    baseIntensity: number;
    sourceLight?: THREE.PointLight; // kept off-scene only so customUpdate can keep modulating .intensity
    isDynamic: boolean;
  }
  const hoistedLights: HoistedLight[] = [];

  // Reusable per-frame candidate buffer (zero GC allocations)
  interface LightCandidate {
    x: number;
    y: number;
    z: number;
    color: number;
    distance: number;
    decay: number;
    intensity: number;
    score: number;
  }
  const _lightCandidates: LightCandidate[] = Array.from({ length: 24 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    color: 0xffffff,
    distance: 20,
    decay: 1.4,
    intensity: 0,
    score: 0,
  }));

  const isLocalVisibleChain = (obj: THREE.Object3D, stopAt: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== stopAt) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  };

  // Stagger GLB mounts one task per frame so GPU uploads never stack into a single-frame spike
  type MountTask = { rt: ChunkGlbRuntime; token: number; run: () => void };
  const pendingMountQueue: MountTask[] = [];

  const updateHeroJellyPulse = (rt: ChunkGlbRuntime, time: number) => {
    for (const slot of rt.heroSlots) {
      if (slot.isJelly && slot.mountedMesh) {
        const p = Math.sin(time * 1.9 + (slot.jellyPhase ?? 0));
        const s = slot.glbScale;
        slot.mountedMesh.scale.set(
          s * (1 + p * 0.065),
          s * (1 - p * 0.055),
          s * (1 + p * 0.065)
        );
      }
    }
  };

  const updateAmbientLayers = (rt: ChunkGlbRuntime, time: number) => {
    for (const layer of rt.ambientLayers) {
      const { mesh, seeds } = layer;
      for (let i = 0; i < seeds.length; i++) {
        const sd = seeds[i];
        const a = time * sd.speed + sd.phase;
        const x = sd.x + Math.sin(a) * sd.rx;
        const z = sd.z + Math.cos(a) * sd.rz;
        const y = sd.y + Math.sin(time * (sd.isJelly ? 0.55 : 0.4) + sd.phase) * (sd.isJelly ? 0.9 : 0.4);
        _ambDummy.position.set(x, y, z);
        if (sd.isJelly) {
          const p = Math.sin(time * 1.7 + sd.phase);
          _ambDummy.rotation.set(0, time * 0.14 + sd.phase, Math.sin(a) * 0.06, 'YXZ');
          _ambDummy.scale.set(
            sd.scale * (1 + p * 0.07),
            sd.scale * (1 - p * 0.055),
            sd.scale * (1 + p * 0.07)
          );
        } else {
          const vx = Math.cos(a) * sd.rx * sd.speed;
          const vz = -Math.sin(a) * sd.rz * sd.speed;
          _ambDummy.rotation.set(0, Math.atan2(vx, vz), Math.sin(a) * -0.08, 'YXZ');
          _ambDummy.scale.setScalar(sd.scale);
        }
        _ambDummy.updateMatrix();
        mesh.setMatrixAt(i, _ambDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  const releaseSlotLights = (slot: HeroGlbSlot) => {
    for (let i = virtualHeroLights.length - 1; i >= 0; i--) {
      if (virtualHeroLights[i].slot === slot) {
        virtualHeroLights.splice(i, 1);
      }
    }
  };

  const assignPooledLight = (
    slot: HeroGlbSlot,
    cfg: { color: number; intensity: number; distance: number; decay: number; position: [number, number, number] }
  ) => {
    virtualHeroLights.push({
      slot,
      localPos: cfg.position,
      color: cfg.color,
      distance: cfg.distance,
      decay: cfg.decay,
      intensity: cfg.intensity,
    });
  };

  const mountChunkGlbs = (rt: ChunkGlbRuntime) => {
    if (disposed || rt.state !== 'idle') return;
    rt.state = 'loading';
    const myToken = ++rt.token;

    const slotsByKey = new Map<ModelKey, HeroGlbSlot[]>();
    const ambByKey = new Map<ModelKey, AmbientGlbSpec[]>();
    const keys = new Set<ModelKey>();
    for (const slot of rt.heroSlots) {
      keys.add(slot.modelKey);
      const arr = slotsByKey.get(slot.modelKey) ?? [];
      arr.push(slot);
      slotsByKey.set(slot.modelKey, arr);
    }
    for (const spec of rt.ambientSpecs) {
      keys.add(spec.modelKey);
      const arr = ambByKey.get(spec.modelKey) ?? [];
      arr.push(spec);
      ambByKey.set(spec.modelKey, arr);
    }

    let remaining = keys.size;
    if (remaining === 0) {
      rt.state = 'mounted';
      return;
    }

    for (const key of keys) {
      void modelManager.acquireModel(rt.id, key).then((asset) => {
        if (disposed || rt.token !== myToken) return;
        pendingMountQueue.push({
          rt,
          token: myToken,
          run: () => {
            if (disposed || rt.token !== myToken) return;
            if (asset) {
              // 1. Hot-swap hero creatures using this GLB (reusing pre-allocated PointLight pool)
              const slots = slotsByKey.get(key) ?? [];
              for (const slot of slots) {
                const wrapper = new THREE.Group();
                const mesh = new THREE.Mesh(asset.geometry, asset.heroMaterial);
                wrapper.add(mesh);

                if (slot.accentLight) {
                  const cfg = slot.accentLight;
                  assignPooledLight(slot, cfg);
                  if (cfg.bulbRadius && cfg.bulbColor !== undefined) {
                    const bulb = new THREE.Mesh(
                      new THREE.SphereGeometry(cfg.bulbRadius, 12, 12),
                      new THREE.MeshBasicMaterial({ color: cfg.bulbColor })
                    );
                    bulb.position.set(cfg.position[0], cfg.position[1], cfg.position[2]);
                    wrapper.add(bulb);
                  }
                }

                if (slot.fillLight) {
                  assignPooledLight(slot, slot.fillLight);
                }

                wrapper.scale.setScalar(slot.glbScale);
                tagClickable(wrapper, slot.creatureId);
                slot.parent.add(wrapper);
                slot.mountedMesh = wrapper;
              }

              // 2. Build fog-faded instanced ambient clones using this GLB
              const ambSpecs = ambByKey.get(key) ?? [];
              for (const spec of ambSpecs) {
                const limit = capCount(spec.placements.length);
                const seeds: AmbientGlbSeed[] = [];
                for (let i = 0; i < limit; i++) {
                  const [depthM, x, z, rx, rz, speed] = spec.placements[i];
                  const [sMin, sMax] = spec.scaleRange;
                  const t = limit > 1 ? i / (limit - 1) : 0.5;
                  seeds.push({
                    x,
                    y: depthToWorldY(depthM),
                    z,
                    rx,
                    rz,
                    speed,
                    phase: i * 1.73 + 0.4,
                    scale: sMin + (sMax - sMin) * ((t * 0.65 + ((i * 37) % 100) / 100 * 0.35)),
                    isJelly: asset.isJelly,
                  });
                }
                const inst = new THREE.InstancedMesh(asset.geometry, asset.material, seeds.length);
                inst.frustumCulled = false;
                inst.name = `ambient-${rt.id}-${spec.modelKey}`;
                rt.group.add(inst);
                rt.ambientLayers.push({ mesh: inst, seeds });
              }
            }

            remaining--;
            if (remaining <= 0) {
              rt.state = 'mounted';
            }
          },
        });
      });
    }
  };

  const unmountChunkGlbs = (rt: ChunkGlbRuntime) => {
    rt.token++;
    for (let i = pendingMountQueue.length - 1; i >= 0; i--) {
      if (pendingMountQueue[i].rt === rt) {
        pendingMountQueue.splice(i, 1);
      }
    }
    for (const slot of rt.heroSlots) {
      releaseSlotLights(slot);
      if (slot.mountedMesh) {
        slot.mountedMesh.traverse((obj) => {
          const m = obj as THREE.Mesh;
          // Only dispose locally created accent bulb geometries/materials; shared GLB buffers are freed by modelManager
          if (m.isMesh && m.geometry && m.material instanceof THREE.MeshBasicMaterial) {
            m.geometry.dispose();
            m.material.dispose();
          }
        });
        slot.parent.remove(slot.mountedMesh);
        slot.mountedMesh = null;
      }
    }
    for (const layer of rt.ambientLayers) {
      rt.group.remove(layer.mesh);
      layer.mesh.dispose();
    }
    rt.ambientLayers = [];
    rt.state = 'idle';
  };

  const boidsCount = quality === 'high' ? 260 : quality === 'medium' ? 160 : 85;
  const dslCount = quality === 'high' ? 320 : quality === 'medium' ? 200 : 100;
  const amphipodCount = quality === 'high' ? 90 : quality === 'medium' ? 55 : 30;
  const terrainSegs = quality === 'low' ? 28 : 48;

  // ============================================================================
  // ZONE 1: SUNLIT ZONE (0m to 200m | Y = 0 to -140)
  // ============================================================================
  {
    const group = new THREE.Group();
    const entities: AnimatedEntity[] = [];

    // Sea Turtle (Stop 1 · 46m dedicated GLB hero — no procedural fallback mesh)
    const turtleBaseY = depthToWorldY(46) - 0.15;
    const turtle = createHeroGlbAnchor((g, time) => {
      const a = time * 0.24;
      g.position.x = 3.2 + Math.sin(a) * 1.1;
      g.position.z = -10.8 + Math.cos(a * 0.8) * 0.5;
      g.position.y = turtleBaseY + Math.sin(time * 1.0) * 0.22;
      g.rotation.set(
        -0.06 + Math.sin(time * 0.7) * 0.03,
        -Math.PI * 0.42 + Math.sin(a * 0.9) * 0.14,
        0.24 + Math.sin(a) * 0.04,
        'YXZ'
      );
    });
    turtle.group.position.set(3.2, turtleBaseY, -10.8);
    attachAnchor(turtle.group, 'sea-turtle', 0, 0, 0);
    group.add(turtle.group);
    entities.push(turtle);
    clickables.push(turtle.group);

    // Subtle reef fish patrol slightly above the turtle stop
    const heroFish = createHeroReefFish(textures, uniforms);
    heroFish.group.position.set(3.8, depthToWorldY(26), -6);
    group.add(heroFish.group);
    entities.push(heroFish);

    // Two-species Boids Fish School (open pelagic water between Stop 1 · 46m and Stop 2 · 118m)
    const boids = createBoidsSchool(textures, uniforms, boidsCount);
    boids.group.position.set(0, depthToWorldY(84), 0);
    group.add(boids.group);
    entities.push(boids);

    // Dynamic Swirling Silvery Baitball Vortex & Predatory Yellowfin Tuna Stream
    const baitball = createBaitballAndPredators(
      textures,
      uniforms,
      capCount(320),
      capCount(18)
    );
    baitball.group.position.set(-2.8, depthToWorldY(82), -15.5);
    group.add(baitball.group);
    entities.push(baitball);

    // Manta Ray (Stop 2 · 118m dedicated GLB hero — no procedural fallback mesh)
    const mantaBaseY = depthToWorldY(118) - 0.1;
    const manta1 = createHeroGlbAnchor((g, time) => {
      const a = time * 0.28;
      g.position.x = 3.0 + Math.sin(a) * 0.9;
      g.position.z = -13.6 + Math.cos(a * 0.75) * 0.4;
      g.position.y = mantaBaseY;
      g.rotation.set(
        -0.16 + Math.sin(time * 0.52) * 0.04,
        -Math.PI * 0.34 + Math.sin(a * 0.8) * 0.1,
        0.76 + Math.sin(time * 0.45) * 0.06,
        'YXZ'
      );
    });
    manta1.group.position.set(3.0, mantaBaseY, -13.6);
    attachAnchor(manta1.group, 'manta-ray', 0, 0, 0);
    group.add(manta1.group);
    entities.push(manta1);
    clickables.push(manta1.group);

    // Hero Humpback Whale Pass (Stop 3 · 165m dedicated GLB hero — no procedural fallback mesh)
    const whaleBaseY = depthToWorldY(165) - 0.25;
    const whale = createHeroGlbAnchor((g, time) => {
      const a = time * 0.18;
      g.position.x = 4.6 + Math.sin(a) * 1.4;
      g.position.z = -24.0 + Math.cos(a * 0.7) * 0.6;
      g.position.y = whaleBaseY;
      g.rotation.set(
        Math.sin(time * 0.42) * 0.025,
        -Math.PI * 0.46 + Math.sin(a * 0.85) * 0.12,
        0.08 + Math.sin(a * 0.7) * 0.03,
        'YXZ'
      );
    });
    whale.group.position.set(4.6, whaleBaseY, -24.0);
    attachAnchor(whale.group, 'humpback-whale', 0, 0, 0);
    group.add(whale.group);
    entities.push(whale);
    clickables.push(whale.group);

    registerChunkRuntime(
      'sunlit',
      group,
      [
        {
          creatureId: 'sea-turtle',
          modelKey: 'green-sea-turtle',
          parent: turtle.group,
          glbScale: 3.6,
          mountedMesh: null,
          accentLight: {
            color: 0xdff8ff,
            intensity: 18,
            distance: 18,
            decay: 1.35,
            position: [0.15, 0.78, 0.7],
          },
        },
        {
          creatureId: 'manta-ray',
          modelKey: 'giant-manta-ray',
          parent: manta1.group,
          glbScale: 5.8,
          mountedMesh: null,
          accentLight: {
            color: 0xe6fbff,
            intensity: 34,
            distance: 26,
            decay: 1.2,
            position: [0.05, 0.9, 0.82],
          },
          fillLight: {
            color: 0x5fd4f5,
            intensity: 18,
            distance: 20,
            decay: 1.35,
            position: [-0.5, -0.55, 0.72],
          },
        },
        {
          creatureId: 'humpback-whale',
          modelKey: 'humpback-whale',
          parent: whale.group,
          glbScale: 11.4,
          mountedMesh: null,
          accentLight: {
            color: 0xc2f0ff,
            intensity: 28,
            distance: 32,
            decay: 1.2,
            position: [0, 0.7, 0.85],
          },
        },
      ],
      [
        // Distant pelagic ambient silhouettes strictly between stops (no cropped duplicates near hero stops)
        {
          modelKey: 'green-sea-turtle',
          scaleRange: [1.1, 1.5],
          placements: [
            [32, -8.5, -30, 2.8, 1.4, 0.14],
            [74, 9.5, -34, 2.4, 1.2, 0.16],
            [142, -9.0, -36, 2.6, 1.3, 0.15],
          ],
        },
        {
          modelKey: 'giant-manta-ray',
          scaleRange: [2.2, 2.8],
          placements: [
            [58, 8.8, -36, 3.4, 1.8, 0.16],
            [80, -8.5, -38, 3.2, 1.6, 0.18],
            [148, 7.6, -40, 3.6, 1.9, 0.15],
          ],
        },
        {
          modelKey: 'whale-shark',
          scaleRange: [5.6, 6.8],
          placements: [
            [108, -12.5, -42, 6.5, 3.2, 0.11],
          ],
        },
      ]
    );

    root.add(group);
    chunks.push({ id: 'sunlit', minY: -220, maxY: 30, group, entities });
  }

  // ============================================================================
  // ZONE 2: TWILIGHT ZONE (200m to 1,000m | Y = -140 to -340)
  // ============================================================================
  {
    const group = new THREE.Group();
    const entities: AnimatedEntity[] = [];

    // Iridescent Comb Jellies (~320m)
    const combJellies = createCombJellyCluster(quality === 'low' ? 6 : 10);
    combJellies.group.position.set(0, depthToWorldY(320), 0);
    group.add(combJellies.group);
    entities.push(combJellies);

    // Deep Scattering Layer (Stop 4 · 480m)
    const dsl = createDeepScatteringLayer(textures, uniforms, dslCount);
    dsl.group.position.set(3.6, depthToWorldY(480) + 0.6, 0);
    attachAnchor(dsl.group, 'lanternfish', 0, 0.3, -11.8);
    group.add(dsl.group);
    entities.push(dsl);
    clickables.push(dsl.group);

    // Secondary Deep Scattering Layer stream (~680m lower mesopelagic)
    const dsl2 = createDeepScatteringLayer(textures, uniforms, capCount(190));
    dsl2.group.position.set(-2.8, depthToWorldY(680) + 0.4, 0);
    group.add(dsl2.group);
    entities.push(dsl2);

    // Translucent Salp Chain (~610m)
    const salps = createSalpChain(quality === 'low' ? 12 : 18);
    salps.group.position.set(0, depthToWorldY(610), 0);
    group.add(salps.group);
    entities.push(salps);

    // Secondary Translucent Salp Chain (~840m)
    const salps2 = createSalpChain(quality === 'low' ? 8 : 14);
    salps2.group.position.set(0, depthToWorldY(840), 0);
    group.add(salps2.group);
    entities.push(salps2);

    // Bioluminescent Jellyfish Bloom (Stop 5 · 740m dedicated hero lions-mane-jellyfish.glb — no fallback mesh)
    const jellySpecs: Array<[number, number, number, number, number]> = [
      [3.4, 740, -11.5, 0x26ffd4, 1.0],
      [7.8, 695, -22.2, 0x628dff, 0.78],
      [-5.6, 680, -21.0, 0x2de2ff, 0.82],
      [5.4, 800, -23.4, 0x45b8ff, 0.75],
      [-6.8, 818, -21.2, 0x9b72ff, 0.84],
      [2.2, 650, -19.6, 0x3ae8ff, 0.72],
    ];
    let heroJellyGroup: THREE.Object3D | null = null;
    const jellyCount = quality === 'low' ? 4 : jellySpecs.length;
    for (let i = 0; i < jellyCount; i++) {
      const [x, dM, z, col, sc] = jellySpecs[i];
      if (i === 0) {
        const baseY = depthToWorldY(dM) - 0.2;
        const heroJelly = createHeroGlbAnchor((g, time) => {
          g.position.x = x + Math.cos(time * 0.35 + 0.3) * 0.55;
          g.position.y = baseY + Math.sin(time * 0.8 + 0.3) * 0.9;
          g.position.z = z;
        });
        heroJelly.group.position.set(x, baseY, z);
        heroJellyGroup = heroJelly.group;
        attachAnchor(heroJelly.group, 'crystal-jelly', 0, 0, 0);
        group.add(heroJelly.group);
        entities.push(heroJelly);
        clickables.push(heroJelly.group);
      } else {
        const jelly = createBioluminescentJellyfish(uniforms, col, sc);
        jelly.group.position.set(x, depthToWorldY(dM), z);
        group.add(jelly.group);
        entities.push(jelly);
        clickables.push(jelly.group);
      }
    }

    // Giant Squid (Stop 6 · 960m dedicated GLB hero — no procedural fallback mesh)
    const squidBaseY = depthToWorldY(960) - 0.3;
    const squid = createHeroGlbAnchor((g, time) => {
      const a = time * 0.22;
      g.position.x = 4.6 + Math.sin(a) * 1.2;
      g.position.z = -18.2 + Math.cos(a * 0.7) * 0.55;
      g.position.y = squidBaseY;
      g.rotation.set(
        0.04 + Math.sin(time * 0.65) * 0.03,
        -Math.PI * 0.48 + Math.sin(a * 0.9) * 0.12,
        0.22 + Math.sin(time * 0.7) * 0.04,
        'YXZ'
      );
    });
    squid.group.position.set(4.8, squidBaseY, -18.2);
    attachAnchor(squid.group, 'giant-squid', 0, 0, 0);
    group.add(squid.group);
    entities.push(squid);
    clickables.push(squid.group);

    registerChunkRuntime(
      'twilight',
      group,
      [
        ...(heroJellyGroup
          ? [
              {
                creatureId: 'crystal-jelly',
                modelKey: 'lions-mane-jellyfish' as ModelKey,
                parent: heroJellyGroup,
                glbScale: 3.6,
                isJelly: true,
                jellyPhase: 0.3,
                mountedMesh: null,
                accentLight: {
                  color: 0xff9b5e,
                  intensity: 16,
                  distance: 16,
                  decay: 1.4,
                  position: [0, 0.25, 0.45] as [number, number, number],
                },
              },
            ]
          : []),
        {
          creatureId: 'giant-squid',
          modelKey: 'giant-squid',
          parent: squid.group,
          glbScale: 6.6,
          mountedMesh: null,
          accentLight: {
            color: 0x5ac8e8,
            intensity: 22,
            distance: 22,
            decay: 1.35,
            position: [0.08, 0.28, 0.45],
          },
        },
      ],
      [
        {
          modelKey: 'moon-jellyfish',
          scaleRange: [1.4, 2.2],
          placements: [
            [280, -7.5, -30, 1.4, 1.0, 0.18],
            [360, 8.2, -32, 1.6, 1.2, 0.16],
            [560, 8.4, -34, 1.5, 1.1, 0.15],
            [630, -8.2, -34, 1.4, 1.0, 0.16],
            [780, 7.8, -32, 1.5, 1.1, 0.17],
            [870, -7.4, -35, 1.6, 1.2, 0.15],
          ],
        },
        {
          modelKey: 'box-jellyfish',
          scaleRange: [1.5, 2.1],
          placements: [
            [320, 7.8, -32, 1.3, 1.0, 0.19],
            [440, -6.8, -34, 1.4, 1.1, 0.18],
            [600, 7.4, -35, 1.5, 1.1, 0.16],
            [830, -7.2, -33, 1.3, 1.0, 0.17],
          ],
        },
        {
          modelKey: 'lions-mane-jellyfish',
          scaleRange: [2.0, 2.5],
          placements: [
            [580, 9.2, -36, 1.4, 1.0, 0.14],
            [690, -8.6, -38, 1.6, 1.1, 0.13],
          ],
        },
        {
          modelKey: 'giant-squid',
          scaleRange: [2.8, 3.4],
          placements: [
            [820, -11.0, -40, 4.2, 1.8, 0.14],
            [910, 10.5, -42, 3.8, 1.6, 0.15],
          ],
        },
      ]
    );

    root.add(group);
    chunks.push({ id: 'twilight', minY: -440, maxY: -126, group, entities });
  }

  // ============================================================================
  // ZONE 3: MIDNIGHT ZONE (1,000m to 4,000m | Y = -340 to -680)
  // ============================================================================
  {
    const group = new THREE.Group();
    const entities: AnimatedEntity[] = [];

    // Anglerfish (Stop 7 · 1,450m dedicated GLB hero — no procedural fallback mesh)
    const anglerBaseY = depthToWorldY(1450) - 0.2;
    const angler = createHeroGlbAnchor((g, time) => {
      const a = time * 0.24;
      g.position.x = 3.2 + Math.sin(a) * 0.95;
      g.position.z = -11.0 + Math.cos(a * 0.75) * 0.42;
      g.position.y = anglerBaseY + Math.sin(time * 0.85) * 0.22;
      g.rotation.set(
        Math.sin(time * 0.55) * 0.03,
        Math.PI * 0.44 + Math.sin(a * 0.85) * 0.12,
        -0.05 + Math.sin(a) * 0.03,
        'YXZ'
      );
    });
    angler.group.position.set(3.2, anglerBaseY, -11.0);
    attachAnchor(angler.group, 'anglerfish', 0, 0, 0);
    group.add(angler.group);
    entities.push(angler);
    clickables.push(angler.group);

    // Vampire Squid (Stop 8 · 1,900m dedicated GLB hero — no procedural fallback mesh)
    const vampireBaseY = depthToWorldY(1900) - 0.15;
    const vampire = createHeroGlbAnchor((g, time) => {
      const a = time * 0.22;
      g.position.x = 3.2 + Math.sin(a) * 0.85;
      g.position.z = -12.6 + Math.cos(a * 0.75) * 0.4;
      g.position.y = vampireBaseY + Math.sin(time * 0.8) * 0.2;
      g.rotation.set(
        -0.08 + Math.sin(time * 0.5) * 0.03,
        Math.PI * 0.46 + Math.sin(a * 0.85) * 0.1,
        -0.22 + Math.sin(a) * 0.03,
        'YXZ'
      );
    });
    vampire.group.position.set(3.2, vampireBaseY, -12.6);
    attachAnchor(vampire.group, 'vampire-squid', 0, 0, 0);
    group.add(vampire.group);
    entities.push(vampire);
    clickables.push(vampire.group);

    // Giant Siphonophore (Stop 9 · 2,220m dedicated hero)
    const siph = createGiantSiphonophore(uniforms);
    siph.group.position.set(4.0, depthToWorldY(2220) - 0.2, -14.0);
    siph.group.scale.setScalar(0.72);
    attachAnchor(siph.group, 'siphonophore', 0, 0, 0);
    group.add(siph.group);
    entities.push(siph);
    clickables.push(siph.group);

    // HYDROTHERMAL VENT FIELD (Stop 7 · 2,550m)
    const ventBaseY = depthToWorldY(2550) - 6.2;
    const ventGroup = new THREE.Group();
    ventGroup.position.set(3.4, ventBaseY, -14.8);

    const basaltMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0x26292e,
        roughness: 0.9,
        metalness: 0.14,
        bumpMap: textures.rockBump,
        bumpScale: 0.55,
      }),
      uniforms,
      { receiveCaustics: false }
    );
    const ventMound = buildDisplacedTerrain(
      56,
      44,
      terrainSegs,
      terrainSegs,
      (x, z) => {
        const d = Math.sqrt(x * x + z * z);
        return Math.exp(-d * 0.09) * 4.5 + Math.sin(x * 0.3) * Math.cos(z * 0.3) * 0.9;
      },
      basaltMat
    );
    ventGroup.add(ventMound);

    // 3 Black Smoker sulfide chimneys + glowing mineral fissures
    const chimneySpecs: Array<[number, number, number, number]> = [
      [-4.2, 1.5, 9.2, 1.1],
      [0.6, -1.2, 12.0, 1.35],
      [5.5, 2.0, 7.8, 0.95],
    ];
    for (const [cx, cz, ch, rad] of chimneySpecs) {
      const chGeo = new THREE.CylinderGeometry(rad * 0.42, rad * 1.25, ch, 12, 8, false);
      const pos = chGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setX(i, pos.getX(i) + Math.sin(pos.getY(i) * 1.5) * 0.28);
        pos.setZ(i, pos.getZ(i) + Math.cos(pos.getY(i) * 1.7) * 0.25);
      }
      chGeo.computeVertexNormals();
      const chMesh = new THREE.Mesh(chGeo, basaltMat);
      chMesh.position.set(cx, ch * 0.5 + 1.5, cz);
      ventGroup.add(chMesh);

      // Superheated thermal orifice glow
      const glowMesh = new THREE.Mesh(
        new THREE.SphereGeometry(rad * 0.42, 10, 10),
        new THREE.MeshStandardMaterial({
          color: 0xff6220,
          emissive: 0xff4510,
          emissiveIntensity: 2.8,
          roughness: 0.3,
        })
      );
      glowMesh.position.set(cx, ch + 1.35, cz);
      ventGroup.add(glowMesh);
    }

    // Thermal heat shimmer columns above chimneys (superheated 400°C fluid distortion)
    const shimmerGeo = new THREE.CylinderGeometry(0.75, 1.4, 7.5, 16, 16, true);
    const shimmerMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.y * 5.2 - uTime * 7.5 + sin(p.x * 6.0)) * 0.16;
          p.x += wave * (1.0 - uv.y);
          p.z += cos(p.y * 4.8 - uTime * 6.5) * 0.14 * (1.0 - uv.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float fade = smoothstep(0.02, 0.28, vUv.y) * (1.0 - smoothstep(0.55, 0.98, vUv.y));
          float turb = sin(vUv.x * 14.0 + uTime * 9.0) * 0.5 + 0.5;
          vec3 warm = vec3(0.95, 0.48, 0.18);
          vec3 cool = vec3(0.24, 0.72, 0.92);
          vec3 col = mix(warm, cool, vUv.y);
          gl_FragColor = vec4(col, fade * (0.16 + turb * 0.14));
        }
      `,
    });
    for (const [cx, cz, ch] of chimneySpecs) {
      const shMesh = new THREE.Mesh(shimmerGeo, shimmerMat);
      shMesh.position.set(cx, ch + 4.8, cz);
      ventGroup.add(shMesh);
    }

    // Warm orange vent point light + subtle cool rim so sulfide chimneys pop clearly
    const ventLight = new THREE.PointLight(0xff6b2b, 34, 34, 1.5);
    ventLight.position.set(0.6, 11.5, -1.2);
    ventGroup.add(ventLight);
    const ventRim = new THREE.PointLight(0x52b6d8, 16, 28, 1.6);
    ventRim.position.set(-2.5, 9.0, 5.5);
    ventGroup.add(ventRim);

    // Riftia pachyptila giant tube worm colony
    const tubeGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.6, 6);
    const tubeMat = injectOceanShader(
      new THREE.MeshStandardMaterial({ color: 0xd9d4c7, roughness: 0.75 }),
      uniforms,
      { receiveCaustics: false }
    );
    const plumeGeo = new THREE.SphereGeometry(0.11, 8, 8);
    plumeGeo.scale(1, 1.8, 1);
    const plumeMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0xc92a35,
        emissive: 0x3b080d,
        emissiveIntensity: 0.6,
        roughness: 0.5,
      }),
      uniforms,
      { receiveCaustics: false }
    );
    const tubeCount = 48;
    const tubes = new THREE.InstancedMesh(tubeGeo, tubeMat, tubeCount);
    const plumes = new THREE.InstancedMesh(plumeGeo, plumeMat, tubeCount);
    const _d = new THREE.Object3D();
    for (let i = 0; i < tubeCount; i++) {
      const a = (i / tubeCount) * Math.PI * 2 + (i % 3) * 0.4;
      const r = 2.2 + (i % 7) * 0.65;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      const hScale = 0.7 + (i % 5) * 0.22;
      _d.position.set(tx, 2.2 + hScale * 0.6, tz);
      _d.rotation.set((Math.random() - 0.5) * 0.35, a, (Math.random() - 0.5) * 0.35);
      _d.scale.set(1, hScale, 1);
      _d.updateMatrix();
      tubes.setMatrixAt(i, _d.matrix);

      _d.position.y += hScale * 0.9;
      _d.scale.setScalar(1);
      _d.updateMatrix();
      plumes.setMatrixAt(i, _d.matrix);
    }
    tubes.instanceMatrix.needsUpdate = true;
    plumes.instanceMatrix.needsUpdate = true;
    ventGroup.add(tubes, plumes);

    // Rising black mineral smoke plume particles
    const smokeCount = quality === 'low' ? 120 : 240;
    const sGeo = new THREE.BufferGeometry();
    const sPos = new Float32Array(smokeCount * 3);
    const sSeed = new Float32Array(smokeCount * 3);
    for (let i = 0; i < smokeCount; i++) {
      const chimney = chimneySpecs[i % chimneySpecs.length];
      sPos[i * 3] = chimney[0] + (Math.random() - 0.5) * 0.6;
      sPos[i * 3 + 1] = chimney[2] + 1.5;
      sPos[i * 3 + 2] = chimney[1] + (Math.random() - 0.5) * 0.6;
      sSeed[i * 3] = Math.random();
      sSeed[i * 3 + 1] = 0.7 + Math.random() * 1.1;
      sSeed[i * 3 + 2] = Math.random() * 6.28;
    }
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 3));

    const smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: textures.softParticle },
        uTime: uniforms.uTime,
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        varying float vLife;
        void main() {
          float life = fract(uTime * 0.22 * aSeed.y + aSeed.x);
          vLife = life;
          vec3 p = position;
          p.y += life * 16.0;
          p.x += sin(uTime * 1.4 + aSeed.z + life * 4.0) * (0.4 + life * 2.2);
          p.z += cos(uTime * 1.1 + aSeed.z) * (0.3 + life * 1.8);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((45.0 + life * 95.0) / max(-mv.z, 1.0), 4.0, 36.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vLife;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * (1.0 - vLife) * 0.42;
          vec3 col = mix(vec3(0.45, 0.25, 0.14), vec3(0.08, 0.09, 0.11), smoothstep(0.0, 0.35, vLife));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const smokePoints = new THREE.Points(sGeo, smokeMat);
    smokePoints.frustumCulled = false;
    ventGroup.add(smokePoints);

    attachAnchor(ventGroup, 'hydrothermal-vent', 0.6, 8.2, -1.2);
    tagClickable(ventGroup, 'hydrothermal-vent');
    group.add(ventGroup);
    clickables.push(ventGroup);

    // Secondary drifting colonial siphonophore chain (~2,850m deep midnight)
    const siph2 = createGiantSiphonophore(uniforms);
    siph2.group.position.set(-6.8, depthToWorldY(2850) - 0.2, -22.0);
    siph2.group.scale.setScalar(0.58);
    group.add(siph2.group);
    entities.push(siph2);

    // DEEP SHIPWRECK SILHOUETTE (Stop at 3,800m lower midnight abyssal terrace)
    const wreckBaseY = depthToWorldY(3800) - 2.8;
    const wreckGroup = new THREE.Group();
    wreckGroup.position.set(1.4, wreckBaseY, -21.5);
    wreckGroup.rotation.set(-0.04, -0.48, 0.10);
    wreckGroup.scale.setScalar(0.48);

    const wreckLedgeMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0x242830,
        bumpMap: textures.rockBump,
        bumpScale: 0.45,
        roughness: 0.92,
        metalness: 0.08,
      }),
      uniforms,
      { receiveCaustics: false }
    );
    const wreckLedge = buildDisplacedTerrain(
      52,
      38,
      terrainSegs,
      terrainSegs,
      (x, z) => Math.sin(x * 0.16) * 0.65 + Math.cos(z * 0.2) * 0.5,
      wreckLedgeMat
    );
    wreckLedge.position.set(0, 0, 0);
    wreckGroup.add(wreckLedge);

    const wreckMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        map: textures.wreckColor,
        bumpMap: textures.rockBump,
        bumpScale: 0.32,
        emissive: 0x0a1824,
        emissiveIntensity: 0.45,
        roughness: 0.78,
        metalness: 0.36,
      }),
      uniforms,
      { receiveCaustics: false }
    );

    const keel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 18), wreckMat);
    keel.position.y = 0.2;
    wreckGroup.add(keel);

    for (let i = -5; i <= 5; i++) {
      const zPos = i * 1.45;
      const widthScale = 1.0 - Math.abs(i) * 0.11;
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-3.2 * widthScale, 3.1 * widthScale, zPos),
        new THREE.Vector3(-2.6 * widthScale, 0.6, zPos),
        new THREE.Vector3(0, 0.1, zPos),
        new THREE.Vector3(2.6 * widthScale, 0.6, zPos),
        new THREE.Vector3(3.2 * widthScale, 3.1 * widthScale, zPos),
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 14, 0.18, 6, false), wreckMat);
      wreckGroup.add(rib);
    }

    const stern = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.4, 1.2), wreckMat);
    stern.position.set(0, 1.7, -8.2);
    wreckGroup.add(stern);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 11.5, 8), wreckMat);
    mast.position.set(1.2, 3.4, 1.8);
    mast.rotation.set(0.45, 0, -0.58);
    wreckGroup.add(mast);

    const wreckRim = new THREE.PointLight(0x56c4e8, 28, 32, 1.4);
    wreckRim.position.set(1.5, 6.2, 5.2);
    wreckGroup.add(wreckRim);

    attachAnchor(wreckGroup, 'shipwreck', 0, 3.0, 0);
    tagClickable(wreckGroup, 'shipwreck');
    group.add(wreckGroup);
    clickables.push(wreckGroup);

    registerChunkRuntime(
      'midnight',
      group,
      [
        {
          creatureId: 'anglerfish',
          modelKey: 'anglerfish',
          parent: angler.group,
          glbScale: 3.0,
          mountedMesh: null,
          accentLight: {
            color: 0x3ee8d6,
            intensity: 4.8,
            distance: 10,
            decay: 1.65,
            position: [0, 0.24, 0.54],
            bulbRadius: 0.018,
            bulbColor: 0x7ef7eb,
          },
          fillLight: {
            color: 0x62b4d4,
            intensity: 14,
            distance: 16,
            decay: 1.4,
            position: [0.65, 0.42, 0.3],
          },
        },
        {
          creatureId: 'vampire-squid',
          modelKey: 'vampire-squid',
          parent: vampire.group,
          glbScale: 2.85,
          isJelly: false,
          mountedMesh: null,
          accentLight: {
            color: 0x58b8ff,
            intensity: 26,
            distance: 20,
            decay: 1.3,
            position: [0.15, 0.45, 0.75],
          },
          fillLight: {
            color: 0xe27286,
            intensity: 14,
            distance: 16,
            decay: 1.4,
            position: [-0.48, -0.2, 0.55],
          },
        },
      ],
      [
        {
          modelKey: 'anglerfish',
          scaleRange: [1.2, 1.6],
          placements: [
            [1650, -9.2, -42, 2.2, 1.2, 0.13],
            [3150, 8.6, -44, 2.4, 1.3, 0.12],
          ],
        },
        {
          modelKey: 'vampire-squid',
          scaleRange: [1.3, 1.8],
          placements: [
            [2050, 9.4, -40, 2.0, 1.1, 0.14],
            [2900, -8.8, -42, 2.2, 1.2, 0.13],
          ],
        },
        {
          modelKey: 'moon-jellyfish',
          scaleRange: [1.5, 2.2],
          placements: [
            [2800, 8.2, -32, 1.6, 1.2, 0.14],
            [3450, 7.6, -34, 1.5, 1.1, 0.15],
            [3750, -7.8, -36, 1.7, 1.3, 0.13],
          ],
        },
      ]
    );

    root.add(group);
    chunks.push({
      id: 'midnight',
      minY: -760,
      maxY: -280,
      group,
      entities,
      customUpdate: (time) => {
        ventLight.intensity = 24 + Math.sin(time * 7.2) * 5 + Math.cos(time * 13.0) * 3;
      },
    });
    ventLight.userData.__dynamicLight = true;
  }

  // ============================================================================
  // ZONE 4: ABYSSAL ZONE (4,000m to 6,000m | Y = -680 to -860)
  // ============================================================================
  {
    const group = new THREE.Group();
    const entities: AnimatedEntity[] = [];

    const oozeMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0x3b4047,
        bumpMap: textures.sandBump,
        bumpScale: 0.35,
        roughness: 0.94,
        metalness: 0.02,
      }),
      uniforms,
      { receiveCaustics: false }
    );

    // Abyssal plain terrace (~4,650m) with burrows, sea cucumbers & brittle stars
    const plainY = depthToWorldY(4650) - 5.5;
    const plain = buildDisplacedTerrain(
      70,
      54,
      terrainSegs,
      terrainSegs,
      (x, z) =>
        Math.sin(x * 0.14) * 0.65 +
        Math.cos(z * 0.19) * 0.55 +
        Math.sin((x + z) * 0.55) * 0.15,
      oozeMat
    );
    plain.position.set(0, plainY, -16);
    group.add(plain);

    // Sea cucumbers & brittle stars dotted across abyssal floor (4,650m plain)
    const cukGeo = new THREE.CapsuleGeometry(0.16, 0.72, 4, 8);
    cukGeo.rotateZ(Math.PI / 2);
    const cukMat = injectOceanShader(
      new THREE.MeshStandardMaterial({ color: 0x7b5678, roughness: 0.6 }),
      uniforms,
      { receiveCaustics: false }
    );
    const cuks = new THREE.InstancedMesh(cukGeo, cukMat, 32);
    const _d = new THREE.Object3D();
    for (let i = 0; i < 32; i++) {
      _d.position.set((Math.random() - 0.5) * 32, plainY + 0.35, -8 - Math.random() * 22);
      _d.rotation.set(0, Math.random() * Math.PI, 0);
      _d.scale.setScalar(0.8 + Math.random() * 0.6);
      _d.updateMatrix();
      cuks.setMatrixAt(i, _d.matrix);
    }
    cuks.instanceMatrix.needsUpdate = true;
    group.add(cuks);

    // WHALE FALL SKELETON (Stop 8 · 5,200m abyssal floor)
    const wfGroup = new THREE.Group();
    const wfY = depthToWorldY(5200) - 3.6;
    wfGroup.position.set(0, wfY, -15);

    const wfFloor = buildDisplacedTerrain(
      64,
      46,
      terrainSegs,
      terrainSegs,
      (x, z) => Math.sin(x * 0.18) * 0.5 + Math.cos(z * 0.22) * 0.4,
      oozeMat
    );
    wfGroup.add(wfFloor);

    // Sea cucumber field feeding on whale-fall enriched sediment apron
    const cuksWf = new THREE.InstancedMesh(cukGeo, cukMat, 24);
    for (let i = 0; i < 24; i++) {
      _d.position.set((Math.random() - 0.5) * 26, 0.32, (Math.random() - 0.5) * 20);
      _d.rotation.set(0, Math.random() * Math.PI, 0);
      _d.scale.setScalar(0.75 + Math.random() * 0.55);
      _d.updateMatrix();
      cuksWf.setMatrixAt(i, _d.matrix);
    }
    cuksWf.instanceMatrix.needsUpdate = true;
    wfGroup.add(cuksWf);

    const boneMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0xd0c9bc,
        emissive: 0x16191e,
        emissiveIntensity: 0.35,
        roughness: 0.72,
        metalness: 0.04,
        bumpMap: textures.rockBump,
        bumpScale: 0.14,
      }),
      uniforms,
      { receiveCaustics: false }
    );
    const osedaxMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0xc93a4d,
        emissive: 0x3b0912,
        emissiveIntensity: 0.55,
        roughness: 0.5,
      }),
      uniforms,
      { receiveCaustics: false }
    );

    // Whale Fall skeleton sub-group framed on right foreground/mid floor
    const wfSkeleton = new THREE.Group();
    wfSkeleton.position.set(7.4, 0.15, 1.8);
    wfSkeleton.scale.setScalar(0.56);

    // Skull
    const skullGeo = new THREE.ConeGeometry(1.3, 4.4, 8);
    skullGeo.rotateX(Math.PI / 2);
    skullGeo.scale(1.1, 0.55, 1);
    const skull = new THREE.Mesh(skullGeo, boneMat);
    skull.position.set(-4.2, 0.75, 1.0);
    skull.rotation.y = 0.85;
    wfSkeleton.add(skull);

    // Vertebrae spine & arched ribcage
    const vertGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.48, 10);
    vertGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const vx = -2.2 + t * 9.5;
      const vz = Math.sin(t * 2.1) * 1.4;
      const vert = new THREE.Mesh(vertGeo, boneMat);
      vert.position.set(vx, 0.52, vz);
      vert.scale.setScalar(1.05 - t * 0.5);
      wfSkeleton.add(vert);

      if (i > 1 && i < 11) {
        for (const side of [-1, 1]) {
          const ribCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(vx, 0.65, vz),
            new THREE.Vector3(vx, 2.2 - t * 0.7, vz + side * 1.5),
            new THREE.Vector3(vx + 0.2, 0.25, vz + side * 2.3),
          ]);
          const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 10, 0.09, 6, false), boneMat);
          wfSkeleton.add(rib);
        }
      }
    }

    // Osedax bone-eating worm colonies on bones
    const osedax = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 7, 7), osedaxMat, 36);
    for (let i = 0; i < 36; i++) {
      _d.position.set(-2 + Math.random() * 8, 0.6 + Math.random() * 0.9, (Math.random() - 0.5) * 3.5);
      _d.scale.set(0.8, 1.4, 0.8);
      _d.updateMatrix();
      osedax.setMatrixAt(i, _d.matrix);
    }
    osedax.instanceMatrix.needsUpdate = true;
    wfSkeleton.add(osedax);

    const wfRim = new THREE.PointLight(0xbce7f7, 26, 28, 1.4);
    wfRim.position.set(0.5, 5.2, 4.2);
    wfSkeleton.add(wfRim);

    attachAnchor(wfSkeleton, 'whale-fall', 0.4, 1.6, 0);
    tagClickable(wfSkeleton, 'whale-fall');
    wfGroup.add(wfSkeleton);
    group.add(wfGroup);
    clickables.push(wfSkeleton);

    // Translucent abyssal phantom medusae (~5,750m)
    const phantomLeft = createBioluminescentJellyfish(uniforms, 0xbcd8ff, 0.9);
    phantomLeft.group.position.set(-5.8, depthToWorldY(5750), -13);
    const phantomRight = createBioluminescentJellyfish(uniforms, 0x99ccff, 0.72);
    phantomRight.group.position.set(6.2, depthToWorldY(5790), -16);
    group.add(phantomLeft.group, phantomRight.group);
    entities.push(phantomLeft, phantomRight);

    registerChunkRuntime(
      'abyssal',
      group,
      [],
      [
        {
          modelKey: 'box-jellyfish',
          scaleRange: [1.8, 2.6],
          placements: [
            [4400, -7.4, -23, 1.6, 1.2, 0.14],
            [4900, 7.8, -24, 1.8, 1.3, 0.12],
            [5450, -6.8, -22, 1.5, 1.1, 0.13],
            [5780, 6.6, -24, 1.6, 1.2, 0.14],
          ],
        },
      ]
    );

    root.add(group);
    chunks.push({ id: 'abyssal', minY: -940, maxY: -620, group, entities });
  }

  // ============================================================================
  // ZONE 5: HADAL ZONE & CHALLENGER DEEP (6,000m to 10,935m | Y = -860 to -1140)
  // ============================================================================
  {
    const group = new THREE.Group();
    const entities: AnimatedEntity[] = [];

    const trenchMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0x20252d,
        bumpMap: textures.rockBump,
        bumpScale: 0.65,
        roughness: 0.92,
        metalness: 0.08,
      }),
      uniforms,
      { receiveCaustics: false }
    );

    // Towering subduction trench walls closing in on left and right flanks
    const wallH = 310;
    const wallGeo = new THREE.PlaneGeometry(80, wallH, 24, 56);
    const wPos = wallGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const x = wPos.getX(i);
      const y = wPos.getY(i);
      // Taper walls closer together near the bottom!
      const depthNorm = 0.5 - y / wallH; // 0 at top, 1 at bottom
      const strata =
        Math.sin(y * 0.14 + x * 0.09) * 2.8 +
        Math.cos(y * 0.32 - x * 0.22) * 1.4 +
        depthNorm * 5.2;
      wPos.setZ(i, strata);
    }
    wallGeo.computeVertexNormals();

    const leftWall = new THREE.Mesh(wallGeo, trenchMat);
    leftWall.position.set(-15, -1005, -18);
    leftWall.rotation.y = Math.PI * 0.48;
    group.add(leftWall);

    const rightWall = new THREE.Mesh(wallGeo, trenchMat);
    rightWall.position.set(15, -1005, -18);
    rightWall.rotation.y = -Math.PI * 0.48;
    group.add(rightWall);

    // Mariana Hadal Snailfish (Stop 9 · 8,150m upper-left-of-right)
    const snailfish = createHadalSnailfish(textures, uniforms);
    snailfish.group.position.set(0.8, depthToWorldY(8150) + 1.8, -10.5);
    snailfish.group.scale.setScalar(1.06);
    attachAnchor(snailfish.group, 'hadal-snailfish', 0, 0.35, 0);
    group.add(snailfish.group);
    entities.push(snailfish);
    clickables.push(snailfish.group);

    // Hadal Amphipod Swarm (Stop 9 · 8,150m far right lower swarm)
    const amphipods = createAmphipodSwarm(uniforms, amphipodCount);
    amphipods.group.position.set(7.4, depthToWorldY(8150) - 1.4, -3.2);
    attachAnchor(amphipods.group, 'hadal-amphipod', 0, 0.3, -10.2);
    group.add(amphipods.group);
    entities.push(amphipods);
    clickables.push(amphipods.group);

    // Challenger Deep flat silt floor (~10,935m)
    const floorMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: 0x1c2026,
        bumpMap: textures.sandBump,
        bumpScale: 0.25,
        roughness: 0.96,
      }),
      uniforms,
      { receiveCaustics: false }
    );
    const challengerFloor = buildDisplacedTerrain(
      64,
      64,
      24,
      24,
      (x, z) => Math.sin(x * 0.2) * 0.22 + Math.cos(z * 0.25) * 0.22,
      floorMat
    );
    challengerFloor.position.set(0, depthToWorldY(10935) - 4.2, -16);
    group.add(challengerFloor);

    root.add(group);
    chunks.push({ id: 'hadal', minY: -1220, maxY: -790, group, entities });
  }

  // Convert every static chunk PointLight into a virtual descriptor and remove it from the scene graph
  // so only the 7 pooled lights on `root` ever exist in WebGL shaders (100% of active zone lights).
  root.updateMatrixWorld(true);
  for (const chunk of chunks) {
    const found: THREE.PointLight[] = [];
    chunk.group.traverse((obj) => {
      if ((obj as THREE.PointLight).isPointLight) {
        found.push(obj as THREE.PointLight);
      }
    });
    for (const light of found) {
      const parent = light.parent;
      if (!parent) continue;
      const anchor = new THREE.Object3D();
      anchor.position.copy(light.position);
      parent.add(anchor);
      parent.remove(light);
      hoistedLights.push({
        anchor,
        chunkId: chunk.id,
        chunkGroup: chunk.group,
        color: light.color.getHex(),
        distance: light.distance,
        decay: light.decay,
        baseIntensity: light.intensity,
        sourceLight: light.userData.__dynamicLight ? light : undefined,
        isDynamic: Boolean(light.userData.__dynamicLight),
      });
    }
  }

  const preloadZone = (zoneId: string) => {
    const rt = chunkRuntimes.get(zoneId);
    if (!rt) return;
    for (const slot of rt.heroSlots) {
      void modelManager.preloadModel(slot.modelKey);
    }
    for (const spec of rt.ambientSpecs) {
      void modelManager.preloadModel(spec.modelKey);
    }
  };

  const preloadForStop = (stopIndex: number) => {
    const stop = FILM_STOPS[stopIndex];
    if (!stop) return;
    preloadZone(stop.zoneId);
  };

  const preloadModels = async (
    keys: ModelKey[],
    onProgress?: (fraction: number, loadedCount: number, total: number, key: ModelKey) => void
  ): Promise<void> => {
    const unique = Array.from(new Set(keys));
    const total = unique.length;
    if (total === 0) return;
    const ratios = new Map<ModelKey, number>();
    let done = 0;
    const emit = (key: ModelKey) => {
      let sum = 0;
      for (const k of unique) sum += ratios.get(k) ?? 0;
      onProgress?.(sum / total, done, total, key);
    };
    await Promise.all(
      unique.map(async (key) => {
        try {
          await modelManager.preloadModel(key, (r) => {
            ratios.set(key, Math.max(ratios.get(key) ?? 0, r));
            emit(key);
          });
        } finally {
          ratios.set(key, 1);
          done += 1;
          emit(key);
        }
      })
    );
  };

  const mountZoneImmediate = (zoneId: string) => {
    const rt = chunkRuntimes.get(zoneId);
    if (!rt) return;
    if (rt.state === 'idle') mountChunkGlbs(rt);
  };

  return {
    root,
    chunks,
    clickables,
    speciesAnchors,
    getModelStatus: () => modelManager.getLoadedMap(),
    preloadZone,
    preloadForStop,
    preloadModels,
    mountZoneImmediate,
    update: (time, dt, camPos, headlampPos, headlampDir, headlampIntensity) => {
      _activeZoneIds.clear();
      let exitedAny = false;

      // Drain at most 1 queued GLB mount per frame so GPU uploads never hitch
      if (pendingMountQueue.length > 0) {
        const task = pendingMountQueue.shift()!;
        task.run();
      }

      for (const chunk of chunks) {
        const active = camPos.y >= chunk.minY && camPos.y <= chunk.maxY;
        chunk.group.visible = active;
        const rt = chunkRuntimes.get(chunk.id);

        if (active) {
          _activeZoneIds.add(chunk.id);
          if (rt) {
            if (rt.state === 'idle') mountChunkGlbs(rt);
            if (rt.state === 'mounted' || rt.ambientLayers.length > 0) {
              updateHeroJellyPulse(rt, time);
              updateAmbientLayers(rt, time);
            }
          }
          for (const ent of chunk.entities) {
            ent.update(time, dt, camPos, headlampPos, headlampDir, headlampIntensity);
          }
          if (chunk.customUpdate) {
            chunk.customUpdate(time, dt, camPos.y);
          }
        } else if (rt && rt.state !== 'idle') {
          unmountChunkGlbs(rt);
          exitedAny = true;
        }
      }

      // Gather active virtual lights (hoisted static + mounted GLB hero lights) and bind
      // the top 3 strongest/closest directly into the fixed 3-light pool on `root`.
      let candCount = 0;

      for (let i = 0; i < hoistedLights.length && candCount < _lightCandidates.length; i++) {
        const hl = hoistedLights[i];
        if (!_activeZoneIds.has(hl.chunkId)) continue;
        if (!isLocalVisibleChain(hl.anchor, hl.chunkGroup)) continue;
        hl.anchor.updateWorldMatrix(true, false);
        hl.anchor.getWorldPosition(_lightWorldPos);
        const intensity = hl.isDynamic && hl.sourceLight ? hl.sourceLight.intensity : hl.baseIntensity;
        if (intensity <= 0.05) continue;
        const distSq = _lightWorldPos.distanceToSquared(camPos);
        if (distSq > 95 * 95) continue;
        const c = _lightCandidates[candCount++];
        c.x = _lightWorldPos.x;
        c.y = _lightWorldPos.y;
        c.z = _lightWorldPos.z;
        c.color = hl.color;
        c.distance = hl.distance;
        c.decay = hl.decay;
        c.intensity = intensity;
        c.score = intensity / (1 + distSq * 0.012);
      }

      for (let i = 0; i < virtualHeroLights.length && candCount < _lightCandidates.length; i++) {
        const vl = virtualHeroLights[i];
        const wm = vl.slot.mountedMesh;
        if (!wm) continue;
        wm.updateWorldMatrix(true, false);
        _lightWorldPos.set(vl.localPos[0], vl.localPos[1], vl.localPos[2]);
        wm.localToWorld(_lightWorldPos);
        const distSq = _lightWorldPos.distanceToSquared(camPos);
        if (distSq > 95 * 95) continue;
        const c = _lightCandidates[candCount++];
        c.x = _lightWorldPos.x;
        c.y = _lightWorldPos.y;
        c.z = _lightWorldPos.z;
        c.color = vl.color;
        c.distance = vl.distance;
        c.decay = vl.decay;
        c.intensity = vl.intensity;
        c.score = (vl.intensity * 1.15) / (1 + distSq * 0.012);
      }

      // Simple top-3 selection without sorting or allocating arrays
      for (let slotIdx = 0; slotIdx < ACTIVE_LIGHT_POOL_SIZE; slotIdx++) {
        let bestIdx = -1;
        let bestScore = 0;
        for (let i = 0; i < candCount; i++) {
          if (_lightCandidates[i].score > bestScore) {
            bestScore = _lightCandidates[i].score;
            bestIdx = i;
          }
        }
        const pt = activeLightPool[slotIdx];
        if (bestIdx === -1) {
          pt.intensity = 0;
        } else {
          const b = _lightCandidates[bestIdx];
          pt.position.set(b.x, b.y, b.z);
          pt.color.setHex(b.color);
          pt.distance = b.distance;
          pt.decay = b.decay;
          pt.intensity = b.intensity;
          b.score = -1;
        }
      }

      if (exitedAny) {
        modelManager.syncActiveZones(_activeZoneIds);
      }
    },
    dispose: () => {
      disposed = true;
      pendingMountQueue.length = 0;
      chunkRuntimes.forEach((rt) => unmountChunkGlbs(rt));
      modelManager.dispose();

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh || (obj as THREE.Points).isPoints) {
          if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
            disposedGeos.add(mesh.geometry);
            mesh.geometry.dispose();
          }
          const mat = mesh.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => {
              if (!disposedMats.has(m)) {
                disposedMats.add(m);
                m.dispose();
              }
            });
          } else if (mat && !disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        }
      });
    },
  };
}
