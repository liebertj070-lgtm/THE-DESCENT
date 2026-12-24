import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { audioEngine } from '../audio/AudioEngine';
import { depthToWorldY, getOceanPhysics } from '../data/descent';
import { FILM_STOPS } from '../data/stops';
import {
  createChallengerFinale,
  createCursorBubbleWake,
  createDeepBioluminescence,
  createDeepFogLayers,
  createDistantSilhouettes,
  createFlightTransits,
  createGodRays,
  createHeadlampRig,
  createMarineSnow,
  createOceanAtmosphereDome,
  createWaterSurface,
  preloadBackdropPlate,
} from '../scene/environment';
import { ModelKey } from '../scene/modelLoader';
import { getRegisteredReticles } from '../scene/reticleBridge';
import { createOceanUniforms, UnderwaterLensShader } from '../scene/shaders';
import { createProceduralTextures } from '../scene/textures';
import { buildOceanZones } from '../scene/zones';
import { ResolvedQuality, useDiveStore } from '../store/useDiveStore';

function detectSoftwareWebGL(): { isSoftwareGl: boolean; supported: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return { isSoftwareGl: true, supported: false };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { isSoftwareGl, supported: true };
  } catch {
    return { isSoftwareGl: true, supported: false };
  }
}

function resolveAutoQuality(): ResolvedQuality {
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency || 4;
  if (isMobile || cores <= 4) return 'medium';
  return 'high';
}

export function DiveScene() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const qualitySetting = useDiveStore((s) => s.qualitySetting);
  const setResolvedQuality = useDiveStore((s) => s.setResolvedQuality);
  const setSceneReady = useDiveStore((s) => s.setSceneReady);
  const setLoadProgress = useDiveStore((s) => s.setLoadProgress);
  const setLoadStatus = useDiveStore((s) => s.setLoadStatus);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { isSoftwareGl, supported } = detectSoftwareWebGL();
    if (!supported) {
      setSceneReady(true);
      return;
    }

    const resolvedQuality: ResolvedQuality =
      qualitySetting === 'auto' ? resolveAutoQuality() : qualitySetting;
    setResolvedQuality(resolvedQuality);

    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const dprCap =
      isSoftwareGl || resolvedQuality === 'low' ? 1 : isMobile ? 1.25 : 1.5;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && resolvedQuality !== 'low',
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.shadowMap.enabled = false;

    const canvasEl = renderer.domElement;
    canvasEl.style.display = 'block';
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(canvasEl);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    canvasEl.addEventListener('webglcontextlost', handleContextLost);

    setLoadStatus('INITIALIZING WEBGL');
    setLoadProgress(12);

    const scene = new THREE.Scene();
    const fogColor = new THREE.Color('#2779a7');
    scene.background = fogColor.clone();
    const fog = new THREE.FogExp2(fogColor.getHex(), 0.015);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(
      56,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      260
    );
    camera.position.set(0, 2.8, 8);

    // Mandatory studio environment reflection for wet skin, eyes, metallic wreck & minerals
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Sunlit pale-ice directional key + steel-cyan/abyssal-navy Hemisphere fill
    const sunKey = new THREE.DirectionalLight(0xd9f2f7, 2.25);
    sunKey.position.set(18, 60, 12);
    scene.add(sunKey);

    const hemiFill = new THREE.HemisphereLight(0x37b6de, 0x03263f, 1.2);
    scene.add(hemiFill);

    setLoadStatus('GENERATING TEXTURES');
    setLoadProgress(22);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);
    const uniforms = createOceanUniforms();

    // Core environment systems
    const oceanDome = createOceanAtmosphereDome(uniforms);
    scene.add(oceanDome.mesh);

    const distantSilhouettes = createDistantSilhouettes(uniforms);
    scene.add(distantSilhouettes.group);

    const waterSurface = createWaterSurface(uniforms);
    scene.add(waterSurface.group);

    const godRays = createGodRays(uniforms);
    scene.add(godRays.group);

    const snowCount =
      resolvedQuality === 'high' ? 1900 : resolvedQuality === 'medium' ? 1150 : 540;
    const marineSnow = createMarineSnow(textures, uniforms, snowCount);
    scene.add(marineSnow.group);

    const deepFogLayers = createDeepFogLayers(uniforms);
    scene.add(deepFogLayers.group);

    const bioCount = resolvedQuality === 'high' ? 520 : resolvedQuality === 'medium' ? 320 : 180;
    const deepBio = createDeepBioluminescence(textures, uniforms, bioCount);
    scene.add(deepBio.group);

    const flightTransits = createFlightTransits(uniforms);
    scene.add(flightTransits.group);

    const headlamp = createHeadlampRig(uniforms);
    scene.add(headlamp.spotLight);
    scene.add(headlamp.target);
    scene.add(headlamp.coneMesh);
    headlamp.spotLight.target = headlamp.target;

    setLoadStatus('BUILDING OCEAN ZONES');
    setLoadProgress(32);

    const oceanZones = buildOceanZones(textures, uniforms, resolvedQuality, maxAniso);
    scene.add(oceanZones.root);

    const finaleField = createChallengerFinale(textures);
    scene.add(finaleField.group);

    const cursorBubbleWake = createCursorBubbleWake(uniforms);
    scene.add(cursorBubbleWake.group);

    // Post-processing stack (skipped on software WebGL or low tier for guaranteed responsiveness)
    const usePost = !isSoftwareGl && resolvedQuality !== 'low';
    const composer = usePost ? new EffectComposer(renderer) : null;
    let lensPass: ShaderPass | null = null;
    let bloomPass: UnrealBloomPass | null = null;

    if (composer) {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      composer.addPass(new RenderPass(scene, camera));
      // Cap bloom buffer resolution to max 512x288 (1/4 resolution) for rich glow & smooth GPU fillrate
      const bloomW = Math.min(512, Math.max(160, Math.floor(w * 0.28)));
      const bloomH = Math.min(288, Math.max(90, Math.floor(h * 0.28)));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(bloomW, bloomH),
        resolvedQuality === 'medium' ? 0.48 : 0.56,
        resolvedQuality === 'medium' ? 0.42 : 0.52,
        0.58
      );
      composer.addPass(bloomPass);
      composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));

      lensPass = new ShaderPass(UnderwaterLensShader);
      lensPass.uniforms.tLensDirt.value = textures.lensDirt;
      composer.addPass(lensPass);
    }

    if (!isSoftwareGl) {
      setLoadStatus('COMPILING SHADERS');
      renderer.compile(scene, camera);
    }

    setLoadProgress(38);

    // Game-style staged asset preloading: load opening backdrops, all Sunlit 3D GLB models
    // (Stops 0–3), and Twilight hero models (Stops 4–6, desktop/medium/high) BEFORE unlocking
    // the title gate so diving in feels smooth and stutter-free, with a safety timeout so slow
    // networks never hang indefinitely.
    let loaderCancelled = false;
    const withTimeout = (promise: Promise<void>, ms: number) =>
      Promise.race([
        promise,
        new Promise<void>((resolve) => window.setTimeout(resolve, ms)),
      ]);

    const runPreloadSequence = async () => {
      if (isSoftwareGl) {
        setLoadProgress(100);
        setLoadStatus('READY TO DIVE');
        setSceneReady(true);
        return;
      }

      // Stage 1: Opening backdrop plates (38% → 48%)
      setLoadStatus('LOADING ATMOSPHERE');
      const plates = [
        '/assets/descent/title-surface.jpg',
        '/assets/descent/zone-sunlit.jpg',
        '/assets/descent/zone-twilight.jpg',
      ];
      let platesDone = 0;
      await withTimeout(
        Promise.all(
          plates.map(async (url) => {
            await preloadBackdropPlate(url);
            platesDone += 1;
            if (!loaderCancelled) {
              setLoadProgress(38 + Math.round((platesDone / plates.length) * 10));
            }
          })
        ).then(() => undefined),
        4500
      );
      if (loaderCancelled) return;

      // Stage 2: All 4 Sunlit hero & ambient GLBs — covers Stops 0, 1, 2 & 3 (~5.8 MB, 48% → 80%)
      setLoadStatus('LOADING SUNLIT MODELS');
      const sunlitKeys: ModelKey[] = [
        'green-sea-turtle',
        'giant-manta-ray',
        'humpback-whale',
        'whale-shark',
      ];
      await withTimeout(
        oceanZones.preloadModels(sunlitKeys, (fraction) => {
          if (!loaderCancelled) {
            setLoadProgress(48 + Math.round(fraction * 32));
          }
        }),
        9500
      );
      if (loaderCancelled) return;

      // Pre-mount Sunlit hero GLBs directly behind the loader so frame 1 of the dive has zero hitch
      oceanZones.mountZoneImmediate('sunlit');

      // Stage 3: Key Twilight hero GLBs — covers Stops 4, 5 & 6 (~5.0 MB, 80% → 96%)
      // Skipped on 'low' tier so low-end/mobile devices still open rapidly.
      if (resolvedQuality !== 'low') {
        setLoadStatus('WARMING TWILIGHT ZONE');
        const twilightKeys: ModelKey[] = [
          'lions-mane-jellyfish',
          'moon-jellyfish',
          'giant-squid',
        ];
        await withTimeout(
          oceanZones.preloadModels(twilightKeys, (fraction) => {
            if (!loaderCancelled) {
              setLoadProgress(80 + Math.round(fraction * 16));
            }
          }),
          9000
        );
        if (loaderCancelled) return;
      }

      setLoadStatus('READY TO DIVE');
      setLoadProgress(100);
      setSceneReady(true);
    };

    void runPreloadSequence();

    // Preload next stop's zone models once settled on a stop (zero network/parse contention during flight!)
    const unsubFlight = useDiveStore.subscribe((state, prevState) => {
      if (!state.isTraveling && prevState.isTraveling) {
        const nextStopIdx = Math.min(FILM_STOPS.length - 1, state.sectionIndex + 1);
        const curStop = FILM_STOPS[state.sectionIndex];
        const nextStop = FILM_STOPS[nextStopIdx];
        if (nextStop && curStop && nextStop.zoneId !== curStop.zoneId) {
          oceanZones.preloadForStop(nextStopIdx);
        }
      }
    });

    // Interaction state (pointer NDC, raycasting)
    const pointerNDC = new THREE.Vector2(0, 0);
    let pointerActive = false;
    const raycaster = new THREE.Raycaster();
    let lastHoverCheck = 0;

    const isObjectEffectivelyVisible = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    const getVisibleClickables = () =>
      oceanZones.clickables.filter((obj) => isObjectEffectivelyVisible(obj));

    let cachedRect = canvasEl.getBoundingClientRect();

    const onPointerMove = (e: PointerEvent) => {
      const rw = cachedRect.width || 1;
      const rh = cachedRect.height || 1;
      pointerNDC.x = ((e.clientX - cachedRect.left) / rw) * 2 - 1;
      pointerNDC.y = -((e.clientY - cachedRect.top) / rh) * 2 + 1;
      pointerActive = true;

      // Skip hover raycasts during camera flight and throttle to ~8Hz when settled
      const now = performance.now();
      if (now - lastHoverCheck > 120 && !useDiveStore.getState().isTraveling) {
        lastHoverCheck = now;
        const visibleTargets = getVisibleClickables();
        if (visibleTargets.length === 0) {
          canvasEl.style.cursor = 'crosshair';
          useDiveStore.getState().setHoveredCreatureId(null);
          return;
        }
        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(visibleTargets, true);
        const hitCreature = hits.find((h) => h.object.userData?.creatureId);
        canvasEl.style.cursor = hitCreature ? 'pointer' : 'crosshair';
        useDiveStore
          .getState()
          .setHoveredCreatureId(
            hitCreature ? (hitCreature.object.userData.creatureId as string) : null
          );
      }
    };

    const onPointerLeave = () => {
      pointerActive = false;
      canvasEl.style.cursor = 'crosshair';
      useDiveStore.getState().setHoveredCreatureId(null);
    };

    const onPointerDown = (e: PointerEvent) => {
      const rw = cachedRect.width || 1;
      const rh = cachedRect.height || 1;
      const clickNDC = new THREE.Vector2(
        ((e.clientX - cachedRect.left) / rw) * 2 - 1,
        -((e.clientY - cachedRect.top) / rh) * 2 + 1
      );
      pointerNDC.copy(clickNDC);
      pointerActive = true;

      const visibleTargets = getVisibleClickables();
      if (visibleTargets.length === 0) return;

      raycaster.setFromCamera(clickNDC, camera);
      const hits = raycaster.intersectObjects(visibleTargets, true);
      const hit = hits.find((h) => h.object.userData?.creatureId);
      if (hit) {
        useDiveStore.getState().selectCreature(hit.object.userData.creatureId as string);
      }
    };

    canvasEl.addEventListener('pointermove', onPointerMove);
    canvasEl.addEventListener('pointerleave', onPointerLeave);
    canvasEl.addEventListener('pointerdown', onPointerDown);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) {
        composer.setSize(w, h);
        composer.setPixelRatio(currentDpr);
      }
      if (bloomPass) {
        const bw = Math.min(512, Math.max(160, Math.floor(w * 0.28)));
        const bh = Math.min(288, Math.max(90, Math.floor(h * 0.28)));
        bloomPass.resolution.set(bw, bh);
      }
      cachedRect = canvasEl.getBoundingClientRect();
    };
    window.addEventListener('resize', onResize);

    // Pre-allocated animation loop math objects (zero GC)
    const clock = new THREE.Clock();
    const _bgAbyss = new THREE.Color('#041e35');
    const _bgDeep = new THREE.Color('#062e4d');
    const _bgTwilight = new THREE.Color('#094266');
    const _bgShallow = new THREE.Color('#2779a7');
    const _bgSurface = new THREE.Color('#37B6DE');
    const _bgSteel = new THREE.Color('#0B5A86');
    const _bgSunlitLow = new THREE.Color('#1B93C4');
    const _targetBg = new THREE.Color();
    const _cursorWorld = new THREE.Vector3();
    const _rayDir = new THREE.Vector3();
    const _reticlePos = new THREE.Vector3();

    let smoothedY = 2.8;
    let smoothedPx = 0;
    let smoothedPy = 0;
    let smoothedThrash = 0;
    const _lastPointerNDC = new THREE.Vector2();
    const _fluidCursorVel = new THREE.Vector2();
    let prevDepth = 0;
    let frameId = 0;
    let disposed = false;

    // Adaptive DPR downscaling state for sustained low FPS under auto quality
    let currentDpr = Math.min(window.devicePixelRatio || 1, dprCap);
    let perfFrameCount = 0;
    let perfFrameSumMs = 0;

    // Software WebGL frame pacing helper per Three.js skill §2.3
    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) return;
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;

      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = clock.getElapsedTime();
      const state = useDiveStore.getState();

      const depth = state.depth;
      const physics = getOceanPhysics(depth);

      // Update shared shader uniforms
      uniforms.uTime.value = elapsed;
      uniforms.uDepth.value = depth;
      uniforms.uAbsorptionRGB.value.set(
        physics.redRatio,
        physics.greenRatio,
        physics.blueRatio
      );
      const sunNorm = Math.max(0, Math.min(1, physics.lightPercent / 100));
      uniforms.uSunIntensity.value = sunNorm;
      uniforms.uCausticsStrength.value = Math.max(0, 1 - depth / 145) * (depth > 0.2 ? 1 : 0.35);

      // Dynamic continuous underwater color & fog blending (Phase 1 palette anchored at #2779a7)
      if (!state.diveStarted && depth < 1.2) {
        _targetBg.copy(_bgSurface).lerp(_bgSunlitLow, Math.max(0, depth / 1.2));
      } else if (depth < 65) {
        _targetBg.copy(_bgSunlitLow).lerp(_bgShallow, depth / 65);
      } else if (depth < 200) {
        _targetBg.copy(_bgShallow).lerp(_bgSteel, (depth - 65) / 135);
      } else if (depth < 1000) {
        _targetBg.copy(_bgSteel).lerp(_bgTwilight, (depth - 200) / 800);
      } else if (depth < 4000) {
        _targetBg.copy(_bgTwilight).lerp(_bgDeep, (depth - 1000) / 3000);
      } else {
        _targetBg.copy(_bgDeep).lerp(_bgAbyss, Math.min(1, (depth - 4000) / 5000));
      }
      (scene.background as THREE.Color).copy(_targetBg);
      fog.color.copy(_targetBg);

      let targetFogDensity = 0.024;
      if (depth < 2) {
        targetFogDensity = THREE.MathUtils.lerp(0.004, 0.012, depth / 2);
      } else if (depth < 200) {
        targetFogDensity = THREE.MathUtils.lerp(0.012, 0.015, (depth - 2) / 198);
      } else if (depth < 1000) {
        targetFogDensity = THREE.MathUtils.lerp(0.015, 0.021, (depth - 200) / 800);
      } else if (depth < 4000) {
        targetFogDensity = THREE.MathUtils.lerp(0.021, 0.025, (depth - 1000) / 3000);
      }
      fog.density = THREE.MathUtils.damp(fog.density, targetFogDensity, 4.5, dt);

      if (bloomPass) {
        const darkFactor = THREE.MathUtils.clamp((depth - 120) / 900, 0, 1);
        const finaleBoost = THREE.MathUtils.clamp((depth - 10400) / 535, 0, 1) * 0.14;
        bloomPass.strength = THREE.MathUtils.lerp(0.36, 0.78, darkFactor) + finaleBoost;
      }

      // Scale sunlight & ambient fill with depth (keep rich ocean floor light so silhouettes & relief pop)
      sunKey.intensity = 2.55 * sunNorm;
      hemiFill.intensity = 0.28 + 1.15 * sunNorm;

      // Camera target vertical coordinate — direct live tracking during curved flight
      const desiredY = !state.diveStarted && depth < 1 ? 2.6 : depthToWorldY(depth);
      smoothedY = state.isTraveling
        ? THREE.MathUtils.damp(smoothedY, desiredY, 14.0, dt)
        : THREE.MathUtils.damp(smoothedY, desiredY, 6.2, dt);

      const depthVel = Math.abs(depth - prevDepth) / Math.max(dt, 0.001);
      prevDepth = depth;

      // True 3D curved flight arc with banking, Z-dive lunge, and exact reverse-scroll mirroring
      const flying = state.isTraveling;
      const ft = Math.max(0, Math.min(1, state.flightProgress));
      const fDir = state.flightDirection;
      const segKey = Math.min(state.flightFromIndex, state.flightToIndex);
      const curveSide = segKey % 2 === 0 ? 1 : -1;
      // u traverses 0->1 forward, 1->0 when reversing so reverse scroll retraces the exact same curve!
      const u = fDir === 1 ? ft : 1 - ft;
      const arcEnv = flying ? Math.sin(ft * Math.PI) : 0;
      const curveX = flying
        ? (Math.sin(u * Math.PI) * 4.4 * curveSide + Math.sin(u * Math.PI * 2) * 1.15 * curveSide)
        : 0;
      const curveZ = flying ? -Math.sin(u * Math.PI) * 6.8 : 0;
      const curveBank = flying
        ? Math.cos(u * Math.PI) * 0.145 * curveSide * fDir * arcEnv
        : 0;
      const curveYaw = flying
        ? -Math.sin(u * Math.PI) * 0.095 * curveSide * fDir
        : 0;
      const curvePitch = flying
        ? (fDir === 1 ? -0.21 : 0.19) * arcEnv
        : 0;

      // Gentle documentary handheld sway + viscous fluid drag + vent rumble shake (~2550m)
      const swayAmp = flying ? 0.1 : 0.24;
      const ventProximity = Math.max(0, 1 - Math.abs(depth - 2550) / 170);
      const shakeAmp = ventProximity * 0.14;

      const curPx = pointerActive ? pointerNDC.x : 0;
      const curPy = pointerActive ? pointerNDC.y : 0;
      const rawDx = (curPx - _lastPointerNDC.x) / Math.max(dt, 0.001);
      const rawDy = (curPy - _lastPointerNDC.y) / Math.max(dt, 0.001);
      _lastPointerNDC.set(curPx, curPy);

      const pointerSpeed = pointerActive ? Math.hypot(rawDx, rawDy) : 0;
      _fluidCursorVel.x = THREE.MathUtils.damp(_fluidCursorVel.x, rawDx * 0.034, 12.0, dt);
      _fluidCursorVel.y = THREE.MathUtils.damp(_fluidCursorVel.y, rawDy * 0.034, 12.0, dt);

      // Thrash intensity scales smoothly when whipping the cursor through water (0..1)
      const rawThrash = Math.min(1.0, pointerSpeed * 0.28);
      smoothedThrash = THREE.MathUtils.damp(
        smoothedThrash,
        rawThrash,
        rawThrash > smoothedThrash ? 16.0 : 4.5,
        dt
      );

      // Viscous camera lag: damp camera parallax smoothly so the viewport feels immersed in water
      // rather than rigidly snapping to the mouse like a flat screen
      smoothedPx = THREE.MathUtils.damp(smoothedPx, curPx, 3.8, dt);
      smoothedPy = THREE.MathUtils.damp(smoothedPy, curPy, 3.8, dt);

      camera.position.x =
        curveX +
        Math.sin(elapsed * 0.31) * swayAmp +
        smoothedPx * (flying ? 0.2 : 0.38) +
        (Math.random() - 0.5) * shakeAmp;
      camera.position.y =
        smoothedY +
        Math.cos(elapsed * 0.43) * (swayAmp * 0.65) +
        smoothedPy * (flying ? 0.14 : 0.24) +
        (Math.random() - 0.5) * shakeAmp;
      camera.position.z = curveZ + Math.sin(elapsed * 0.21) * (swayAmp * 0.5);

      // Subtle, gentle camera pitch & bank (softened so fluid displacement leads the experience)
      const basePitch =
        depth < 1 && !state.diveStarted
          ? -0.14
          : depth > 10850
            ? -0.35
            : -0.06 + Math.sin(elapsed * 0.25) * 0.025;
      camera.rotation.set(
        basePitch + curvePitch + smoothedPy * 0.026,
        Math.sin(elapsed * 0.18) * 0.04 - smoothedPx * 0.034 + curveYaw,
        Math.sin(elapsed * 0.27) * 0.02 + curveBank,
        'YXZ'
      );

      const speedBoost = Math.min(8, depthVel * 0.0045) + arcEnv * 7.5;
      const targetFov = state.ascending ? 58 + arcEnv * 7.5 : 55 + speedBoost;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5.2, dt);
        camera.updateProjectionMatrix();
      }

      // Update audio engine frequency response and fluid water thrash
      if (state.audioEnabled) {
        audioEngine.updateDepth(depth);
        audioEngine.updateCursorThrash(smoothedThrash, dt);
      }

      // Update environment & creatures
      const activeStop = FILM_STOPS[state.sectionIndex] ?? FILM_STOPS[0];
      const plateAlpha =
        activeStop.zoneId === 'midnight'
          ? 0.12
          : activeStop.zoneId === 'abyssal' || activeStop.zoneId === 'hadal'
            ? 0.14
            : 0.18;
      oceanDome.setPlate(activeStop.plate, plateAlpha);
      oceanDome.update(elapsed, dt, camera, depth);
      distantSilhouettes.update(elapsed, camera.position, depth);
      headlamp.update(camera, pointerNDC, physics.headlampFactor, dt);
      waterSurface.update(elapsed, camera.position.y);
      godRays.update(elapsed, depth, resolvedQuality !== 'low', camera.position.y);
      marineSnow.update(
        elapsed,
        camera.position,
        depth,
        (resolvedQuality === 'low' ? 0.65 : 1.0) * (1.0 + arcEnv * 0.65)
      );
      deepFogLayers.update(elapsed, camera.position, depth, arcEnv);
      deepBio.update(elapsed, camera.position, depth, arcEnv);
      flightTransits.update(
        elapsed,
        camera.position,
        depth,
        flying,
        ft,
        fDir
      );

      oceanZones.update(
        elapsed,
        dt,
        camera.position,
        uniforms.uHeadlampPos.value,
        uniforms.uHeadlampDir.value,
        physics.headlampFactor
      );

      // Project live 3D species anchors directly onto DOM reticle buttons (zero React re-renders)
      const activeReticles = getRegisteredReticles();
      if (activeReticles.size > 0) {
        camera.updateMatrixWorld();
        const vw = container?.clientWidth || window.innerWidth;
        const vh = container?.clientHeight || window.innerHeight;
        activeReticles.forEach((el, creatureId) => {
          const anchor = oceanZones.speciesAnchors[creatureId];
          if (!anchor || !isObjectEffectivelyVisible(anchor)) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            return;
          }
          anchor.updateWorldMatrix(true, false);
          anchor.getWorldPosition(_reticlePos);
          _reticlePos.project(camera);
          if (_reticlePos.z < -1 || _reticlePos.z > 1) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            return;
          }
          const rawX = (_reticlePos.x * 0.5 + 0.5) * vw;
          const rawY = (-_reticlePos.y * 0.5 + 0.5) * vh;
          const px = Math.max(44, Math.min(vw - 84, rawX));
          const py = Math.max(76, Math.min(vh - 96, rawY));
          el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        });
      }

      cursorBubbleWake.update(
        elapsed,
        dt,
        camera,
        depth,
        pointerNDC,
        pointerSpeed,
        pointerActive,
        currentDpr
      );

      // Project cursor onto Challenger Deep floor for finale bioluminescent ripples
      _rayDir.set(pointerNDC.x, pointerNDC.y, 0.5).unproject(camera).sub(camera.position).normalize();
      const floorY = depthToWorldY(10935) - 4;
      const tPlane = _rayDir.y < -0.05 ? (floorY - camera.position.y) / _rayDir.y : 18;
      _cursorWorld.copy(camera.position).addScaledVector(_rayDir, Math.max(4, Math.min(35, tPlane)));
      finaleField.update(elapsed, depth, _cursorWorld, pointerActive);

      // Post-processing lens & fluid wake updates
      if (lensPass) {
        lensPass.uniforms.uTime.value = elapsed;
        lensPass.uniforms.uAscentBlur.value = state.ascending ? 1.0 : 0.0;
        lensPass.uniforms.uChromatic.value = 0.0018 + ventProximity * 0.003;
        const uvX = pointerActive ? pointerNDC.x * 0.5 + 0.5 : 0.5;
        const uvY = pointerActive ? pointerNDC.y * 0.5 + 0.5 : 0.5;
        lensPass.uniforms.uCursorUV.value.set(uvX, uvY);
        lensPass.uniforms.uCursorVel.value.copy(_fluidCursorVel);
        lensPass.uniforms.uCursorThrash.value = smoothedThrash;
        lensPass.uniforms.uAspect.value = camera.aspect;
      }

      if (composer && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Adaptive performance governor in auto mode: gently step down DPR if sustained frame times dip
      // while preserving full ocean lighting and bloom glow.
      if (qualitySetting === 'auto' && !isSoftwareGl && state.sceneReady) {
        perfFrameCount++;
        perfFrameSumMs += rawDt * 1000;
        if (perfFrameCount >= 45) {
          const avgMs = perfFrameSumMs / perfFrameCount;
          if (avgMs > 24 && currentDpr > 1.0) {
            currentDpr = Math.max(1.0, +(currentDpr - 0.25).toFixed(2));
            renderer.setPixelRatio(currentDpr);
            if (composer) {
              composer.setPixelRatio(currentDpr);
            }
          }
          perfFrameCount = 0;
          perfFrameSumMs = 0;
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      loaderCancelled = true;
      unsubFlight();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      useDiveStore.getState().setHoveredCreatureId(null);
      window.removeEventListener('resize', onResize);
      canvasEl.removeEventListener('pointermove', onPointerMove);
      canvasEl.removeEventListener('pointerleave', onPointerLeave);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('webglcontextlost', handleContextLost);

      oceanDome.dispose();
      distantSilhouettes.dispose();
      waterSurface.dispose();
      godRays.dispose();
      marineSnow.dispose();
      deepFogLayers.dispose();
      deepBio.dispose();
      flightTransits.dispose();
      headlamp.dispose();
      cursorBubbleWake.dispose();
      finaleField.dispose();
      oceanZones.dispose();
      textures.dispose();
      envTex.dispose();
      if (composer) composer.dispose();
      renderer.dispose();
    };
  }, [qualitySetting, setLoadProgress, setLoadStatus, setResolvedQuality, setSceneReady]);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 z-[1] w-screen h-screen overflow-hidden select-none touch-pan-y opacity-100"
      aria-label="Interactive 3D ocean descent viewport"
    />
  );
}
