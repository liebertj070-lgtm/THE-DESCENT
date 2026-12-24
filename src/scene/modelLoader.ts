import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { injectOceanShader, OceanSwimOptions, OceanUniforms } from './shaders';

export type ModelKey =
  | 'green-sea-turtle'
  | 'giant-manta-ray'
  | 'humpback-whale'
  | 'whale-shark'
  | 'lions-mane-jellyfish'
  | 'moon-jellyfish'
  | 'box-jellyfish'
  | 'giant-squid'
  | 'anglerfish'
  | 'vampire-squid';

export interface NormalizedModelAsset {
  key: ModelKey;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  heroMaterial: THREE.MeshStandardMaterial;
  size: THREE.Vector3;
  isJelly: boolean;
}

interface ModelSpec {
  file: string;
  /** Applied to geometry during normalization so nose faces +Z and dorsal/bell faces +Y */
  rotateX?: number;
  rotateY?: number;
  /** Target max bounding dimension when scale = 1 (normalized hero baseline) */
  normMaxDim: number;
  swim: OceanSwimOptions;
  receiveCaustics: boolean;
  sunTintWeight?: number;
  emissiveHex?: number;
  emissiveIntensity?: number;
  useAlbedoAsEmissive?: boolean;
  transparent?: boolean;
  opacity?: number;
  doubleSide?: boolean;
  isJelly?: boolean;
  envMapIntensity?: number;
  noFogHero?: boolean;
}

export const MODEL_SPECS: Record<ModelKey, ModelSpec> = {
  'green-sea-turtle': {
    file: '/assets/descent/models/green-sea-turtle.glb',
    normMaxDim: 1.0,
    swim: { mode: 'wing', amp: 0.085, freq: 2.3, waveLen: 2.1, bodyLen: 0.5, headZ: 0.48 },
    receiveCaustics: true,
    sunTintWeight: 0.85,
    envMapIntensity: 0.9,
  },
  'giant-manta-ray': {
    file: '/assets/descent/models/giant-manta-ray.glb',
    normMaxDim: 1.0,
    swim: { mode: 'wing', amp: 0.125, freq: 2.05, waveLen: 2.3, bodyLen: 0.5, headZ: 0.42 },
    receiveCaustics: true,
    sunTintWeight: 0.55,
    emissiveHex: 0x3b7896,
    emissiveIntensity: 0.28,
    useAlbedoAsEmissive: true,
    envMapIntensity: 1.05,
  },
  'humpback-whale': {
    file: '/assets/descent/models/humpback-whale.glb',
    normMaxDim: 1.0,
    swim: { mode: 'fish', amp: 0.068, freq: 1.85, waveLen: 3.6, bodyLen: 1.0, headZ: 0.5 },
    receiveCaustics: true,
    sunTintWeight: 0.48,
    emissiveHex: 0x265675,
    emissiveIntensity: 0.26,
    useAlbedoAsEmissive: true,
    envMapIntensity: 1.0,
    noFogHero: true,
  },
  'whale-shark': {
    file: '/assets/descent/models/whale-shark.glb',
    normMaxDim: 1.0,
    swim: { mode: 'fish', amp: 0.072, freq: 2.1, waveLen: 4.1, bodyLen: 1.0, headZ: 0.5 },
    receiveCaustics: true,
    sunTintWeight: 0.86,
    envMapIntensity: 0.9,
  },
  'lions-mane-jellyfish': {
    file: '/assets/descent/models/lions-mane-jellyfish.glb',
    normMaxDim: 1.0,
    swim: { mode: 'jelly', amp: 0.11, freq: 1.9, waveLen: 3.8, bodyLen: 1.0, headZ: 0.5 },
    receiveCaustics: false,
    sunTintWeight: 0.25,
    emissiveHex: 0xff8d4f,
    emissiveIntensity: 0.42,
    useAlbedoAsEmissive: true,
    transparent: true,
    opacity: 0.9,
    doubleSide: true,
    isJelly: true,
    envMapIntensity: 1.0,
  },
  'moon-jellyfish': {
    file: '/assets/descent/models/moon-jellyfish.glb',
    normMaxDim: 1.0,
    swim: { mode: 'jelly', amp: 0.115, freq: 1.75, waveLen: 3.4, bodyLen: 0.95, headZ: 0.47 },
    receiveCaustics: false,
    sunTintWeight: 0.22,
    emissiveHex: 0x56d8ff,
    emissiveIntensity: 0.58,
    useAlbedoAsEmissive: true,
    transparent: true,
    opacity: 0.84,
    doubleSide: true,
    isJelly: true,
    envMapIntensity: 1.0,
  },
  'box-jellyfish': {
    file: '/assets/descent/models/box-jellyfish.glb',
    normMaxDim: 1.0,
    swim: { mode: 'jelly', amp: 0.105, freq: 2.1, waveLen: 4.0, bodyLen: 1.0, headZ: 0.5 },
    receiveCaustics: false,
    sunTintWeight: 0.22,
    emissiveHex: 0x62f2ff,
    emissiveIntensity: 0.55,
    useAlbedoAsEmissive: true,
    transparent: true,
    opacity: 0.82,
    doubleSide: true,
    isJelly: true,
    envMapIntensity: 1.0,
  },
  'giant-squid': {
    file: '/assets/descent/models/giant-squid.glb',
    // Native GLB has mantle tip at +Y and arms at -Y; rotateX(+PI/2) aligns mantle to +Z forward
    rotateX: Math.PI / 2,
    normMaxDim: 1.0,
    swim: { mode: 'fish', amp: 0.065, freq: 2.25, waveLen: 4.4, bodyLen: 1.0, headZ: 0.5 },
    receiveCaustics: false,
    sunTintWeight: 0.28,
    emissiveHex: 0x8f2836,
    emissiveIntensity: 0.24,
    useAlbedoAsEmissive: true,
    envMapIntensity: 0.95,
  },
  anglerfish: {
    file: '/assets/descent/models/anglerfish.glb',
    normMaxDim: 1.0,
    swim: { mode: 'fish', amp: 0.06, freq: 3.1, waveLen: 4.2, bodyLen: 1.0, headZ: 0.5 },
    receiveCaustics: false,
    sunTintWeight: 0.25,
    emissiveHex: 0x2a4552,
    emissiveIntensity: 0.28,
    useAlbedoAsEmissive: true,
    envMapIntensity: 1.0,
  },
  'vampire-squid': {
    file: '/assets/descent/models/vampire-squid.glb',
    // Rotate native upright mantle (+Y dome, -Y cloak) so dome leads horizontally along +Z
    rotateX: Math.PI / 2,
    normMaxDim: 1.0,
    swim: { mode: 'fish', amp: 0.072, freq: 2.1, waveLen: 3.6, bodyLen: 1.0, headZ: 0.5 },
    receiveCaustics: false,
    sunTintWeight: 0.24,
    emissiveHex: 0x702638,
    emissiveIntensity: 0.42,
    useAlbedoAsEmissive: true,
    doubleSide: true,
    isJelly: false,
    envMapIntensity: 1.0,
  },
};

function disposeMaterialTextures(mat: THREE.Material) {
  const std = mat as THREE.MeshStandardMaterial;
  const texProps: Array<keyof THREE.MeshStandardMaterial> = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'bumpMap',
    'alphaMap',
  ];
  const disposed = new Set<THREE.Texture>();
  for (const key of texProps) {
    const tex = std[key] as THREE.Texture | null | undefined;
    if (tex && tex.isTexture && !disposed.has(tex)) {
      disposed.add(tex);
      tex.dispose();
    }
  }
  mat.dispose();
}

export interface ZoneModelManager {
  acquireModel: (zoneId: string, key: ModelKey) => Promise<NormalizedModelAsset | null>;
  preloadModel: (
    key: ModelKey,
    onByteProgress?: (ratio: number) => void
  ) => Promise<NormalizedModelAsset | null>;
  syncActiveZones: (activeZoneIds: Set<string>) => void;
  getLoadedMap: () => ReadonlyMap<ModelKey, 'loading' | 'glb' | 'fallback'>;
  dispose: () => void;
}

/**
 * Lazy-loads GLB creature models per zone with caching, Promise deduplication,
 * normalized orientation/scale (+Z forward, +Y up), ocean PBR + GPU swim shader injection,
 * and automatic GPU disposal when models leave all active zones.
 */
export function createZoneModelManager(
  uniforms: OceanUniforms,
  maxAnisotropy: number
): ZoneModelManager {
  const loader = new GLTFLoader();
  const cache = new Map<ModelKey, NormalizedModelAsset>();
  const inflight = new Map<ModelKey, Promise<NormalizedModelAsset | null>>();
  const modelZones = new Map<ModelKey, Set<string>>();
  const status = new Map<ModelKey, 'loading' | 'glb' | 'fallback'>();
  // Smart retention buffer: keep up to 8 recently requested/preloaded models
  // in memory so preloaded Sunlit + Twilight heroes stay instant with zero re-download
  const recentUsedKeys: ModelKey[] = [];
  const MAX_RETAIN_MODELS = 8;
  let disposed = false;

  const markKeyUsed = (key: ModelKey) => {
    const idx = recentUsedKeys.indexOf(key);
    if (idx !== -1) recentUsedKeys.splice(idx, 1);
    recentUsedKeys.push(key);
    if (recentUsedKeys.length > MAX_RETAIN_MODELS * 2) {
      recentUsedKeys.shift();
    }
  };

  const disposeAsset = (key: ModelKey) => {
    const asset = cache.get(key);
    if (asset) {
      asset.geometry.dispose();
      if (asset.heroMaterial !== asset.material) {
        asset.heroMaterial.dispose();
      }
      disposeMaterialTextures(asset.material);
      cache.delete(key);
    }
  };

  const progressListeners = new Map<ModelKey, Set<(ratio: number) => void>>();
  const notifyProgress = (key: ModelKey, ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const set = progressListeners.get(key);
    if (!set) return;
    set.forEach((cb) => cb(clamped));
  };

  const loadNormalized = (
    key: ModelKey,
    onByteProgress?: (ratio: number) => void
  ): Promise<NormalizedModelAsset | null> => {
    if (disposed) return Promise.resolve(null);
    markKeyUsed(key);
    const existing = cache.get(key);
    if (existing) {
      onByteProgress?.(1);
      return Promise.resolve(existing);
    }

    if (onByteProgress) {
      let set = progressListeners.get(key);
      if (!set) {
        set = new Set();
        progressListeners.set(key, set);
      }
      set.add(onByteProgress);
    }

    const pending = inflight.get(key);
    if (pending) return pending;

    const spec = MODEL_SPECS[key];
    status.set(key, 'loading');

    const promise = new Promise<NormalizedModelAsset | null>((resolve) => {
      loader.load(
        spec.file,
        (gltf) => {
          inflight.delete(key);
          if (disposed) {
            gltf.scene.traverse((obj) => {
              const m = obj as THREE.Mesh;
              if (m.isMesh) {
                m.geometry?.dispose();
                if (Array.isArray(m.material)) m.material.forEach(disposeMaterialTextures);
                else if (m.material) disposeMaterialTextures(m.material);
              }
            });
            resolve(null);
            return;
          }

          let foundMesh: THREE.Mesh | null = null;
          gltf.scene.traverse((obj) => {
            if (!foundMesh && (obj as THREE.Mesh).isMesh) {
              foundMesh = obj as THREE.Mesh;
            }
          });

          if (!foundMesh) {
            status.set(key, 'fallback');
            resolve(null);
            return;
          }

          const mesh = foundMesh as THREE.Mesh;
          const geometry = mesh.geometry.clone();
          mesh.updateWorldMatrix(true, false);
          geometry.applyMatrix4(mesh.matrixWorld);

          if (spec.rotateX) geometry.rotateX(spec.rotateX);
          if (spec.rotateY) geometry.rotateY(spec.rotateY);

          geometry.computeBoundingBox();
          const bbox = geometry.boundingBox!;
          const center = bbox.getCenter(new THREE.Vector3());
          const size = bbox.getSize(new THREE.Vector3());
          geometry.translate(-center.x, -center.y, -center.z);

          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const normScale = spec.normMaxDim / maxDim;
          geometry.scale(normScale, normScale, normScale);
          geometry.computeBoundingBox();
          geometry.computeBoundingSphere();

          const normSize = size.clone().multiplyScalar(normScale);

          const rawMat = (Array.isArray(mesh.material)
            ? mesh.material[0]
            : mesh.material) as THREE.MeshStandardMaterial;

          const mat = rawMat.clone();
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
          }
          if (mat.normalMap) mat.normalMap.anisotropy = Math.min(4, maxAnisotropy);
          if (spec.envMapIntensity !== undefined) mat.envMapIntensity = spec.envMapIntensity;
          if (spec.doubleSide) mat.side = THREE.DoubleSide;
          if (spec.transparent) {
            mat.transparent = true;
            mat.opacity = spec.opacity ?? 0.85;
          }
          if (spec.emissiveHex !== undefined) {
            mat.emissive = new THREE.Color(spec.emissiveHex);
            mat.emissiveIntensity = spec.emissiveIntensity ?? 0.25;
            if (spec.useAlbedoAsEmissive && mat.map) {
              mat.emissiveMap = mat.map;
            }
          }

          injectOceanShader(mat, uniforms, {
            receiveCaustics: spec.receiveCaustics,
            sunTintWeight: spec.sunTintWeight ?? 0.85,
            swim: spec.swim,
          });

          // Optional reduced-fog hero material (ambient clones still fade naturally into fog)
          let heroMaterial = mat;
          if (spec.noFogHero) {
            heroMaterial = mat.clone();
            heroMaterial.fog = false;
            injectOceanShader(heroMaterial, uniforms, {
              receiveCaustics: spec.receiveCaustics,
              sunTintWeight: spec.sunTintWeight ?? 0.85,
              swim: spec.swim,
            });
          }

          // Dispose original glTF container geometry/material since we cloned normalized versions
          gltf.scene.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (m.isMesh) {
              m.geometry?.dispose();
              if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
              else m.material?.dispose();
            }
          });

          const asset: NormalizedModelAsset = {
            key,
            geometry,
            material: mat,
            heroMaterial,
            size: normSize,
            isJelly: Boolean(spec.isJelly),
          };
          cache.set(key, asset);
          status.set(key, 'glb');
          notifyProgress(key, 1);
          progressListeners.delete(key);
          resolve(asset);
        },
        (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            // Reserve final 10% for GLB parsing & GPU normalization
            notifyProgress(key, (evt.loaded / evt.total) * 0.9);
          }
        },
        () => {
          inflight.delete(key);
          status.set(key, 'fallback');
          notifyProgress(key, 1);
          progressListeners.delete(key);
          resolve(null);
        }
      );
    });

    inflight.set(key, promise);
    return promise;
  };

  return {
    acquireModel: (zoneId, key) => {
      let zones = modelZones.get(key);
      if (!zones) {
        zones = new Set();
        modelZones.set(key, zones);
      }
      zones.add(zoneId);
      return loadNormalized(key);
    },

    preloadModel: (key, onByteProgress) => {
      return loadNormalized(key, onByteProgress);
    },

    syncActiveZones: (activeZoneIds) => {
      if (disposed) return;
      const keepRetained = new Set(recentUsedKeys.slice(-MAX_RETAIN_MODELS));
      for (const [key, zones] of modelZones.entries()) {
        let stillUsed = false;
        for (const z of zones) {
          if (activeZoneIds.has(z)) {
            stillUsed = true;
            break;
          }
        }
        if (!stillUsed && !keepRetained.has(key) && cache.has(key)) {
          disposeAsset(key);
          zones.clear();
        }
      }
    },

    getLoadedMap: () => status,

    dispose: () => {
      disposed = true;
      for (const key of Array.from(cache.keys())) {
        disposeAsset(key);
      }
      inflight.clear();
      modelZones.clear();
      recentUsedKeys.length = 0;
    },
  };
}
