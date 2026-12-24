import * as THREE from 'three';
import { OceanUniforms } from './shaders';
import { ProceduralTextures } from './textures';
import { depthToWorldY } from '../data/descent';

export interface WaterSurfaceHandle {
  group: THREE.Group;
  update: (time: number, camY: number) => void;
  dispose: () => void;
}

export function createWaterSurface(uniforms: OceanUniforms): WaterSurfaceHandle {
  const group = new THREE.Group();

  // Animated wave surface at Y = 0 (Snell's window from below, sun glint from above)
  const geo = new THREE.PlaneGeometry(340, 340, 48, 48);
  geo.rotateX(-Math.PI / 2);

  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uSunDir: { value: new THREE.Vector3(0.25, 0.92, -0.28).normalize() },
      uDepth: uniforms.uDepth,
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      float waveH(vec2 p, float t) {
        float h = 0.0;
        h += sin(p.x * 0.19 + t * 1.15) * 0.48;
        h += sin(p.y * 0.23 - t * 0.92 + p.x * 0.08) * 0.36;
        h += sin((p.x + p.y) * 0.42 + t * 1.8) * 0.14;
        h += cos((p.x - p.y) * 0.68 - t * 2.3) * 0.06;
        return h;
      }

      void main() {
        vec3 pos = position;
        float h = waveH(pos.xz, uTime);
        float eps = 0.35;
        float hx = waveH(pos.xz + vec2(eps, 0.0), uTime);
        float hz = waveH(pos.xz + vec2(0.0, eps), uTime);
        vec3 n = normalize(vec3(h - hx, eps, h - hz));
        pos.y += h;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform float uDepth;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        bool underwater = cameraPosition.y < vWorldPos.y;
        vec3 N = underwater ? -vNormalW : vNormalW;

        float dist = length(vWorldPos.xz - cameraPosition.xz);
        float edgeFade = smoothstep(165.0, 55.0, dist);

        if (!underwater) {
          // Looking from above the ocean surface
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          vec3 R = reflect(-V, N);
          float sunSpec = pow(max(dot(R, uSunDir), 0.0), 160.0) * 3.5;
          vec3 deepWater = vec3(0.02, 0.25, 0.38);
          vec3 skyRefl = vec3(0.45, 0.82, 0.96);
          vec3 col = mix(deepWater, skyRefl, fresnel * 0.85) + vec3(1.0, 0.95, 0.82) * sunSpec;
          gl_FragColor = vec4(col, 0.94 * edgeFade);
        } else {
          // Looking up from below: Snell's window (~48.6 deg critical cone)
          vec3 upDir = normalize(vWorldPos - cameraPosition);
          float cosTheta = clamp(dot(upDir, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
          float perturbedCos = clamp(cosTheta + (N.x + N.z) * 0.14, 0.0, 1.0);
          // Critical angle ~ 48.6 deg -> cos(48.6 deg) ~ 0.66
          float snellMask = smoothstep(0.56, 0.78, perturbedCos);
          float sunCore = pow(max(dot(upDir, uSunDir), 0.0), 18.0) * 1.4;
          vec3 windowSky = mix(vec3(0.14, 0.68, 0.84), vec3(0.78, 0.97, 1.0), snellMask) + vec3(1.0, 0.98, 0.88) * sunCore;
          vec3 totalInternal = vec3(0.015, 0.11, 0.20) + vec3(0.05, 0.25, 0.35) * max(N.x * 0.5 + 0.5, 0.0);
          vec3 col = mix(totalInternal, windowSky, snellMask);
          float depthFade = smoothstep(260.0, 10.0, uDepth);
          gl_FragColor = vec4(col, (0.72 + 0.25 * snellMask) * edgeFade * depthFade);
        }
      }
    `,
  });

  const surfaceMesh = new THREE.Mesh(geo, waterMat);
  surfaceMesh.renderOrder = 2;
  group.add(surfaceMesh);

  // Overhead daylight sky hemisphere (visible before plunge and through Snell's window)
  const skyGeo = new THREE.SphereGeometry(240, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uDepth: uniforms.uDepth,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uDepth;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 horizon = vec3(0.62, 0.88, 0.96);
        vec3 zenith = vec3(0.09, 0.42, 0.72);
        vec3 sky = mix(horizon, zenith, pow(h, 0.65));
        float sunGlow = pow(max(dot(vDir, normalize(vec3(0.25, 0.92, -0.28))), 0.0), 64.0);
        sky += vec3(1.0, 0.95, 0.8) * sunGlow * 1.3;
        float alpha = smoothstep(35.0, 0.0, uDepth);
        gl_FragColor = vec4(sky, alpha);
      }
    `,
    transparent: true,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  return {
    group,
    update: (_time, camY) => {
      group.visible = camY > -190;
    },
    dispose: () => {
      geo.dispose();
      waterMat.dispose();
      skyGeo.dispose();
      skyMat.dispose();
    },
  };
}

export interface OceanAtmosphereDomeHandle {
  mesh: THREE.Mesh;
  setPlate: (plateUrl: string, opacityScale?: number) => void;
  update: (time: number, dt: number, camera: THREE.PerspectiveCamera, depth: number) => void;
  dispose: () => void;
}

const _plateCache = new Map<string, THREE.Texture>();

function loadBackdropTexture(url: string, onReady: (tex: THREE.Texture) => void) {
  const existing = _plateCache.get(url);
  if (existing) {
    onReady(existing);
    return;
  }
  const loader = new THREE.TextureLoader();
  loader.load(
    url,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      _plateCache.set(url, tex);
      onReady(tex);
    },
    undefined,
    () => {
      // ignore missing plate; gradient dome stands cleanly on its own
    }
  );
}

export function preloadBackdropPlate(url: string): Promise<void> {
  if (_plateCache.has(url)) return Promise.resolve();
  return new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        _plateCache.set(url, tex);
        resolve();
      },
      undefined,
      () => resolve()
    );
  });
}

/**
 * Full-scene ocean depth-gradient dome with a GPU-blurred, low-opacity zone plate
 * cross-fade underneath the 3D scene. Keeps EffectComposer + bloom 100% opaque while
 * completely eliminating flat solid backgrounds and sharp duplicate plate creatures.
 */
export function createOceanAtmosphereDome(uniforms: OceanUniforms): OceanAtmosphereDomeHandle {
  const geo = new THREE.SphereGeometry(210, 48, 32);

  // Tiny 1x1 dark fallback texture so shader samples cleanly before first plate finishes loading
  const blankData = new Uint8Array([3, 30, 52, 255]);
  const blankTex = new THREE.DataTexture(blankData, 1, 1);
  blankTex.needsUpdate = true;

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms: {
      uTime: uniforms.uTime,
      uDepth: uniforms.uDepth,
      uSunIntensity: uniforms.uSunIntensity,
      uPlateA: { value: blankTex },
      uPlateB: { value: blankTex },
      uPlateBlend: { value: 0.0 },
      uPlateOpacity: { value: 0.16 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDepth;
      uniform float uSunIntensity;
      uniform sampler2D uPlateA;
      uniform sampler2D uPlateB;
      uniform float uPlateBlend;
      uniform float uPlateOpacity;
      varying vec3 vDir;

      // Soft 5-tap cross blur so zone-*.jpg contributes pure mood/atmosphere with minimal texture bandwidth
      vec3 sampleBlurred(sampler2D tex, vec2 uv) {
        vec3 acc = vec3(0.0);
        float r = 0.055;
        acc += texture2D(tex, clamp(uv, 0.02, 0.98)).rgb * 0.28;
        acc += texture2D(tex, clamp(uv + vec2( r,  r * 0.8), 0.02, 0.98)).rgb * 0.18;
        acc += texture2D(tex, clamp(uv + vec2(-r,  r * 0.8), 0.02, 0.98)).rgb * 0.18;
        acc += texture2D(tex, clamp(uv + vec2( r, -r * 0.8), 0.02, 0.98)).rgb * 0.18;
        acc += texture2D(tex, clamp(uv + vec2(-r, -r * 0.8), 0.02, 0.98)).rgb * 0.18;
        return acc;
      }

      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0); // 0 = abyss nadir, 1 = sunlit zenith

        // Rich multi-zone ocean vertical color palette
        float tTw = smoothstep(120.0, 680.0, uDepth);
        float tMid = smoothstep(680.0, 1800.0, uDepth);
        float tAby = smoothstep(1800.0, 5200.0, uDepth);
        float tHad = smoothstep(5200.0, 10935.0, uDepth);

        // Sunlit water column (luminous teal-cyan down to rich marine blue)
        vec3 sZen = vec3(0.16, 0.68, 0.86);
        vec3 sMid = vec3(0.055, 0.34, 0.54);
        vec3 sNad = vec3(0.012, 0.11, 0.22);

        // Twilight water column
        vec3 twZen = vec3(0.055, 0.28, 0.46);
        vec3 twMid = vec3(0.018, 0.12, 0.24);
        vec3 twNad = vec3(0.005, 0.032, 0.085);

        // Midnight bathypelagic (layered indigo-teal water column — never flat dark navy)
        vec3 mZen = vec3(0.024, 0.112, 0.215);
        vec3 mMid = vec3(0.011, 0.056, 0.125);
        vec3 mNad = vec3(0.004, 0.019, 0.052);

        // Abyssal plains (slate teal-blue mist over deep indigo)
        vec3 aZen = vec3(0.020, 0.088, 0.168);
        vec3 aMid = vec3(0.009, 0.044, 0.098);
        vec3 aNad = vec3(0.003, 0.014, 0.036);

        // Hadal canyon trench (cool mineral blue-slate + subtle deep violet depth)
        vec3 hZen = vec3(0.018, 0.074, 0.148);
        vec3 hMid = vec3(0.008, 0.034, 0.080);
        vec3 hNad = vec3(0.003, 0.010, 0.028);

        vec3 zen = mix(sZen, twZen, tTw);
        zen = mix(zen, mZen, tMid);
        zen = mix(zen, aZen, tAby);
        zen = mix(zen, hZen, tHad);

        vec3 mid = mix(sMid, twMid, tTw);
        mid = mix(mid, mMid, tMid);
        mid = mix(mid, aMid, tAby);
        mid = mix(mid, hMid, tHad);

        vec3 nad = mix(sNad, twNad, tTw);
        nad = mix(nad, mNad, tMid);
        nad = mix(nad, aNad, tAby);
        nad = mix(nad, hNad, tHad);

        vec3 grad = h > 0.5
          ? mix(mid, zen, pow((h - 0.5) * 2.0, 0.85))
          : mix(nad, mid, pow(h * 2.0, 0.9));

        // Subtle deep-zone atmospheric horizon mist & slow organic bioluminescent turbidity
        float deepMask = smoothstep(700.0, 1600.0, uDepth);
        float mistBand = exp(-pow((h - 0.46) * 3.8, 2.0));
        float cloud = 0.55 + 0.45 * sin(vDir.x * 5.2 + uTime * 0.18 + vDir.y * 4.0) * cos(vDir.x * 3.4 - uTime * 0.14);
        vec3 deepMistCol = mix(vec3(0.032, 0.135, 0.235), vec3(0.048, 0.095, 0.205), tAby);
        grad += deepMistCol * mistBand * cloud * deepMask * 0.55;

        // Overhead downwelling sun scatter glow (right-of-center for classic documentary depth)
        vec3 sunDir = normalize(vec3(0.28, 0.78, -0.56));
        float sunHalo = pow(max(dot(vDir, sunDir), 0.0), 4.5);
        float sunBeam = pow(max(dot(vDir, sunDir), 0.0), 14.0);
        float sunVis = (1.0 - tMid) * mix(1.0, 0.28, tTw);
        grad += vec3(0.26, 0.74, 0.92) * sunHalo * 0.42 * sunVis;
        grad += vec3(0.72, 0.95, 1.0) * sunBeam * 0.36 * sunVis * (1.0 - tTw * 0.75);

        // Soft undulating caustic light curtain in the upper distance
        float wave = sin(vDir.x * 9.0 + uTime * 0.55) * 0.5 + 0.5;
        wave *= sin(vDir.x * 16.0 - uTime * 0.42 + vDir.y * 4.0) * 0.5 + 0.5;
        grad += vec3(0.18, 0.66, 0.82) * wave * smoothstep(0.48, 0.92, h) * 0.14 * sunVis;

        // Subtle forward-hemisphere UV mapping for low-opacity blurred zone-*.jpg plates
        vec2 plateUv = vec2(vDir.x * 0.62 + 0.5, vDir.y * 0.82 + 0.5);
        vec3 pA = sampleBlurred(uPlateA, plateUv);
        vec3 plateCol = uPlateBlend > 0.002
          ? mix(pA, sampleBlurred(uPlateB, plateUv), uPlateBlend)
          : pA;

        // Tint plate softly into ocean column luminance so it feels submerged underneath 3D space
        float plateLum = dot(plateCol, vec3(0.299, 0.587, 0.114));
        vec3 oceanTint = mix(mid, zen, clamp(plateLum * 1.4, 0.0, 1.0));
        vec3 blendedPlate = mix(oceanTint, plateCol * 0.65, 0.42);
        // Stronger on right/upper sky, ultra-subtle behind left text column
        float textMask = smoothstep(-0.65, 0.25, vDir.x);
        float plateAmt = uPlateOpacity * (0.45 + 0.55 * textMask);
        vec3 finalCol = mix(grad, blendedPlate, clamp(plateAmt, 0.0, 0.28));

        // Gentle warm mineral haze far behind hydrothermal vent stop (2550m)
        float ventGlow = max(0.0, 1.0 - abs(uDepth - 2550.0) / 180.0);
        float ventDir = pow(max(dot(vDir, normalize(vec3(0.22, -0.18, -0.96))), 0.0), 5.0);
        finalCol += vec3(0.28, 0.09, 0.03) * ventGlow * ventDir * 0.35;

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  let activeUrl = '';
  let targetOpacity = 0.16;

  const setPlate = (plateUrl: string, opacityScale = 0.16) => {
    targetOpacity = opacityScale;
    if (plateUrl === activeUrl) return;
    activeUrl = plateUrl;
    loadBackdropTexture(plateUrl, (tex) => {
      if (activeUrl !== plateUrl) return;
      if (mat.uniforms.uPlateA.value === blankTex) {
        mat.uniforms.uPlateA.value = tex;
        mat.uniforms.uPlateB.value = tex;
        mat.uniforms.uPlateBlend.value = 1.0;
      } else {
        mat.uniforms.uPlateA.value = mat.uniforms.uPlateB.value;
        mat.uniforms.uPlateB.value = tex;
        mat.uniforms.uPlateBlend.value = 0.0;
      }
    });
  };

  return {
    mesh,
    setPlate,
    update: (_time, dt, camera, depth) => {
      mesh.position.copy(camera.position);
      mat.uniforms.uPlateBlend.value = Math.min(1.0, mat.uniforms.uPlateBlend.value + dt * 0.75);
      // Keep plates subtle everywhere and extra soft in midnight/abyssal so zero duplicate silhouettes read behind text
      const depthSuppress = depth > 1000 ? 0.55 : depth > 500 ? 0.72 : 1.0;
      mat.uniforms.uPlateOpacity.value = THREE.MathUtils.damp(
        mat.uniforms.uPlateOpacity.value,
        targetOpacity * depthSuppress,
        2.5,
        dt
      );
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      blankTex.dispose();
    },
  };
}

export interface DistantSilhouettesHandle {
  group: THREE.Group;
  update: (time: number, camPos: THREE.Vector3, depth: number) => void;
  dispose: () => void;
}

/**
 * Far-distance underwater ridge/seamount silhouettes (z = -56..-86) dissolving into zone fog.
 * Replaces the close right-side coral cliff with monumental open-ocean depth.
 */
export function createDistantSilhouettes(uniforms: OceanUniforms): DistantSilhouettesHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1. Sunlit Kelp Forest & Reef Crest Silhouettes (Sunlit 0-200m only)
  const kelpShape = new THREE.Shape();
  kelpShape.moveTo(-65, -36);
  const kSegs = 48;
  for (let i = 0; i <= kSegs; i++) {
    const t = i / kSegs;
    const x = (t - 0.5) * 130;
    // Tall waving kelp fronds on the left and right flanks with open swimming center
    const flank = Math.pow(Math.abs(t - 0.52) * 2.0, 1.7);
    const kelpStipes =
      Math.sin(t * 28.0) * 4.2 * flank +
      Math.cos(t * 54.0) * 2.2 * flank +
      flank * 22.0;
    kelpShape.lineTo(x, kelpStipes - 10.0);
  }
  kelpShape.lineTo(65, -36);
  kelpShape.closePath();

  const kelpGeo = new THREE.ShapeGeometry(kelpShape);
  geos.push(kelpGeo);

  const kelpMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uDepth: uniforms.uDepth,
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec2 vPos;
      void main() {
        vec3 p = position;
        // Subtle organic kelp sway in pelagic swell
        float sway = sin(p.x * 0.18 + uTime * 0.85 + p.y * 0.12) * smoothstep(-15.0, 15.0, p.y) * 1.8;
        p.x += sway;
        vPos = p.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uDepth;
      varying vec2 vPos;
      void main() {
        // Fades off smoothly as depth crosses 180m into twilight
        float sunlitFade = smoothstep(195.0, 65.0, uDepth);
        float vert = smoothstep(-28.0, 4.0, vPos.y) * smoothstep(24.0, 0.0, vPos.y);
        vec3 kelpTint = vec3(0.02, 0.22, 0.32);
        gl_FragColor = vec4(kelpTint, 0.34 * vert * sunlitFade);
      }
    `,
  });
  mats.push(kelpMat);

  const kelpMesh = new THREE.Mesh(kelpGeo, kelpMat);
  kelpMesh.position.set(0, -18, -46);
  kelpMesh.renderOrder = -7;
  group.add(kelpMesh);

  // 2. Multi-layer Stratified Rock Walls & Monumental Ridges in Fog
  const layers: Array<{
    z: number;
    yOffset: number;
    width: number;
    height: number;
    seed: number;
    alpha: number;
    tint: number;
  }> = [
    { z: -64, yOffset: -20, width: 170, height: 32, seed: 1.1, alpha: 0.26, tint: 0x052842 },
    { z: -86, yOffset: -16, width: 210, height: 38, seed: 2.7, alpha: 0.18, tint: 0x073250 },
  ];

  for (const ly of layers) {
    const shape = new THREE.Shape();
    shape.moveTo(-ly.width * 0.5, -40);
    const segs = 36;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * ly.width;
      const h =
        Math.sin(t * 6.5 + ly.seed) * ly.height * 0.35 +
        Math.cos(t * 13.8 - ly.seed) * ly.height * 0.16 +
        Math.pow(Math.abs(t - 0.54) * 2.0, 1.8) * ly.height * 0.58;
      shape.lineTo(x, h);
    }
    shape.lineTo(ly.width * 0.5, -40);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    geos.push(geo);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uDepth: uniforms.uDepth,
        uTint: { value: new THREE.Color(ly.tint) },
        uAlpha: { value: ly.alpha },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vPos;
        void main() {
          vPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uDepth;
        uniform vec3 uTint;
        uniform float uAlpha;
        varying vec2 vPos;
        void main() {
          float vert = smoothstep(-32.0, 6.0, vPos.y) * smoothstep(30.0, -2.0, vPos.y);
          float depthFade = mix(1.0, 0.42, clamp(uDepth / 5000.0, 0.0, 1.0));
          vec3 tone = mix(uTint, vec3(0.012, 0.038, 0.082), clamp((uDepth - 900.0) / 4500.0, 0.0, 1.0));
          gl_FragColor = vec4(tone, uAlpha * vert * depthFade);
        }
      `,
    });
    mats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, ly.yOffset, ly.z);
    mesh.renderOrder = -6;
    group.add(mesh);
  }

  return {
    group,
    update: (time, camPos, depth) => {
      group.position.y = camPos.y;
      group.position.x = camPos.x * 0.22 + Math.sin(time * 0.08) * 1.2;
      group.visible = depth < 10400;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface GodRaysHandle {
  group: THREE.Group;
  update: (time: number, depth: number, enabled: boolean, camY?: number) => void;
  dispose: () => void;
}

export function createGodRays(uniforms: OceanUniforms): GodRaysHandle {
  const group = new THREE.Group();
  const rayGeo = new THREE.PlaneGeometry(18, 125, 1, 8);
  rayGeo.translate(0, -62.5, 0);

  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uFade: { value: 1.0 },
      uTwilight: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 0.42 + pos.y * 0.032) * (1.0 - uv.y) * 2.4;
        pos.x += sway;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uFade;
      uniform float uTwilight;
      varying vec2 vUv;
      void main() {
        float horiz = sin(vUv.x * 3.14159);
        horiz = pow(max(horiz, 0.0), 2.35);
        float vert = smoothstep(0.0, 0.78, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float shimmer = 0.74 + 0.26 * sin(uTime * 0.85 + vUv.x * 7.5 + vUv.y * 3.2);
        vec3 sunCol = mix(vec3(0.09, 0.48, 0.78), vec3(0.56, 0.94, 1.0), vUv.y);
        vec3 twCol = mix(vec3(0.04, 0.22, 0.48), vec3(0.18, 0.56, 0.82), vUv.y);
        vec3 col = mix(sunCol, twCol, uTwilight);
        float baseAlpha = mix(0.20, 0.11, uTwilight);
        gl_FragColor = vec4(col, horiz * vert * shimmer * baseAlpha * uFade);
      }
    `,
  });

  const placements: Array<[number, number, number, number]> = [
    [-18, -22, 0.24, 1.15],
    [-6, -32, 0.18, 1.05],
    [4, -18, 0.22, 1.35],
    [13, -24, 0.19, 1.25],
    [22, -34, 0.16, 1.0],
    [-10, -42, 0.2, 1.2],
    [9, -40, 0.25, 1.3],
    [-2, -16, 0.21, 0.9],
  ];

  for (let i = 0; i < placements.length; i++) {
    const [x, z, rotZ, scaleX] = placements[i];
    const m = new THREE.Mesh(rayGeo, rayMat);
    m.position.set(x, 38, z);
    m.rotation.set(0.08, ((i % 3) - 1) * 0.14, rotZ);
    m.scale.set(scaleX, 1, 1);
    m.renderOrder = -3;
    group.add(m);
  }

  return {
    group,
    update: (_time, depth, enabled, camY = 0) => {
      // Shimmering shafts remain visible across both sunlit (0-200m) and twilight (200-800m)
      const fade = THREE.MathUtils.clamp(1 - depth / 820, 0, 1);
      const twilight = THREE.MathUtils.smoothstep(depth, 160, 620);
      rayMat.uniforms.uFade.value = fade * (0.45 + 0.55 * (1 - twilight));
      rayMat.uniforms.uTwilight.value = twilight;
      // Track camera vertically once deeper than surface so shafts illuminate the full twilight column
      group.position.y = camY < -10 ? camY : -10;
      group.visible = enabled && fade > 0.02 && depth > 0.4;
    },
    dispose: () => {
      rayGeo.dispose();
      rayMat.dispose();
    },
  };
}

export interface MarineSnowHandle {
  group: THREE.Group;
  update: (time: number, camPos: THREE.Vector3, depth: number, intensityScale: number) => void;
  dispose: () => void;
}

export function createMarineSnow(
  textures: ProceduralTextures,
  uniforms: OceanUniforms,
  maxParticles: number
): MarineSnowHandle {
  const group = new THREE.Group();

  const uCamPos = { value: new THREE.Vector3() };
  const uDensityScale = { value: 1.0 };

  let loadedSnowTex: THREE.Texture | null = null;
  const snowMats: THREE.ShaderMaterial[] = [];
  const snowGeos: THREE.BufferGeometry[] = [];

  const layerConfigs = [
    // Layer 1: Far slow atmospheric dust
    {
      share: 0.45,
      boxW: 96,
      boxH: 88,
      speedMul: 0.55,
      sizeBase: 10.0,
      sizeVar: 12.0,
      sizeMin: 1.0,
      sizeMax: 3.5,
      alphaMul: 0.36,
      fadeFar: 52.0,
      fadeNear: 14.0,
    },
    // Layer 2: Mid drifting organic marine snow
    {
      share: 0.4,
      boxW: 56,
      boxH: 60,
      speedMul: 1.0,
      sizeBase: 16.0,
      sizeVar: 24.0,
      sizeMin: 1.8,
      sizeMax: 7.5,
      alphaMul: 0.55,
      fadeFar: 32.0,
      fadeNear: 4.5,
    },
    // Layer 3: Near fast out-of-focus depth bokeh flecks
    {
      share: 0.15,
      boxW: 26,
      boxH: 26,
      speedMul: 1.85,
      sizeBase: 32.0,
      sizeVar: 34.0,
      sizeMin: 3.5,
      sizeMax: 15.0,
      alphaMul: 0.28,
      fadeFar: 15.0,
      fadeNear: 1.6,
    },
  ];

  for (const cfg of layerConfigs) {
    const count = Math.max(24, Math.floor(maxParticles * cfg.share));
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * cfg.boxW;
      positions[i * 3 + 1] = (Math.random() - 0.5) * cfg.boxH;
      positions[i * 3 + 2] = (Math.random() - 0.5) * cfg.boxW;
      seeds[i * 3] = Math.random();
      seeds[i * 3 + 1] = 0.5 + Math.random() * 1.4;
      seeds[i * 3 + 2] = Math.random() * Math.PI * 2;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    snowGeos.push(geo);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: textures.softParticle },
        uTime: uniforms.uTime,
        uCamPos,
        uDepth: uniforms.uDepth,
        uSunIntensity: uniforms.uSunIntensity,
        uAbsorptionRGB: uniforms.uAbsorptionRGB,
        uHeadlampPos: uniforms.uHeadlampPos,
        uHeadlampDir: uniforms.uHeadlampDir,
        uHeadlampIntensity: uniforms.uHeadlampIntensity,
        uDensityScale,
        uBoxW: { value: cfg.boxW },
        uBoxH: { value: cfg.boxH },
        uSpeedMul: { value: cfg.speedMul },
        uSizeBase: { value: cfg.sizeBase },
        uSizeVar: { value: cfg.sizeVar },
        uSizeMin: { value: cfg.sizeMin },
        uSizeMax: { value: cfg.sizeMax },
        uAlphaMul: { value: cfg.alphaMul },
        uFadeFar: { value: cfg.fadeFar },
        uFadeNear: { value: cfg.fadeNear },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform vec3 uCamPos;
        uniform float uDepth;
        uniform float uDensityScale;
        uniform float uBoxW;
        uniform float uBoxH;
        uniform float uSpeedMul;
        uniform float uSizeBase;
        uniform float uSizeVar;
        uniform float uSizeMin;
        uniform float uSizeMax;
        uniform float uAlphaMul;
        uniform float uFadeFar;
        uniform float uFadeNear;
        varying float vAlpha;
        varying vec3 vWorldPos;
        varying float vBio;

        void main() {
          float driftSpeed = mix(0.65, 0.24, clamp(uDepth / 5000.0, 0.0, 1.0)) * uSpeedMul;
          vec3 p = position;
          p.x += sin(uTime * 0.34 * aSeed.y * uSpeedMul + aSeed.z) * 1.45;
          p.z += cos(uTime * 0.27 * aSeed.y * uSpeedMul + aSeed.z) * 1.45;
          p.y -= uTime * driftSpeed * aSeed.y;

          vec3 rel = p - uCamPos;
          rel.x = mod(rel.x + uBoxW * 0.5, uBoxW) - uBoxW * 0.5;
          rel.y = mod(rel.y + uBoxH * 0.5, uBoxH) - uBoxH * 0.5;
          rel.z = mod(rel.z + uBoxW * 0.5, uBoxW) - uBoxW * 0.5;
          vec3 wp = uCamPos + rel;
          vWorldPos = wp;

          float underwaterMask = smoothstep(-0.2, -1.2, wp.y);
          float dist = length(rel);
          float distFade = smoothstep(uFadeFar, uFadeNear, dist);

          vBio = step(0.90, aSeed.x) * smoothstep(200.0, 620.0, uDepth) * (0.45 + 0.55 * sin(uTime * 2.1 + aSeed.z * 5.0));
          vAlpha = underwaterMask * distFade * uDensityScale * uAlphaMul * (0.42 + 0.58 * aSeed.x);
          vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0);
          gl_PointSize = clamp((uSizeBase + uSizeVar * aSeed.x) / max(-mvPosition.z, 1.0), uSizeMin, uSizeMax);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uSunIntensity;
        uniform vec3 uAbsorptionRGB;
        uniform vec3 uHeadlampPos;
        uniform vec3 uHeadlampDir;
        uniform float uHeadlampIntensity;
        varying float vAlpha;
        varying vec3 vWorldPos;
        varying float vBio;

        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.02) discard;

          vec3 toPart = vWorldPos - uHeadlampPos;
          float d = length(toPart);
          vec3 dir = toPart / max(d, 0.001);
          float spot = smoothstep(0.78, 0.965, dot(dir, normalize(uHeadlampDir)));
          float atten = 1.0 / (1.0 + 0.006 * d * d);
          float lampLit = uHeadlampIntensity * spot * atten * 3.0;

          vec3 sunCol = uAbsorptionRGB * (0.42 + 0.62 * uSunIntensity);
          vec3 lampCol = vec3(0.86, 0.95, 1.0) * lampLit;
          vec3 bioCol = vec3(0.18, 0.85, 1.0) * vBio * 1.35;

          vec3 finalCol = sunCol + lampCol + bioCol;
          float vis = clamp(0.16 + uSunIntensity * 0.72 + lampLit + vBio * 1.2, 0.0, 1.0);
          gl_FragColor = vec4(finalCol, tex.a * vAlpha * vis);
        }
      `,
    });
    snowMats.push(mat);

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    group.add(pts);
  }

  const loader = new THREE.TextureLoader();
  loader.load(
    '/assets/descent/marine-snow-sprite.png',
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      loadedSnowTex = tex;
      for (const m of snowMats) {
        m.uniforms.uMap.value = tex;
        m.needsUpdate = true;
      }
    },
    undefined,
    () => {
      // keep procedural softParticle fallback if sprite fails to load
    }
  );

  // Near-lens rising bubbles for shallow plunge & hydrothermal vents
  const bubbleCount = 120;
  const bGeo = new THREE.BufferGeometry();
  const bPos = new Float32Array(bubbleCount * 3);
  const bSeed = new Float32Array(bubbleCount * 2);
  for (let i = 0; i < bubbleCount; i++) {
    bPos[i * 3] = (Math.random() - 0.5) * 26;
    bPos[i * 3 + 1] = (Math.random() - 0.5) * 28;
    bPos[i * 3 + 2] = (Math.random() - 0.5) * 24;
    bSeed[i * 2] = 0.6 + Math.random() * 1.6;
    bSeed[i * 2 + 1] = Math.random() * 6.28;
  }
  bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  bGeo.setAttribute('aSeed', new THREE.BufferAttribute(bSeed, 2));

  const bMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: textures.softParticle },
      uTime: uniforms.uTime,
      uCamPos,
      uBubbleVis: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec2 aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      varying float vFade;
      void main() {
        vec3 p = position;
        p.y += uTime * 2.4 * aSeed.x;
        p.x += sin(uTime * 3.0 + aSeed.y) * 0.25;
        vec3 rel = p - uCamPos;
        rel.x = mod(rel.x + 13.0, 26.0) - 13.0;
        rel.y = mod(rel.y + 14.0, 28.0) - 14.0;
        rel.z = mod(rel.z + 12.0, 24.0) - 12.0;
        vec3 wp = uCamPos + rel;
        float underwater = smoothstep(-0.1, -0.8, wp.y);
        vFade = underwater * smoothstep(14.0, 2.0, length(rel));
        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        gl_PointSize = clamp((24.0 * aSeed.x) / max(-mv.z, 1.0), 2.0, 11.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uBubbleVis;
      varying float vFade;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float ring = smoothstep(0.15, 0.45, tex.a) * (1.0 - smoothstep(0.65, 0.95, tex.a) * 0.4);
        gl_FragColor = vec4(0.75, 0.96, 1.0, ring * vFade * uBubbleVis * 0.65);
      }
    `,
  });

  const bubbles = new THREE.Points(bGeo, bMat);
  bubbles.frustumCulled = false;
  group.add(bubbles);

  return {
    group,
    update: (_time, camPos, depth, intensityScale) => {
      uCamPos.value.copy(camPos);
      const abyssBoost = depth > 3500 ? 1.28 : 1.0;
      uDensityScale.value = intensityScale * abyssBoost;
      const shallowBubbles = depth > 0.4 && depth < 42 ? Math.max(0, 1 - depth / 42) : 0;
      const ventBubbles = Math.max(0, 1 - Math.abs(depth - 2550) / 140) * 0.7;
      bMat.uniforms.uBubbleVis.value = Math.max(shallowBubbles, ventBubbles);
      bubbles.visible = bMat.uniforms.uBubbleVis.value > 0.02;
    },
    dispose: () => {
      snowGeos.forEach((g) => g.dispose());
      snowMats.forEach((m) => m.dispose());
      if (loadedSnowTex) loadedSnowTex.dispose();
      bGeo.dispose();
      bMat.dispose();
    },
  };
}

export interface HeadlampHandle {
  spotLight: THREE.SpotLight;
  target: THREE.Object3D;
  coneMesh: THREE.Mesh;
  update: (
    camera: THREE.PerspectiveCamera,
    pointerNDC: THREE.Vector2,
    headlampFactor: number,
    dt: number
  ) => void;
  dispose: () => void;
}

export function createHeadlampRig(uniforms: OceanUniforms): HeadlampHandle {
  const spotLight = new THREE.SpotLight(0xdff4ff, 0, 82, Math.PI / 6.2, 0.58, 1.35);
  spotLight.castShadow = false;
  const target = new THREE.Object3D();

  // Volumetric spotlight cone attached conceptually to headlamp direction
  const coneLength = 42;
  const coneRadius = 11.5;
  const coneGeo = new THREE.ConeGeometry(coneRadius, coneLength, 28, 1, true);
  // Orient cone tip at origin pointing down -Z
  coneGeo.translate(0, -coneLength * 0.5, 0);
  coneGeo.rotateX(Math.PI / 2);

  const coneMat = new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0 },
      uTime: uniforms.uTime,
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vNormalV = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uIntensity;
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vec3 V = normalize(vViewPos);
        float edge = pow(abs(dot(vNormalV, V)), 2.0);
        float along = smoothstep(0.0, 0.92, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        float dust = 0.88 + 0.12 * sin(vUv.y * 18.0 - uTime * 1.4 + vUv.x * 12.0);
        float alpha = edge * along * dust * 0.085 * uIntensity;
        gl_FragColor = vec4(0.62, 0.88, 1.0, alpha);
      }
    `,
  });

  const coneMesh = new THREE.Mesh(coneGeo, coneMat);
  coneMesh.frustumCulled = false;
  coneMesh.renderOrder = 5;

  const currentAim = new THREE.Vector2(0, 0);
  const desiredDir = new THREE.Vector3();
  const camQuat = new THREE.Quaternion();
  const offsetPos = new THREE.Vector3();

  return {
    spotLight,
    target,
    coneMesh,
    update: (camera, pointerNDC, headlampFactor, dt) => {
      const dampLambda = 6.5;
      currentAim.x = THREE.MathUtils.damp(currentAim.x, pointerNDC.x * 0.55, dampLambda, dt);
      currentAim.y = THREE.MathUtils.damp(currentAim.y, pointerNDC.y * 0.42, dampLambda, dt);

      // Position headlamp slightly below/right of camera lens like an ROV spotlight
      offsetPos.set(0.35, -0.25, 0.2).applyQuaternion(camera.quaternion).add(camera.position);
      spotLight.position.copy(offsetPos);

      desiredDir.set(currentAim.x, currentAim.y, -1).normalize();
      camQuat.copy(camera.quaternion);
      desiredDir.applyQuaternion(camQuat).normalize();

      target.position.copy(offsetPos).addScaledVector(desiredDir, 22);
      spotLight.intensity = headlampFactor * 140;

      coneMesh.position.copy(offsetPos);
      coneMesh.lookAt(target.position);
      coneMat.uniforms.uIntensity.value = headlampFactor;
      coneMesh.visible = headlampFactor > 0.02;

      uniforms.uHeadlampPos.value.copy(offsetPos);
      uniforms.uHeadlampDir.value.copy(desiredDir);
      uniforms.uHeadlampIntensity.value = headlampFactor;
    },
    dispose: () => {
      coneGeo.dispose();
      coneMat.dispose();
    },
  };
}

export interface ChallengerFinaleHandle {
  group: THREE.Group;
  update: (time: number, depth: number, cursorWorld: THREE.Vector3, pointerActive: boolean) => void;
  dispose: () => void;
}

export function createChallengerFinale(textures: ProceduralTextures): ChallengerFinaleHandle {
  const group = new THREE.Group();
  const floorY = depthToWorldY(10935) - 4;
  group.position.set(0, floorY, -14);

  const count = 2400;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const r = 2 + Math.pow(Math.random(), 0.72) * 34;
    const a = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = (Math.random() - 0.25) * 5.2;
    positions[i * 3 + 2] = Math.sin(a) * r;
    seeds[i * 3] = Math.random();
    seeds[i * 3 + 1] = 0.5 + Math.random() * 1.5;
    seeds[i * 3 + 2] = Math.random() * Math.PI * 2;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: textures.softParticle },
      uTime: { value: 0 },
      uAwaken: { value: 0 },
      uCursorLocal: { value: new THREE.Vector3(0, 0, 0) },
      uRippleStrength: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uAwaken;
      uniform vec3 uCursorLocal;
      uniform float uRippleStrength;
      varying float vGlow;
      varying float vHue;

      void main() {
        vec3 p = position;
        float dist = length(p.xz - uCursorLocal.xz);
        float wave = sin(dist * 0.75 - uTime * 3.4) * exp(-dist * 0.085);
        float nearCursor = exp(-dist * 0.14);

        p.y += sin(uTime * 0.8 + aSeed.z) * 0.25 + wave * 1.35 * uRippleStrength;
        p.xz += normalize(p.xz - uCursorLocal.xz + vec2(0.001)) * nearCursor * 0.65 * uRippleStrength;

        float basePulse = 0.16 + 0.22 * (0.5 + 0.5 * sin(uTime * 1.2 * aSeed.y + aSeed.z));
        vGlow = uAwaken * (basePulse + nearCursor * 1.45 * uRippleStrength + max(wave, 0.0) * 0.8 * uRippleStrength);
        vHue = aSeed.x;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((24.0 + 36.0 * nearCursor * uRippleStrength) / max(-mv.z, 1.0), 2.0, 14.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vGlow;
      varying float vHue;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        if (tex.a < 0.02) discard;
        vec3 cyan = vec3(0.18, 0.88, 1.0);
        vec3 violet = vec3(0.45, 0.62, 1.0);
        vec3 emerald = vec3(0.25, 1.0, 0.76);
        vec3 col = mix(cyan, vHue > 0.65 ? violet : emerald, vHue);
        gl_FragColor = vec4(col * (0.8 + vGlow), tex.a * clamp(vGlow, 0.0, 1.0));
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  return {
    group,
    update: (time, depth, cursorWorld, pointerActive) => {
      group.visible = depth > 10300;
      if (!group.visible) return;
      mat.uniforms.uTime.value = time;
      const awaken = THREE.MathUtils.smoothstep(depth, 10865, 10935);
      mat.uniforms.uAwaken.value = awaken;
      mat.uniforms.uCursorLocal.value.set(
        cursorWorld.x - group.position.x,
        0,
        cursorWorld.z - group.position.z
      );
      mat.uniforms.uRippleStrength.value = pointerActive ? 1.0 : 0.45;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface DeepFogLayersHandle {
  group: THREE.Group;
  update: (time: number, camPos: THREE.Vector3, depth: number, flightSpeedFactor: number) => void;
  dispose: () => void;
}

/**
 * Multi-depth translucent underwater fog curtains anchored around the camera corridor.
 * Breaks up flat midnight/abyssal darkness with layered teal-indigo depth AND produces
 * physical close-lens parallax sweeping past during 3-4s camera flights.
 */
export function createDeepFogLayers(uniforms: OceanUniforms): DeepFogLayersHandle {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(66, 30, 1, 1);
  const mats: THREE.ShaderMaterial[] = [];
  const meshes: Array<{ mesh: THREE.Mesh; baseZ: number; yOff: number; xOff: number; speed: number; seed: number }> = [];

  const specs = [
    { z: -9.5, y: 1.5, x: -3.2, speed: 0.24, seed: 0.4, scale: 0.95 },
    { z: -15.0, y: -3.5, x: 4.5, speed: 0.19, seed: 1.9, scale: 1.15 },
    { z: -22.5, y: 2.2, x: -5.0, speed: 0.14, seed: 3.1, scale: 1.35 },
    { z: -30.0, y: -1.8, x: 2.8, speed: 0.11, seed: 4.4, scale: 1.55 },
    { z: -39.0, y: 0.8, x: -1.5, speed: 0.08, seed: 5.7, scale: 1.85 },
    { z: -48.0, y: -0.5, x: 1.2, speed: 0.06, seed: 7.0, scale: 2.15 },
  ];

  for (const sp of specs) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uDepth: uniforms.uDepth,
        uSeed: { value: sp.seed },
        uBoost: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uDepth;
        uniform float uSeed;
        uniform float uBoost;
        varying vec2 vUv;

        void main() {
          vec2 p = vUv - 0.5;
          float rad = 1.0 - smoothstep(0.10, 0.50, length(p * vec2(1.05, 1.4)));
          float w1 = sin(vUv.x * 7.0 + uTime * 0.28 + uSeed) * 0.5 + 0.5;
          float w2 = cos(vUv.y * 5.2 - uTime * 0.22 + uSeed * 1.4) * 0.5 + 0.5;
          float w3 = sin((vUv.x + vUv.y) * 9.0 + uTime * 0.16 - uSeed) * 0.5 + 0.5;
          float wisp = pow(w1 * 0.45 + w2 * 0.35 + w3 * 0.20, 1.35);

          float tDeep = smoothstep(550.0, 1500.0, uDepth);
          float tAbyss = smoothstep(2600.0, 5200.0, uDepth);
          float ventProx = max(0.0, 1.0 - abs(uDepth - 2550.0) / 260.0);

          vec3 shallowCol = vec3(0.09, 0.42, 0.58);
          vec3 midCol = vec3(0.06, 0.26, 0.44);
          vec3 abyssCol = vec3(0.09, 0.18, 0.36);
          vec3 ventCol = vec3(0.32, 0.12, 0.05);

          vec3 col = mix(shallowCol, midCol, tDeep);
          col = mix(col, abyssCol, tAbyss);
          col = mix(col, ventCol, ventProx * 0.55);

          float alpha = rad * wisp * mix(0.045, 0.13, tDeep) * uBoost;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    mats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(sp.scale);
    mesh.renderOrder = -2;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push({ mesh, baseZ: sp.z, yOff: sp.y, xOff: sp.x, speed: sp.speed, seed: sp.seed });
  }

  return {
    group,
    update: (time, camPos, depth, flightSpeedFactor) => {
      const wrapH = 38;
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        // Slight vertical wrapping relative to camera Y so fog wisps genuinely drift past during descent/ascent
        const relY = ((m.yOff - camPos.y * (0.28 + i * 0.06)) % wrapH + wrapH * 1.5) % wrapH - wrapH * 0.5;
        m.mesh.position.set(
          camPos.x * 0.45 + m.xOff + Math.sin(time * m.speed + m.seed) * 4.2,
          camPos.y + relY,
          camPos.z + m.baseZ
        );
        mats[i].uniforms.uBoost.value = 1.0 + flightSpeedFactor * 0.85;
      }
      group.visible = depth > 12;
    },
    dispose: () => {
      geo.dispose();
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface DeepBioluminescenceHandle {
  group: THREE.Group;
  update: (time: number, camPos: THREE.Vector3, depth: number, flightSpeedFactor: number) => void;
  dispose: () => void;
}

/**
 * Multi-hue bioluminescent drifting micro-organisms (cyan, emerald-mint, electric sapphire, rare amber)
 * across twilight, midnight, abyssal, and hadal zones. Never flat dark blue.
 */
export function createDeepBioluminescence(
  textures: ProceduralTextures,
  uniforms: OceanUniforms,
  count = 460
): DeepBioluminescenceHandle {
  const group = new THREE.Group();
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 48;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 44;
    positions[i * 3 + 2] = -3 - Math.random() * 44;
    seeds[i * 4] = Math.random(); // hue selector
    seeds[i * 4 + 1] = 0.55 + Math.random() * 1.6; // pulse freq
    seeds[i * 4 + 2] = Math.random() * Math.PI * 2; // phase
    seeds[i * 4 + 3] = 0.65 + Math.random() * 1.35; // size multiplier
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const uCamPos = { value: new THREE.Vector3() };
  const uVis = { value: 0 };
  const uStreak = { value: 0 };

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: textures.softParticle },
      uTime: uniforms.uTime,
      uCamPos,
      uVis,
      uStreak,
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uVis;
      uniform float uStreak;
      varying float vAlpha;
      varying float vHue;

      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.42 * aSeed.y + aSeed.z) * 2.2;
        p.y += cos(uTime * 0.35 * aSeed.y + aSeed.z * 1.3) * 1.8;
        p.z += sin(uTime * 0.25 + aSeed.z) * 1.4;

        vec3 rel = p - uCamPos;
        rel.x = mod(rel.x + 24.0, 48.0) - 24.0;
        rel.y = mod(rel.y + 22.0, 44.0) - 22.0;
        rel.z = mod(rel.z + 25.0, 44.0) - 47.0;
        vec3 wp = uCamPos + rel;

        float flashCycle = sin(uTime * (1.1 * aSeed.y + 0.35) + aSeed.z * 5.4);
        float flash = pow(clamp(flashCycle, 0.0, 1.0), 16.0) * step(0.68, aSeed.x) * 3.8;
        float twinkle = 0.28 + 0.72 * pow(0.5 + 0.5 * sin(uTime * 1.9 * aSeed.y + aSeed.z * 3.0), 2.0) + flash;
        float dist = length(rel);
        float fade = smoothstep(46.0, 12.0, dist) * smoothstep(2.0, 5.2, dist);
        vAlpha = uVis * twinkle * fade * (0.45 + 0.55 * aSeed.x);
        vHue = aSeed.x;

        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        gl_PointSize = clamp((24.0 * aSeed.w + flash * 8.0 + uStreak * 18.0) / max(-mv.z, 1.0), 2.2, 22.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying float vHue;

      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        if (tex.a < 0.03) discard;
        vec3 cyan = vec3(0.16, 0.88, 1.0);
        vec3 mint = vec3(0.28, 1.0, 0.78);
        vec3 indigo = vec3(0.42, 0.62, 1.0);
        vec3 amber = vec3(1.0, 0.62, 0.28);
        vec3 col = vHue < 0.52 ? cyan : (vHue < 0.78 ? mint : (vHue < 0.94 ? indigo : amber));
        gl_FragColor = vec4(col * 1.25, tex.a * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  group.add(points);

  return {
    group,
    update: (_time, camPos, depth, flightSpeedFactor) => {
      uCamPos.value.copy(camPos);
      // Ramp up from twilight into midnight/abyssal/hadal peak
      const vis = THREE.MathUtils.smoothstep(depth, 280, 1200) * 0.92 + THREE.MathUtils.smoothstep(depth, 1000, 3800) * 0.25;
      uVis.value = Math.min(1.0, vis);
      uStreak.value = flightSpeedFactor;
      group.visible = uVis.value > 0.02;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface FlightTransitsHandle {
  group: THREE.Group;
  update: (
    time: number,
    camPos: THREE.Vector3,
    depth: number,
    isTraveling: boolean,
    flightProgress: number,
    flightDirection: 1 | -1
  ) => void;
  dispose: () => void;
}

/**
 * Translucent pelagic silhouettes (glide wing, streamlined fish school, deep jelly, ribbon drift)
 * that cross horizontally across the camera frame mid-flight between stops, reversing smoothly
 * when scrolling backward. Zero dark fades, pure living water column.
 */
export function createFlightTransits(uniforms: OceanUniforms): FlightTransitsHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1. Sleek curved fish/dart silhouette shape
  const fishShape = new THREE.Shape();
  fishShape.moveTo(0.85, 0);
  fishShape.quadraticCurveTo(0.25, 0.34, -0.45, 0.14);
  fishShape.lineTo(-0.88, 0.36);
  fishShape.lineTo(-0.68, 0);
  fishShape.lineTo(-0.88, -0.36);
  fishShape.lineTo(-0.45, -0.14);
  fishShape.quadraticCurveTo(0.25, -0.34, 0.85, 0);
  const fishGeo = new THREE.ShapeGeometry(fishShape);
  geos.push(fishGeo);

  // 2. Wide gliding manta/ray wing silhouette
  const wingShape = new THREE.Shape();
  wingShape.moveTo(1.2, 0.02);
  wingShape.quadraticCurveTo(0.35, 0.36, -0.15, 0.92);
  wingShape.quadraticCurveTo(-0.42, 0.34, -0.58, 0.08);
  wingShape.lineTo(-1.75, 0.02);
  wingShape.lineTo(-0.58, -0.06);
  wingShape.quadraticCurveTo(-0.35, -0.34, -0.12, -0.82);
  wingShape.quadraticCurveTo(0.35, -0.30, 1.2, 0.02);
  const wingGeo = new THREE.ShapeGeometry(wingShape);
  geos.push(wingGeo);

  // 3. Soft velocity-stretched water current streak
  const streakGeo = new THREE.PlaneGeometry(0.08, 2.8);
  geos.push(streakGeo);

  interface Cruiser {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseZ: number;
    baseY: number;
    dirX: 1 | -1;
    tOffset: number;
    speedMul: number;
    baseScale: number;
    isWing?: boolean;
  }

  const cruisers: Cruiser[] = [];
  const specs: Array<{ geo: THREE.BufferGeometry; z: number; y: number; dirX: 1 | -1; tOff: number; spd: number; sc: number; wing?: boolean }> = [
    { geo: wingGeo, z: -13.5, y: 0.9, dirX: -1, tOff: 0.06, spd: 1.15, sc: 2.3, wing: true },
    { geo: fishGeo, z: -9.5, y: -1.6, dirX: 1, tOff: 0.14, spd: 1.45, sc: 1.05 },
    { geo: fishGeo, z: -10.8, y: -1.1, dirX: 1, tOff: 0.18, spd: 1.38, sc: 0.85 },
    { geo: fishGeo, z: -11.4, y: -2.0, dirX: 1, tOff: 0.21, spd: 1.42, sc: 0.92 },
    { geo: fishGeo, z: -16.5, y: 2.2, dirX: -1, tOff: 0.32, spd: 1.25, sc: 1.45 },
    { geo: fishGeo, z: -17.2, y: 2.6, dirX: -1, tOff: 0.36, spd: 1.22, sc: 1.15 },
    { geo: wingGeo, z: -20.5, y: -2.4, dirX: 1, tOff: 0.44, spd: 1.08, sc: 2.8, wing: true },
    { geo: fishGeo, z: -12.0, y: 1.5, dirX: -1, tOff: 0.56, spd: 1.35, sc: 0.95 },
  ];

  for (const sp of specs) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x0b3954,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mats.push(mat);
    const mesh = new THREE.Mesh(sp.geo, mat);
    mesh.scale.set(sp.sc * sp.dirX, sp.sc, sp.sc);
    mesh.renderOrder = -1;
    group.add(mesh);
    cruisers.push({
      mesh,
      mat,
      baseZ: sp.z,
      baseY: sp.y,
      dirX: sp.dirX,
      tOffset: sp.tOff,
      speedMul: sp.spd,
      baseScale: sp.sc,
      isWing: sp.wing,
    });
  }

  // Close-passing hydrodynamic water streaks anchored around the camera cylinder during flight
  const streakCount = 44;
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0x7fdcf2,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  mats.push(streakMat);
  const streaks = new THREE.InstancedMesh(streakGeo, streakMat, streakCount);
  streaks.frustumCulled = false;
  streaks.renderOrder = 6;
  const streakSeeds = Array.from({ length: streakCount }, () => ({
    x: (Math.random() - 0.5) * 18,
    y: (Math.random() - 0.5) * 20,
    z: -2.2 - Math.random() * 14,
    speed: 0.9 + Math.random() * 1.4,
    phase: Math.random(),
    scaleY: 0.55 + Math.random() * 1.35,
  }));
  const _d = new THREE.Object3D();
  group.add(streaks);

  const _colShallow = new THREE.Color(0x0c4f73);
  const _colTwilight = new THREE.Color(0x0c3454);
  const _colDeep = new THREE.Color(0x1f6e8c);
  const _colMix = new THREE.Color();

  void uniforms;

  return {
    group,
    update: (time, camPos, depth, isTraveling, flightProgress, flightDirection) => {
      if (!isTraveling) {
        group.visible = false;
        return;
      }
      group.visible = true;
      const env = Math.sin(Math.max(0, Math.min(1, flightProgress)) * Math.PI);
      const tTw = THREE.MathUtils.smoothstep(depth, 160, 750);
      const tDeep = THREE.MathUtils.smoothstep(depth, 850, 2200);
      _colMix.copy(_colShallow).lerp(_colTwilight, tTw).lerp(_colDeep, tDeep);

      for (const c of cruisers) {
        // Reversing scroll smoothly reverses each crossing creature along the same path
        const u = ((flightProgress * c.speedMul - c.tOffset) * 1.45) + 0.5;
        const xSpan = Math.abs(c.baseZ) * 1.55 + 6.5;
        const x = (u - 0.5) * 2 * xSpan * c.dirX;
        const localFade = Math.max(0, 1 - Math.abs(x) / xSpan);
        c.mesh.position.set(
          camPos.x + x,
          camPos.y + c.baseY + Math.sin(time * 2.2 + c.tOffset * 10) * 0.45 + (flightDirection === 1 ? -0.8 : 0.8) * (u - 0.5),
          camPos.z + c.baseZ
        );
        c.mesh.rotation.z = (flightDirection === 1 ? -0.06 : 0.08) * c.dirX + (c.isWing ? Math.sin(time * 3.1 + c.tOffset * 8) * 0.06 : 0);
        c.mesh.scale.set(
          c.baseScale * c.dirX,
          c.baseScale * (c.isWing ? 1 + Math.sin(time * 3.2 + c.tOffset * 6) * 0.14 : 1),
          c.baseScale
        );
        c.mat.color.copy(_colMix);
        c.mat.opacity = env * Math.pow(localFade, 0.7) * (depth > 900 ? 0.28 : 0.36);
      }

      // Close translucent water streaks zipping past lens (upward on descend, downward on reverse ascend)
      streakMat.opacity = env * (depth > 1100 ? 0.18 : 0.14);
      streakMat.color.setHex(depth > 950 ? 0x67d8f5 : 0xb2eeff);
      for (let i = 0; i < streakCount; i++) {
        const s = streakSeeds[i];
        const cycle = ((s.phase + flightProgress * 3.2 * s.speed * flightDirection) % 1 + 1) % 1;
        const sy = (cycle - 0.5) * 22;
        _d.position.set(camPos.x + s.x, camPos.y + sy, camPos.z + s.z);
        _d.rotation.set(0, 0, Math.sin(time * 0.5 + i) * 0.04);
        _d.scale.set(1, s.scaleY * (0.45 + env * 1.15), 1);
        _d.updateMatrix();
        streaks.setMatrixAt(i, _d.matrix);
      }
      streaks.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface CursorBubbleWakeHandle {
  group: THREE.Group;
  update: (
    time: number,
    dt: number,
    camera: THREE.PerspectiveCamera,
    depth: number,
    pointerNDC: THREE.Vector2,
    pointerSpeed: number,
    pointerActive: boolean,
    pixelRatio?: number
  ) => void;
  dispose: () => void;
}

export function createCursorBubbleWake(
  uniforms: OceanUniforms
): CursorBubbleWakeHandle {
  const group = new THREE.Group();
  const count = 640;

  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  // aData: [life (0..maxLife), maxLife, baseSize, seed]
  const aData = new Float32Array(count * 4);

  // Initialize all particles inactive below camera view
  for (let i = 0; i < count; i++) {
    positions[i * 3] = 0;
    positions[i * 3 + 1] = -9999;
    positions[i * 3 + 2] = 0;
    aData[i * 4] = 0;
    aData[i * 4 + 1] = 1.0;
    aData[i * 4 + 2] = 0.5;
    aData[i * 4 + 3] = Math.random();
  }

  const posAttr = new THREE.BufferAttribute(positions, 3);
  const dataAttr = new THREE.BufferAttribute(aData, 4);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aData', dataAttr);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uDepth: uniforms.uDepth,
      uPixelRatio: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
    vertexShader: `
      attribute vec4 aData; // life, maxLife, baseSize, seed
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAge;
      varying float vAlphaEnv;
      varying float vSeed;

      void main() {
        float lifeFrac = clamp(aData.x / max(aData.y, 0.001), 0.0, 1.0); // 1 -> 0
        vAge = 1.0 - lifeFrac; // 0 -> 1
        vSeed = aData.w;

        // Quick crisp birth, gentle lingering fade as bubbles rise and dissolve
        float fadeIn = smoothstep(0.0, 0.09, vAge);
        float fadeOut = smoothstep(0.0, 0.42, lifeFrac);
        vAlphaEnv = fadeIn * fadeOut;

        // Subtle real-bubble lateral zigzag wobble in rising column
        vec3 p = position;
        float wobbleAmp = 0.018 * (0.35 + vAge * 0.85);
        p.x += sin(uTime * (5.5 + vSeed * 4.5) + vSeed * 42.0) * wobbleAmp;
        p.z += cos(uTime * (4.8 + vSeed * 3.8) + vSeed * 27.0) * wobbleAmp * 0.6;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(-mv.z, 0.1);

        // Micro-bubble expansion slightly with ascent, DPR-scaled for identical crisp CSS size
        float expand = 0.88 + vAge * 0.34;
        float cssSize = (aData.z * expand * 26.0) / dist;
        gl_PointSize = clamp(cssSize * uPixelRatio, 2.5 * uPixelRatio, 15.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uDepth;
      varying float vAge;
      varying float vAlphaEnv;
      varying float vSeed;

      void main() {
        if (vAlphaEnv <= 0.005) discard;
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p);
        if (r > 0.5) discard;

        // Real ocean air micro-bubble optics:
        // crisp refractive outer meniscus + translucent inner cavity + sharp specular glint
        float outerEdge = smoothstep(0.5, 0.34, r);
        float rim = smoothstep(0.22, 0.40, r) * outerEdge;
        float cavity = (1.0 - smoothstep(0.0, 0.38, r)) * 0.22;
        float glint = smoothstep(0.14, 0.0, length(p - vec2(-0.14, 0.15)));
        float glint2 = smoothstep(0.10, 0.0, length(p - vec2(0.16, -0.17))) * 0.42;

        float tDeep = smoothstep(220.0, 1200.0, uDepth);

        // Sunlit: silvery-white micro-bubbles with subtle cool blue-teal refractive rim (readable on bright cyan!)
        vec3 shallowRim = vec3(0.76, 0.94, 1.0);
        vec3 shallowBase = vec3(0.14, 0.44, 0.62);
        vec3 shallowCol = mix(shallowBase, shallowRim, clamp(rim * 1.15 + cavity * 0.5, 0.0, 1.0));
        shallowCol = mix(shallowCol, vec3(1.0, 1.0, 1.0), clamp(glint * 0.95 + glint2 * 0.65, 0.0, 1.0));

        // Deep: crisp translucent air bubbles + triggered cyan/emerald bioluminescent shimmer
        vec3 bioTint = mix(vec3(0.24, 0.90, 1.0), vec3(0.32, 1.0, 0.80), vSeed);
        vec3 deepCol = mix(bioTint * 0.65, vec3(0.88, 0.98, 1.0), clamp(rim * 0.75 + glint * 0.95, 0.0, 1.0));

        vec3 finalCol = mix(shallowCol, deepCol, tDeep);
        float alpha = (rim * 0.82 + cavity * 0.45 + glint * 0.95 + glint2 * 0.45) * vAlphaEnv;
        alpha = clamp(alpha, 0.0, 0.92);

        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 12;
  group.add(points);

  let ringIndex = 0;
  const _spawnWorld = new THREE.Vector3();
  const _rayDir = new THREE.Vector3();
  const _segNDC = new THREE.Vector2();
  const _camRight = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const prevNDC = new THREE.Vector2();
  let hasPrev = false;

  return {
    group,
    update: (_time, dt, camera, _depth, pointerNDC, _pointerSpeed, pointerActive, pixelRatio = 1) => {
      mat.uniforms.uPixelRatio.value = pixelRatio;

      if (pointerActive) {
        if (!hasPrev) {
          prevNDC.copy(pointerNDC);
          hasPrev = true;
        }

        const dX = pointerNDC.x - prevNDC.x;
        const dY = pointerNDC.y - prevNDC.y;
        const segLen = Math.hypot(dX, dY);

        // Emit aerated micro-bubbles continuously along the cursor sweep segment
        if (segLen > 0.002) {
          camera.updateMatrixWorld();
          // Camera screen-space basis for perpendicular vortex scatter
          _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
          _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
          const dirX = dX / segLen;
          const dirY = dY / segLen;
          const perpX = -dirY;
          const perpY = dirX;

          // Dense fizzy stream scales smoothly from gentle ripples to rapid thrashing
          const spawnCount = Math.min(28, Math.max(3, Math.floor(segLen * 240)));

          for (let s = 0; s < spawnCount; s++) {
            const idx = ringIndex;
            ringIndex = (ringIndex + 1) % count;

            const t = spawnCount > 1 ? s / (spawnCount - 1) : 1;
            const jitter = (Math.random() - 0.5) * (0.04 + Math.min(0.14, segLen * 0.65));
            const alongJitter = (Math.random() - 0.5) * 0.02;

            _segNDC.set(
              prevNDC.x + dX * t + perpX * jitter + dirX * alongJitter,
              prevNDC.y + dY * t + perpY * jitter + dirY * alongJitter
            );

            // Place bubbles at varied shallow depths (2.2m to 3.7m) in front of the lens
            const planeDist = 2.2 + Math.random() * 1.5;
            _rayDir.set(_segNDC.x, _segNDC.y, 0.5).unproject(camera).sub(camera.position).normalize();
            _spawnWorld.copy(camera.position).addScaledVector(_rayDir, planeDist);

            positions[idx * 3] = _spawnWorld.x;
            positions[idx * 3 + 1] = _spawnWorld.y;
            positions[idx * 3 + 2] = _spawnWorld.z;

            // Hydrodynamic impulse: dragged slightly along sweep + thrown radially by eddy swirl + buoyancy
            const swirlSide = (Math.random() - 0.5) * (0.85 + Math.min(2.6, segLen * 14));
            const forwardPush = 0.25 + Math.random() * 0.45;
            const vxScreen = dirX * forwardPush * Math.min(3.0, segLen * 18) + perpX * swirlSide;
            const vyScreen = dirY * forwardPush * Math.min(3.0, segLen * 18) + perpY * swirlSide;
            const buoy = 0.36 + Math.random() * 0.72; // crisp upward bubble drift

            velocities[idx * 3] = _camRight.x * vxScreen + _camUp.x * vyScreen;
            velocities[idx * 3 + 1] = _camRight.y * vxScreen + _camUp.y * vyScreen + buoy;
            velocities[idx * 3 + 2] = _camRight.z * vxScreen + _camUp.z * vyScreen + (Math.random() - 0.5) * 0.35;

            const isMicro = Math.random() < 0.78;
            const lifeSec = isMicro
              ? 0.65 + Math.random() * 1.05
              : 0.95 + Math.random() * 1.35;
            aData[idx * 4] = lifeSec;
            aData[idx * 4 + 1] = lifeSec;
            // Small, realistic ocean micro-bubbles (78% tiny fizzy specks, 22% fine aerated bubbles)
            aData[idx * 4 + 2] = isMicro
              ? 0.28 + Math.random() * 0.42
              : 0.72 + Math.random() * 0.52;
            aData[idx * 4 + 3] = Math.random();
          }
        }

        prevNDC.copy(pointerNDC);
      } else {
        hasPrev = false;
      }

      // Physics update: viscous water drag + continuous buoyant lift
      const dragFactor = Math.exp(-dt * 2.9);
      let anyAlive = false;

      for (let i = 0; i < count; i++) {
        if (aData[i * 4] > 0) {
          anyAlive = true;
          aData[i * 4] = Math.max(0, aData[i * 4] - dt);

          velocities[i * 3] *= dragFactor;
          velocities[i * 3 + 1] = velocities[i * 3 + 1] * dragFactor + dt * 0.48;
          velocities[i * 3 + 2] *= dragFactor;

          positions[i * 3] += velocities[i * 3] * dt;
          positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
          positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;

          if (aData[i * 4] <= 0) {
            positions[i * 3 + 1] = -9999;
          }
        }
      }

      if (anyAlive || pointerActive) {
        posAttr.needsUpdate = true;
        dataAttr.needsUpdate = true;
      }
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

