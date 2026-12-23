import * as THREE from 'three';
import { injectOceanShader, OceanUniforms } from './shaders';
import { ProceduralTextures } from './textures';

export interface AnimatedEntity {
  group: THREE.Object3D;
  update: (
    time: number,
    dt: number,
    camPos: THREE.Vector3,
    headlampPos: THREE.Vector3,
    headlampDir: THREE.Vector3,
    headlampIntensity: number
  ) => void;
}

function tagClickable(root: THREE.Object3D, creatureId: string) {
  root.userData.creatureId = creatureId;
  root.traverse((child) => {
    child.userData.creatureId = creatureId;
  });
}

function assignSidePlanarUVs(
  geo: THREE.BufferGeometry,
  frontZ: number,
  backZ: number,
  minY: number,
  maxY: number
) {
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  const zSpan = Math.max(0.001, frontZ - backZ);
  const ySpan = Math.max(0.001, maxY - minY);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    uvs[i * 2] = THREE.MathUtils.clamp((frontZ - z) / zSpan, 0, 1);
    uvs[i * 2 + 1] = THREE.MathUtils.clamp((y - minY) / ySpan, 0, 1);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function assignTopPlanarUVs(geo: THREE.BufferGeometry) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const xSpan = Math.max(0.001, bb.max.x - bb.min.x);
  const zSpan = Math.max(0.001, bb.max.z - bb.min.z);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) - bb.min.x) / xSpan;
    uvs[i * 2 + 1] = (pos.getZ(i) - bb.min.z) / zSpan;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

interface FishProfileSpec {
  length: number;
  maxHeight: number;
  maxWidth: number;
  bodyArch?: number; // dorsal vs ventral curve bias
  tailPinch?: number;
  snoutRound?: number;
  tailFork?: number;
  tailHeight?: number;
  tailLength?: number;
  dorsalHeight?: number;
  pectoralSpan?: number;
  pectoralZ?: number;
  lengthSegs?: number;
  radialSegs?: number;
}

/**
 * Builds a true anatomically sculpted 3D fusiform fish body (+ separate rayed fin geometry)
 * with clean nose-to-tail side-mapped UVs so painted scales, eyes, gill arches, and stripes
 * align identically on both flanks. Forward direction is +Z (matching Object3D.lookAt).
 */
function buildSculptedFishGeometries(spec: FishProfileSpec): {
  bodyGeo: THREE.BufferGeometry;
  finGeo: THREE.BufferGeometry;
} {
  const len = spec.length;
  const halfL = len * 0.5;
  const segL = spec.lengthSegs ?? 16;
  const segR = spec.radialSegs ?? 14;
  const maxH = spec.maxHeight;
  const maxW = spec.maxWidth;
  const arch = spec.bodyArch ?? 0.08;
  const tailPinch = spec.tailPinch ?? 0.2;
  const snoutRound = spec.snoutRound ?? 0.62;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segL; i++) {
    const s = i / segL; // 0 = nose (+Z), 1 = caudal peduncle (-Z)
    const z = halfL - s * len;

    // Anatomical height profile: rounded head, broad shoulder/midbody at s~0.34, pinched peduncle
    let hNorm: number;
    if (s < 0.34) {
      hNorm = Math.pow(Math.sin((s / 0.34) * (Math.PI * 0.5)), snoutRound);
    } else {
      const t = (s - 0.34) / 0.66;
      const curve = Math.cos(t * Math.PI * 0.5);
      hNorm = Math.max(tailPinch, Math.pow(curve, 0.72) * (1 - tailPinch) + tailPinch);
      if (s === 1) hNorm = Math.max(0.14, tailPinch * 0.85);
    }
    const wNorm =
      s < 0.28
        ? Math.pow(Math.sin((s / 0.28) * (Math.PI * 0.5)), 0.55)
        : Math.max(0.1, Math.pow(1 - (s - 0.28) / 0.72, 1.05));

    const ry = Math.max(0.004, hNorm * maxH * 0.5);
    const rx = Math.max(0.004, wNorm * maxW * 0.5);
    const yShift = Math.sin(s * Math.PI) * arch * maxH * 0.5;

    for (let j = 0; j <= segR; j++) {
      const tR = j / segR;
      const theta = tR * Math.PI * 2; // 0 = dorsal (+Y), PI = belly (-Y)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Slight lateral keel flattening near belly & ridge for crisp fish silhouette
      const ridgeFactor = 1.0 - Math.pow(Math.abs(cosT), 2.8) * 0.22;
      const x = sinT * rx * ridgeFactor;
      const y = cosT * ry + yShift;

      positions.push(x, y, z);
      // U: 0 (snout) -> 1 (tail); V: 1 (dorsal / canvas top) -> 0 (belly / canvas bottom)
      uvs.push(s, cosT * 0.5 + 0.5);
    }
  }

  const ring = segR + 1;
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * ring + j;
      const b = a + ring;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, d, c, b);
    }
  }

  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bodyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  bodyGeo.setIndex(indices);
  bodyGeo.computeVertexNormals();

  // Combined rayed fin mesh (forked caudal + swept dorsal + anal + angled pectorals)
  // U runs 0 (root attached to body) -> 1 (outer feathery edge); V runs 0 -> 1 across fin rays.
  const fPos: number[] = [];
  const fUv: number[] = [];
  const fIdx: number[] = [];
  let vBase = 0;

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0: number,
    v0: number,
    u1: number,
    v1: number
  ) => {
    fPos.push(...p0, ...p1, ...p2, ...p3);
    fUv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    fIdx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  };

  // Forked Caudal Tail Fin (attached at -halfL)
  const tailLen = spec.tailLength ?? len * 0.34;
  const tailH = spec.tailHeight ?? maxH * 1.15;
  const fork = spec.tailFork ?? 0.42;
  const rootH = maxH * tailPinch * 0.46;
  const zTail0 = -halfL + len * 0.02;
  const zTip = -halfL - tailLen;
  const zNotch = -halfL - tailLen * (1 - fork);

  // Upper tail lobe
  pushQuad(
    [0, 0, zTail0],
    [0, 0, zNotch],
    [0, tailH * 0.56, zTip],
    [0, rootH, zTail0],
    0, 0.5, 1, 0.98
  );
  // Lower tail lobe
  pushQuad(
    [0, -rootH, zTail0],
    [0, -tailH * 0.56, zTip],
    [0, 0, zNotch],
    [0, 0, zTail0],
    0, 0.02, 1, 0.5
  );

  // Swept Dorsal Fin
  const dorsalH = spec.dorsalHeight ?? maxH * 0.44;
  pushQuad(
    [0, maxH * 0.44, len * 0.14],
    [0, maxH * 0.44 + dorsalH, -len * 0.08],
    [0, maxH * 0.36 + dorsalH * 0.45, -len * 0.28],
    [0, maxH * 0.25, -len * 0.24],
    0, 0.05, 1, 0.95
  );

  // Anal Fin
  pushQuad(
    [0, -maxH * 0.28, -len * 0.14],
    [0, -maxH * 0.28 - dorsalH * 0.55, -len * 0.3],
    [0, -maxH * 0.22 - dorsalH * 0.28, -len * 0.38],
    [0, -maxH * 0.18, -len * 0.3],
    0, 0.05, 1, 0.95
  );

  // Swept Pectoral Fins (left & right)
  const pecSpan = spec.pectoralSpan ?? maxW * 1.45;
  const pecZ = spec.pectoralZ ?? len * 0.19;
  for (const side of [-1, 1]) {
    pushQuad(
      [side * maxW * 0.36, -maxH * 0.08, pecZ],
      [side * (maxW * 0.36 + pecSpan), -maxH * 0.18, pecZ - len * 0.16],
      [side * (maxW * 0.32 + pecSpan * 0.65), -maxH * 0.32, pecZ - len * 0.22],
      [side * maxW * 0.3, -maxH * 0.18, pecZ - len * 0.08],
      0, 0.1, 1, 0.9
    );
  }

  const finGeo = new THREE.BufferGeometry();
  finGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  finGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  finGeo.setIndex(fIdx);
  finGeo.computeVertexNormals();

  return { bodyGeo, finGeo };
}

// 1. HUMPBACK WHALE (Textured composite model with throat pleats & barnacles)
export function createHumpbackWhale(
  textures: ProceduralTextures,
  uniforms: OceanUniforms
): AnimatedEntity {
  const group = new THREE.Group();

  const skinMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.whaleSkinColor,
      bumpMap: textures.organicBump,
      bumpScale: 0.11,
      roughness: 0.56,
      metalness: 0.06,
      clearcoat: 0.45,
      clearcoatRoughness: 0.32,
    }),
    uniforms
  );
  const finMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      color: 0xd0dce6,
      roughness: 0.62,
      metalness: 0.04,
      bumpMap: textures.organicBump,
      bumpScale: 0.08,
      clearcoat: 0.35,
    }),
    uniforms
  );
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x070c12,
    roughness: 0.04,
    clearcoat: 1.0,
  });

  // Primary silhouette: sculpted Lathe fuselage along Y rotated to +Z forward
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -7.8),
    new THREE.Vector2(0.35, -6.5),
    new THREE.Vector2(0.75, -4.5),
    new THREE.Vector2(1.42, -2.0),
    new THREE.Vector2(1.75, 0.5),
    new THREE.Vector2(1.62, 2.8),
    new THREE.Vector2(1.22, 4.8),
    new THREE.Vector2(0.65, 6.4),
    new THREE.Vector2(0.18, 7.2),
    new THREE.Vector2(0.01, 7.4),
  ];
  const bodyGeo = new THREE.LatheGeometry(profile, 32);
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(0.95, 1.06, 1.0);
  assignSidePlanarUVs(bodyGeo, 7.4, -7.8, -1.85, 1.85);
  const body = new THREE.Mesh(bodyGeo, skinMat);
  group.add(body);

  // Dorsal hump fin
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0, 0);
  dorsalShape.quadraticCurveTo(0.8, 0.9, 1.4, 0.75);
  dorsalShape.quadraticCurveTo(1.2, 0.25, 1.9, 0);
  dorsalShape.closePath();
  const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  dorsalGeo.rotateY(Math.PI / 2);
  const dorsal = new THREE.Mesh(dorsalGeo, skinMat);
  dorsal.position.set(0.07, 1.15, -2.1);
  group.add(dorsal);

  // Long scalloped pectoral fins (Humpback trademark ~1/3 body length)
  const pecShape = new THREE.Shape();
  pecShape.moveTo(0, 0);
  pecShape.quadraticCurveTo(1.9, 0.45, 4.6, -0.8);
  pecShape.quadraticCurveTo(4.9, -1.25, 4.2, -1.35);
  pecShape.quadraticCurveTo(1.6, -0.75, 0, -0.7);
  pecShape.closePath();
  const pecGeo = new THREE.ExtrudeGeometry(pecShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  pecGeo.rotateX(Math.PI / 2);

  const leftPec = new THREE.Mesh(pecGeo, finMat);
  leftPec.position.set(1.2, -0.55, 2.4);
  leftPec.rotation.set(0.18, -0.35, -0.22);
  group.add(leftPec);

  const rightPec = new THREE.Mesh(pecGeo, finMat);
  rightPec.scale.x = -1;
  rightPec.position.set(-1.2, -0.55, 2.4);
  rightPec.rotation.set(0.18, 0.35, 0.22);
  group.add(rightPec);

  // Articulated tail peduncle & broad fluke
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.05, -6.2);
  const flukeShape = new THREE.Shape();
  flukeShape.moveTo(0, 0);
  flukeShape.quadraticCurveTo(1.5, -0.4, 2.9, -1.3);
  flukeShape.quadraticCurveTo(2.4, -1.6, 1.0, -1.0);
  flukeShape.lineTo(0, -0.75);
  flukeShape.lineTo(-1.0, -1.0);
  flukeShape.quadraticCurveTo(-2.4, -1.6, -2.9, -1.3);
  flukeShape.quadraticCurveTo(-1.5, -0.4, 0, 0);
  const flukeGeo = new THREE.ExtrudeGeometry(flukeShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  flukeGeo.rotateX(Math.PI / 2);
  const fluke = new THREE.Mesh(flukeGeo, skinMat);
  fluke.position.set(0, 0.05, -0.4);
  tailPivot.add(fluke);
  group.add(tailPivot);

  // Glossy eyes & characteristic snout tubercles
  const eyeGeo = new THREE.SphereGeometry(0.13, 12, 12);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(1.02, 0.12, 4.6);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-1.02, 0.12, 4.6);
  group.add(eyeL, eyeR);

  const tubercleGeo = new THREE.SphereGeometry(0.085, 7, 7);
  for (let i = 0; i < 6; i++) {
    const z = 5.0 + i * 0.36;
    const xOff = (1 - i * 0.12) * 0.58;
    const tl = new THREE.Mesh(tubercleGeo, skinMat);
    tl.position.set(xOff, 0.55 - i * 0.07, z);
    const tr = new THREE.Mesh(tubercleGeo, skinMat);
    tr.position.set(-xOff, 0.55 - i * 0.07, z);
    group.add(tl, tr);
  }

  tagClickable(group, 'humpback-whale');

  return {
    group,
    update: (time) => {
      const a = time * 0.18;
      // Graceful broadside horizontal cruise (nose always facing left across frame, never head-on or cropped)
      group.position.x = 4.6 + Math.sin(a) * 1.4;
      group.position.z = -24.0 + Math.cos(a * 0.7) * 0.6;
      group.rotation.set(
        Math.sin(time * 0.42) * 0.025,
        -Math.PI * 0.46 + Math.sin(a * 0.85) * 0.12,
        0.08 + Math.sin(a * 0.7) * 0.03,
        'YXZ'
      );
      tailPivot.rotation.x = Math.sin(time * 1.15) * 0.24;
      leftPec.rotation.z = -0.22 + Math.sin(time * 0.9) * 0.09;
      rightPec.rotation.z = 0.22 - Math.sin(time * 0.9) * 0.09;
    },
  };
}

// 2. GREEN SEA TURTLE (Hexagonal scute shell texture + sculpted paddle flippers)
export function createSeaTurtle(
  textures: ProceduralTextures,
  uniforms: OceanUniforms
): AnimatedEntity {
  const group = new THREE.Group();

  const shellMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.turtleShellColor,
      bumpMap: textures.organicBump,
      bumpScale: 0.09,
      roughness: 0.36,
      metalness: 0.06,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
    }),
    uniforms
  );
  const skinMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      color: 0x5c7048,
      bumpMap: textures.organicBump,
      bumpScale: 0.05,
      roughness: 0.58,
      metalness: 0.04,
      clearcoat: 0.25,
    }),
    uniforms
  );
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x090c0a,
    roughness: 0.05,
    clearcoat: 1.0,
  });

  // Domed carapace with top-down planar UVs so hexagonal scutes wrap evenly
  const shellGeo = new THREE.SphereGeometry(1.15, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
  shellGeo.scale(0.86, 0.48, 1.18);
  assignTopPlanarUVs(shellGeo);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  group.add(shell);

  // Plastron underside
  const plastronGeo = new THREE.CylinderGeometry(0.9, 0.85, 0.14, 18);
  plastronGeo.scale(0.86, 1, 1.15);
  const plastron = new THREE.Mesh(plastronGeo, skinMat);
  plastron.position.y = -0.05;
  group.add(plastron);

  // Head + glossy side eyes
  const headGeo = new THREE.SphereGeometry(0.32, 16, 12);
  headGeo.scale(0.85, 0.78, 1.28);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 0.06, 1.42);
  group.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.21, 0.14, 1.56);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-0.21, 0.14, 1.56);
  group.add(eyeL, eyeR);

  // Front paddle flippers
  const flipShape = new THREE.Shape();
  flipShape.moveTo(0, 0);
  flipShape.quadraticCurveTo(0.85, 0.25, 1.55, -0.35);
  flipShape.quadraticCurveTo(1.2, -0.65, 0.2, -0.35);
  flipShape.closePath();
  const flipGeo = new THREE.ExtrudeGeometry(flipShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  flipGeo.rotateX(Math.PI / 2);

  const flipL = new THREE.Mesh(flipGeo, skinMat);
  flipL.position.set(0.75, 0.02, 0.68);
  const flipR = new THREE.Mesh(flipGeo, skinMat);
  flipR.scale.x = -1;
  flipR.position.set(-0.75, 0.02, 0.68);
  group.add(flipL, flipR);

  // Sculpted organic rear flippers (replaced boxy rectangles)
  const rearShape = new THREE.Shape();
  rearShape.moveTo(0, 0);
  rearShape.quadraticCurveTo(0.28, -0.1, 0.36, -0.58);
  rearShape.quadraticCurveTo(0.18, -0.72, 0.04, -0.52);
  rearShape.quadraticCurveTo(-0.08, -0.25, 0, 0);
  const rearGeo = new THREE.ExtrudeGeometry(rearShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  rearGeo.rotateX(Math.PI / 2);
  const rearL = new THREE.Mesh(rearGeo, skinMat);
  rearL.position.set(0.32, -0.04, -1.02);
  rearL.rotation.y = 0.28;
  const rearR = new THREE.Mesh(rearGeo, skinMat);
  rearR.scale.x = -1;
  rearR.position.set(-0.32, -0.04, -1.02);
  rearR.rotation.y = -0.28;
  group.add(rearL, rearR);

  tagClickable(group, 'sea-turtle');

  let baseY = 0;
  let hasBase = false;

  return {
    group,
    update: (time) => {
      if (!hasBase) {
        baseY = group.position.y;
        hasBase = true;
      }
      const flap = Math.sin(time * 2.1);
      flipL.rotation.z = flap * 0.42 - 0.1;
      flipR.rotation.z = -flap * 0.42 + 0.1;
      const a = time * 0.24;
      // Clean horizontal 3/4 side glide with shell tilted slightly toward lens
      group.position.x = 3.2 + Math.sin(a) * 1.1;
      group.position.z = -10.8 + Math.cos(a * 0.8) * 0.5;
      group.rotation.set(
        -0.06 + Math.sin(time * 0.7) * 0.03,
        -Math.PI * 0.42 + Math.sin(a * 0.9) * 0.14,
        0.24 + Math.sin(a) * 0.04,
        'YXZ'
      );
      group.position.y = baseY + Math.sin(time * 1.0) * 0.22;
    },
  };
}

// 3. MANTA RAY (Chevron painted texture + smooth GPU wing-wave undulation)
export function createMantaRay(
  textures: ProceduralTextures,
  uniforms: OceanUniforms,
  offsetPhase = 0,
  orbit = { centerX: 3.8, centerZ: -12.6, radiusX: 2.6, radiusZ: 1.8 }
): AnimatedEntity {
  const group = new THREE.Group();

  const topMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.mantaColor,
      bumpMap: textures.organicBump,
      bumpScale: 0.04,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.25,
    }),
    uniforms,
    {
      swim: {
        mode: 'wing',
        amp: 0.62,
        freq: 2.35,
        waveLen: 2.4,
        bodyLen: 3.3,
        headZ: 1.2,
      },
    }
  );
  const bellyMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f0f7,
      roughness: 0.55,
      metalness: 0.04,
      clearcoat: 0.3,
    }),
    uniforms
  );
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x05090e,
    roughness: 0.04,
    clearcoat: 1.0,
  });

  // Sculpted diamond wings with subdivided geometry for fluid GPU undulation
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 1.15);
  wingShape.quadraticCurveTo(1.2, 0.9, 3.3, -0.15);
  wingShape.quadraticCurveTo(1.6, -0.95, 0.35, -1.25);
  wingShape.lineTo(0, -1.35);
  wingShape.lineTo(-0.35, -1.25);
  wingShape.quadraticCurveTo(-1.6, -0.95, -3.3, -0.15);
  wingShape.quadraticCurveTo(-1.2, 0.9, 0, 1.15);

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 16,
  });
  wingGeo.rotateX(Math.PI / 2);
  assignTopPlanarUVs(wingGeo);

  const wings = new THREE.Mesh(wingGeo, topMat);
  group.add(wings);

  const bellyGeo = new THREE.SphereGeometry(0.85, 16, 12);
  bellyGeo.scale(1.4, 0.28, 1.15);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.y = -0.12;
  group.add(belly);

  // Cephalic horn lobes & side eyes
  const lobeGeo = new THREE.ConeGeometry(0.11, 0.65, 8);
  lobeGeo.rotateX(Math.PI / 2);
  const lobeL = new THREE.Mesh(lobeGeo, topMat);
  lobeL.position.set(0.36, -0.05, 1.25);
  const lobeR = new THREE.Mesh(lobeGeo, topMat);
  lobeR.position.set(-0.36, -0.05, 1.25);
  group.add(lobeL, lobeR);

  const eyeGeo = new THREE.SphereGeometry(0.06, 10, 10);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.62, 0.04, 0.95);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-0.62, 0.04, 0.95);
  group.add(eyeL, eyeR);

  // Whip tail
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -1.2),
    new THREE.Vector3(0, -0.05, -2.5),
    new THREE.Vector3(0, 0.04, -3.8),
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, 12, 0.03, 6, false);
  const tail = new THREE.Mesh(tailGeo, topMat);
  group.add(tail);

  tagClickable(group, 'manta-ray');

  return {
    group,
    update: (time) => {
      const t = time + offsetPhase;
      const a = t * 0.28;
      // Strongly banked 3/4 glide (+roll toward lens when facing left) so BOTH wide pectoral wings spread clearly
      group.position.x = orbit.centerX + Math.sin(a) * orbit.radiusX;
      group.position.z = orbit.centerZ + Math.cos(a * 0.75) * orbit.radiusZ;
      group.rotation.set(
        -0.16 + Math.sin(t * 0.52) * 0.04,
        -Math.PI * 0.34 + Math.sin(a * 0.8) * 0.1,
        0.76 + Math.sin(t * 0.45) * 0.06,
        'YXZ'
      );
    },
  };
}

// 4. TWO-SPECIES BOIDS FISH SCHOOL (Game-quality textured sculpted fish + rayed fins + GPU S-curve swim)
export function createBoidsSchool(
  textures: ProceduralTextures,
  uniforms: OceanUniforms,
  count: number
): AnimatedEntity {
  const group = new THREE.Group();

  const mackerelCount = Math.ceil(count * 0.62);
  const reefCount = Math.max(1, count - mackerelCount);

  const mackerelGeo = buildSculptedFishGeometries({
    length: 0.72,
    maxHeight: 0.22,
    maxWidth: 0.13,
    tailPinch: 0.16,
    tailFork: 0.5,
    tailLength: 0.24,
    tailHeight: 0.28,
    dorsalHeight: 0.11,
    pectoralSpan: 0.18,
  });

  const reefGeo = buildSculptedFishGeometries({
    length: 0.58,
    maxHeight: 0.3,
    maxWidth: 0.14,
    bodyArch: 0.14,
    tailPinch: 0.24,
    tailFork: 0.36,
    tailLength: 0.2,
    tailHeight: 0.32,
    dorsalHeight: 0.16,
    pectoralSpan: 0.22,
  });

  const mackerelMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.fishMackerelColor,
      bumpMap: textures.fishScaleBump,
      bumpScale: 0.018,
      roughness: 0.22,
      metalness: 0.42,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
    }),
    uniforms,
    { swim: { amp: 0.065, freq: 9.2, waveLen: 4.8, bodyLen: 0.72, headZ: 0.36 } }
  );

  const mackerelFinMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0xaedcf0,
      map: textures.fishFinAlpha,
      alphaMap: textures.fishFinAlpha,
      transparent: true,
      opacity: 0.85,
      roughness: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    uniforms,
    { swim: { amp: 0.065, freq: 9.2, waveLen: 4.8, bodyLen: 0.72, headZ: 0.36 } }
  );

  const reefMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.fishReefColor,
      bumpMap: textures.fishScaleBump,
      bumpScale: 0.022,
      roughness: 0.26,
      metalness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
    }),
    uniforms,
    { swim: { amp: 0.058, freq: 8.4, waveLen: 4.4, bodyLen: 0.58, headZ: 0.29 } }
  );

  const reefFinMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      map: textures.fishFinAlpha,
      alphaMap: textures.fishFinAlpha,
      transparent: true,
      opacity: 0.9,
      roughness: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    uniforms,
    { swim: { amp: 0.058, freq: 8.4, waveLen: 4.4, bodyLen: 0.58, headZ: 0.29 } }
  );

  const mackBodyMesh = new THREE.InstancedMesh(mackerelGeo.bodyGeo, mackerelMat, mackerelCount);
  const mackFinMesh = new THREE.InstancedMesh(mackerelGeo.finGeo, mackerelFinMat, mackerelCount);
  const reefBodyMesh = new THREE.InstancedMesh(reefGeo.bodyGeo, reefMat, reefCount);
  const reefFinMesh = new THREE.InstancedMesh(reefGeo.finGeo, reefFinMat, reefCount);
  mackBodyMesh.frustumCulled = false;
  mackFinMesh.frustumCulled = false;
  reefBodyMesh.frustumCulled = false;
  reefFinMesh.frustumCulled = false;

  const posArr = new Float32Array(count * 3);
  const velArr = new Float32Array(count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 9;
    posArr[i * 3] = Math.cos(a) * r;
    posArr[i * 3 + 1] = (Math.random() - 0.5) * 5.6;
    posArr[i * 3 + 2] = -14 + Math.sin(a) * r;
    velArr[i * 3] = -Math.sin(a) * 3.5;
    velArr[i * 3 + 1] = (Math.random() - 0.5) * 0.12;
    velArr[i * 3 + 2] = Math.cos(a) * 3.5;

    if (i < mackerelCount) {
      color.setHSL(0.54 + (Math.random() - 0.5) * 0.05, 0.12, 0.92 + (Math.random() - 0.5) * 0.12);
      mackBodyMesh.setColorAt(i, color);
    } else {
      color.setHSL(0.08 + (Math.random() - 0.5) * 0.08, 0.18, 0.94 + (Math.random() - 0.5) * 0.1);
      reefBodyMesh.setColorAt(i - mackerelCount, color);
    }
  }
  if (mackBodyMesh.instanceColor) mackBodyMesh.instanceColor.needsUpdate = true;
  if (reefBodyMesh.instanceColor) reefBodyMesh.instanceColor.needsUpdate = true;

  group.add(mackBodyMesh, mackFinMesh, reefBodyMesh, reefFinMesh);

  // Pre-allocated scratch math objects (zero GC)
  const _pos = new THREE.Vector3();
  const _vel = new THREE.Vector3();
  const _camLocal = new THREE.Vector3();
  const _toCenter = new THREE.Vector3();
  const _tangent = new THREE.Vector3();
  const _repel = new THREE.Vector3();
  const _dummy = new THREE.Object3D();

  return {
    group,
    update: (time, dt, camPos) => {
      const safeDt = Math.min(dt, 0.05);
      _camLocal.copy(camPos).sub(group.position);

      const swirlX = Math.sin(time * 0.4) * 3.5;
      const swirlZ = -13 + Math.cos(time * 0.35) * 3.5;

      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        _pos.set(posArr[idx], posArr[idx + 1], posArr[idx + 2]);
        _vel.set(velArr[idx], velArr[idx + 1], velArr[idx + 2]);

        _toCenter.set(swirlX - _pos.x, -_pos.y * 0.9, swirlZ - _pos.z);
        _tangent.set(-_toCenter.z, 0, _toCenter.x).normalize();

        _vel.addScaledVector(_toCenter, safeDt * 0.65);
        _vel.addScaledVector(_tangent, safeDt * 3.2);

        _repel.copy(_pos).sub(_camLocal);
        const camDistSq = _repel.lengthSq();
        if (camDistSq < 110 && camDistSq > 0.001) {
          const dist = Math.sqrt(camDistSq);
          const push = (1 - dist / 10.5) * 30;
          _repel.normalize();
          _repel.x *= 1.35;
          _repel.y *= 0.16;
          _vel.addScaledVector(_repel, push * safeDt);
        }

        // Strongly damp & clamp vertical velocity so fish always swim horizontally
        _vel.y *= Math.pow(0.12, safeDt);
        _vel.y = THREE.MathUtils.clamp(_vel.y, -0.32, 0.32);

        const horizSpeed = Math.hypot(_vel.x, _vel.z);
        if (horizSpeed > 6.4) {
          const scaleXZ = 6.4 / horizSpeed;
          _vel.x *= scaleXZ;
          _vel.z *= scaleXZ;
        } else if (horizSpeed < 2.4) {
          if (horizSpeed < 0.01) {
            _vel.x = _tangent.x * 2.4;
            _vel.z = _tangent.z * 2.4;
          } else {
            const scaleXZ = 2.4 / horizSpeed;
            _vel.x *= scaleXZ;
            _vel.z *= scaleXZ;
          }
        }

        _pos.addScaledVector(_vel, safeDt);
        _pos.y = THREE.MathUtils.clamp(_pos.y, -4.4, 4.4);
        posArr[idx] = _pos.x;
        posArr[idx + 1] = _pos.y;
        posArr[idx + 2] = _pos.z;
        velArr[idx] = _vel.x;
        velArr[idx + 1] = _vel.y;
        velArr[idx + 2] = _vel.z;

        const yaw = Math.atan2(_vel.x, _vel.z);
        const finalHoriz = Math.max(0.8, Math.hypot(_vel.x, _vel.z));
        const pitch = THREE.MathUtils.clamp(-Math.atan2(_vel.y, finalHoriz), -0.12, 0.12);
        const roll = Math.sin(time * 2.1 + i * 0.7) * 0.04;

        _dummy.position.copy(_pos);
        _dummy.rotation.set(pitch, yaw, roll, 'YXZ');
        _dummy.scale.setScalar(0.95 + (i % 5) * 0.14);
        _dummy.updateMatrix();

        if (i < mackerelCount) {
          mackBodyMesh.setMatrixAt(i, _dummy.matrix);
          mackFinMesh.setMatrixAt(i, _dummy.matrix);
        } else {
          const ri = i - mackerelCount;
          reefBodyMesh.setMatrixAt(ri, _dummy.matrix);
          reefFinMesh.setMatrixAt(ri, _dummy.matrix);
        }
      }
      mackBodyMesh.instanceMatrix.needsUpdate = true;
      mackFinMesh.instanceMatrix.needsUpdate = true;
      reefBodyMesh.instanceMatrix.needsUpdate = true;
      reefFinMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// 4c. PELAGIC BAITBALL VORTEX & PREDATORY TUNA STREAMS (Sunlit 0-200m)
export function createBaitballAndPredators(
  textures: ProceduralTextures,
  uniforms: OceanUniforms,
  baitCount = 320,
  predatorCount = 20
): AnimatedEntity {
  const group = new THREE.Group();

  // 1. Silvery Sardine/Anchovy Baitfish Geometries
  const baitGeo = buildSculptedFishGeometries({
    length: 0.38,
    maxHeight: 0.1,
    maxWidth: 0.05,
    tailPinch: 0.18,
    tailFork: 0.45,
    tailLength: 0.12,
    tailHeight: 0.14,
    dorsalHeight: 0.06,
    pectoralSpan: 0.09,
    lengthSegs: 10,
    radialSegs: 8,
  });

  const baitMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.fishMackerelColor,
      bumpMap: textures.fishScaleBump,
      bumpScale: 0.015,
      roughness: 0.18,
      metalness: 0.72,
      clearcoat: 0.95,
      clearcoatRoughness: 0.1,
    }),
    uniforms,
    { swim: { amp: 0.045, freq: 11.2, waveLen: 3.2, bodyLen: 0.38, headZ: 0.19 } }
  );

  const baitFinMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0xc4efff,
      map: textures.fishFinAlpha,
      alphaMap: textures.fishFinAlpha,
      transparent: true,
      opacity: 0.78,
      roughness: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    uniforms,
    { swim: { amp: 0.045, freq: 11.2, waveLen: 3.2, bodyLen: 0.38, headZ: 0.19 } }
  );

  const baitMesh = new THREE.InstancedMesh(baitGeo.bodyGeo, baitMat, baitCount);
  const baitFinMesh = new THREE.InstancedMesh(baitGeo.finGeo, baitFinMat, baitCount);
  baitMesh.frustumCulled = false;
  baitFinMesh.frustumCulled = false;
  group.add(baitMesh, baitFinMesh);

  // 2. Yellowfin Tuna / Trevally Predatory Pelagic Stream Geometries
  const tunaGeo = buildSculptedFishGeometries({
    length: 1.55,
    maxHeight: 0.46,
    maxWidth: 0.26,
    tailPinch: 0.12,
    tailFork: 0.62,
    tailLength: 0.35,
    tailHeight: 0.46,
    dorsalHeight: 0.22,
    pectoralSpan: 0.36,
    lengthSegs: 14,
    radialSegs: 12,
  });

  const tunaMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.fishTunaColor,
      bumpMap: textures.fishScaleBump,
      bumpScale: 0.024,
      roughness: 0.22,
      metalness: 0.46,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
    }),
    uniforms,
    { swim: { amp: 0.082, freq: 6.8, waveLen: 5.2, bodyLen: 1.55, headZ: 0.77 } }
  );

  const tunaFinMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0xffe259,
      map: textures.fishFinAlpha,
      alphaMap: textures.fishFinAlpha,
      transparent: true,
      opacity: 0.9,
      roughness: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    uniforms,
    { swim: { amp: 0.082, freq: 6.8, waveLen: 5.2, bodyLen: 1.55, headZ: 0.77 } }
  );

  const tunaMesh = new THREE.InstancedMesh(tunaGeo.bodyGeo, tunaMat, predatorCount);
  const tunaFinMesh = new THREE.InstancedMesh(tunaGeo.finGeo, tunaFinMat, predatorCount);
  tunaMesh.frustumCulled = false;
  tunaFinMesh.frustumCulled = false;
  group.add(tunaMesh, tunaFinMesh);

  // Pre-generate bait seeds
  const baitSeeds = Array.from({ length: baitCount }, () => ({
    angle: Math.random() * Math.PI * 2,
    radius: 1.8 + Math.random() * 2.8,
    y: (Math.random() - 0.5) * 6.5,
    speed: 1.6 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
    scale: 0.85 + Math.random() * 0.35,
  }));

  // Predator seeds
  const predatorSeeds = Array.from({ length: predatorCount }, (_, index) => {
    const t = index / predatorCount;
    return {
      angle: t * Math.PI * 2,
      rx: 7.2 + (index % 3) * 1.4,
      rz: 5.8 + (index % 2) * 1.2,
      y: ((index % 5) - 2) * 1.35,
      speed: 1.4 + (index % 3) * 0.25,
      phase: index * 1.3,
      scale: 0.92 + (index % 4) * 0.16,
    };
  });

  const _d = new THREE.Object3D();

  return {
    group,
    update: (time, _dt) => {
      // 1. Swirling silvery baitball vortex
      for (let i = 0; i < baitCount; i++) {
        const s = baitSeeds[i];
        const a = s.angle + time * s.speed;
        const rPulse = s.radius + Math.sin(a * 3.0 + time * 3.4 + s.phase) * 0.55;
        const x = Math.cos(a) * rPulse;
        const z = Math.sin(a) * rPulse;
        const y = s.y + Math.sin(time * 2.2 + s.phase) * 0.45;

        const vx = -Math.sin(a) * s.speed * rPulse;
        const vz = Math.cos(a) * s.speed * rPulse;
        const yaw = Math.atan2(vx, vz);
        const pitch = Math.sin(time * 3.1 + s.phase) * 0.08;
        const roll = -0.18;

        _d.position.set(x, y, z);
        _d.rotation.set(pitch, yaw, roll, 'YXZ');
        _d.scale.setScalar(s.scale);
        _d.updateMatrix();

        baitMesh.setMatrixAt(i, _d.matrix);
        baitFinMesh.setMatrixAt(i, _d.matrix);
      }
      baitMesh.instanceMatrix.needsUpdate = true;
      baitFinMesh.instanceMatrix.needsUpdate = true;

      // 2. Fast predatory tuna circling perimeter
      for (let i = 0; i < predatorCount; i++) {
        const p = predatorSeeds[i];
        const a = p.angle + time * p.speed;
        const x = Math.cos(a) * p.rx;
        const z = Math.sin(a) * p.rz;
        const y = p.y + Math.sin(time * 1.8 + p.phase) * 0.65;

        const vx = -Math.sin(a) * p.rx * p.speed;
        const vz = Math.cos(a) * p.rz * p.speed;
        const yaw = Math.atan2(vx, vz);
        const roll = -Math.cos(a) * 0.16;

        _d.position.set(x, y, z);
        _d.rotation.set(0, yaw, roll, 'YXZ');
        _d.scale.setScalar(p.scale);
        _d.updateMatrix();

        tunaMesh.setMatrixAt(i, _d.matrix);
        tunaFinMesh.setMatrixAt(i, _d.matrix);
      }
      tunaMesh.instanceMatrix.needsUpdate = true;
      tunaFinMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// 4b. HERO CLOSE-UP REEF FISH PATROL (High-detail painted tropical fish right past the coral wall)
export function createHeroReefFish(
  textures: ProceduralTextures,
  uniforms: OceanUniforms
): AnimatedEntity {
  const group = new THREE.Group();

  const specs = [
    { len: 1.55, h: 0.72, w: 0.34, tex: textures.fishReefColor, finCol: 0xffd272, r: 5.4, spd: 0.34, yOff: 2.2, phase: 0.4 },
    { len: 1.85, h: 0.56, w: 0.32, tex: textures.fishMackerelColor, finCol: 0x9ce2fa, r: 6.8, spd: 0.42, yOff: -0.6, phase: 2.2 },
    { len: 1.32, h: 0.66, w: 0.28, tex: textures.fishReefColor, finCol: 0xffb35c, r: 4.8, spd: 0.38, yOff: -3.4, phase: 3.9 },
    { len: 1.48, h: 0.5, w: 0.28, tex: textures.fishMackerelColor, finCol: 0x8ad8f0, r: 6.1, spd: 0.46, yOff: 4.2, phase: 5.1 },
  ];

  const items: Array<{ pivot: THREE.Group; r: number; spd: number; yOff: number; phase: number }> = [];

  for (const s of specs) {
    const { bodyGeo, finGeo } = buildSculptedFishGeometries({
      length: s.len,
      maxHeight: s.h,
      maxWidth: s.w,
      bodyArch: 0.12,
      tailPinch: 0.2,
      tailFork: 0.44,
      tailLength: s.len * 0.36,
      tailHeight: s.h * 1.15,
      dorsalHeight: s.h * 0.46,
      pectoralSpan: s.w * 1.55,
      lengthSegs: 22,
      radialSegs: 18,
    });

    const bodyMat = injectOceanShader(
      new THREE.MeshPhysicalMaterial({
        map: s.tex,
        bumpMap: textures.fishScaleBump,
        bumpScale: 0.028,
        roughness: 0.2,
        metalness: 0.26,
        clearcoat: 0.95,
        clearcoatRoughness: 0.12,
      }),
      uniforms,
      { swim: { amp: s.len * 0.08, freq: 5.6, waveLen: 4.2, bodyLen: s.len, headZ: s.len * 0.5 } }
    );
    const finMat = injectOceanShader(
      new THREE.MeshStandardMaterial({
        color: s.finCol,
        map: textures.fishFinAlpha,
        alphaMap: textures.fishFinAlpha,
        transparent: true,
        opacity: 0.92,
        roughness: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      uniforms,
      { swim: { amp: s.len * 0.08, freq: 5.6, waveLen: 4.2, bodyLen: s.len, headZ: s.len * 0.5 } }
    );

    const pivot = new THREE.Group();
    pivot.add(new THREE.Mesh(bodyGeo, bodyMat), new THREE.Mesh(finGeo, finMat));

    // Slightly protruding glossy 3D cornea dome eyes
    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b121a,
      roughness: 0.04,
      clearcoat: 1.0,
    });
    const eyeGeo = new THREE.SphereGeometry(s.h * 0.085, 10, 10);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(s.w * 0.42, s.h * 0.08, s.len * 0.36);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(-s.w * 0.42, s.h * 0.08, s.len * 0.36);
    pivot.add(eyeL, eyeR);

    group.add(pivot);
    items.push({ pivot, r: s.r, spd: s.spd, yOff: s.yOff, phase: s.phase });
  }

  return {
    group,
    update: (time) => {
      for (const it of items) {
        const a = time * it.spd + it.phase;
        const x = Math.sin(a) * it.r;
        const z = -9.5 + Math.cos(a) * (it.r * 0.52);
        const y = it.yOff + Math.sin(time * 0.8 + it.phase) * 0.45;
        const nx = Math.sin(a + 0.08) * it.r;
        const nz = -9.5 + Math.cos(a + 0.08) * (it.r * 0.52);
        it.pivot.position.set(x, y, z);
        // Local horizontal yaw (Object3D.lookAt takes world coords and pitched fish straight up)
        it.pivot.rotation.set(
          0,
          Math.atan2(nx - x, nz - z),
          Math.sin(time * 1.6 + it.phase) * 0.04,
          'YXZ'
        );
      }
    },
  };
}

// 5. DEEP SCATTERING LAYER (Sculpted Lanternfish swarm with glowing ventral photophores)
export function createDeepScatteringLayer(
  textures: ProceduralTextures,
  uniforms: OceanUniforms,
  count: number
): AnimatedEntity {
  const group = new THREE.Group();
  const { bodyGeo, finGeo } = buildSculptedFishGeometries({
    length: 0.48,
    maxHeight: 0.16,
    maxWidth: 0.09,
    tailPinch: 0.2,
    tailFork: 0.45,
    tailLength: 0.16,
    tailHeight: 0.2,
    dorsalHeight: 0.08,
    pectoralSpan: 0.12,
    lengthSegs: 12,
    radialSegs: 10,
  });

  const bodyMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.lanternfishColor,
      emissiveMap: textures.lanternfishColor,
      emissive: 0x38d2ff,
      emissiveIntensity: 0.65,
      bumpMap: textures.fishScaleBump,
      bumpScale: 0.015,
      roughness: 0.28,
      metalness: 0.48,
      clearcoat: 0.85,
    }),
    uniforms,
    {
      receiveCaustics: false,
      swim: { amp: 0.042, freq: 8.8, waveLen: 4.6, bodyLen: 0.48, headZ: 0.24 },
    }
  );
  const finMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0x8adfff,
      emissive: 0x45c8ff,
      emissiveIntensity: 0.42,
      map: textures.fishFinAlpha,
      alphaMap: textures.fishFinAlpha,
      transparent: true,
      opacity: 0.62,
      roughness: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    uniforms,
    {
      receiveCaustics: false,
      swim: { amp: 0.042, freq: 8.8, waveLen: 4.6, bodyLen: 0.48, headZ: 0.24 },
    }
  );

  const mesh = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const finMesh = new THREE.InstancedMesh(finGeo, finMat, count);
  mesh.frustumCulled = false;
  finMesh.frustumCulled = false;

  const seeds = new Float32Array(count * 4);
  const _dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    seeds[i * 4] = (Math.random() - 0.5) * 14;
    seeds[i * 4 + 1] = (Math.random() - 0.5) * 6.4;
    seeds[i * 4 + 2] = -8.5 - Math.random() * 11;
    seeds[i * 4 + 3] = 0.65 + Math.random() * 0.9;
  }

  group.add(mesh, finMesh);
  tagClickable(group, 'lanternfish');

  const _worldPos = new THREE.Vector3();
  const _toLamp = new THREE.Vector3();

  return {
    group,
    update: (time, _dt, _camPos, headlampPos, headlampDir, headlampIntensity) => {
      for (let i = 0; i < count; i++) {
        const bx = seeds[i * 4];
        const by = seeds[i * 4 + 1];
        const bz = seeds[i * 4 + 2];
        const spd = seeds[i * 4 + 3];

        const phaseX = time * 0.42 * spd + i;
        const phaseZ = time * 0.34 * spd + i * 0.7;
        let x = bx + Math.sin(phaseX) * 3.0;
        const y = by + Math.sin(time * 0.55 * spd + i * 1.3) * 1.25;
        const z = bz + Math.cos(phaseZ) * 2.0;

        const vx = Math.cos(phaseX) * 3.0 * 0.42 * spd;
        const vz = -Math.sin(phaseZ) * 2.0 * 0.34 * spd;

        _worldPos.set(x, y, z).add(group.position);
        _toLamp.copy(_worldPos).sub(headlampPos);
        const dist = _toLamp.length();
        if (headlampIntensity > 0.1 && dist < 24 && dist > 0.1) {
          const align = _toLamp.dot(headlampDir) / dist;
          if (align > 0.85) {
            x += Math.sin(i * 1.9) * 0.9;
          }
        }

        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, Math.atan2(vx, vz), Math.sin(time * 2.4 + i) * 0.04, 'YXZ');
        _dummy.scale.setScalar(1.05 + (i % 4) * 0.16);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        finMesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      finMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// 6. BIOLUMINESCENT JELLYFISH (Lathe bell + vertex pulsing + ribbon tentacles)
export function createBioluminescentJellyfish(
  uniforms: OceanUniforms,
  hueHex = 0x26d9ff,
  scale = 1
): AnimatedEntity {
  const group = new THREE.Group();
  group.scale.setScalar(scale);

  const bellPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.75),
    new THREE.Vector2(0.45, 0.7),
    new THREE.Vector2(0.85, 0.45),
    new THREE.Vector2(1.05, 0.08),
    new THREE.Vector2(1.0, -0.15),
    new THREE.Vector2(0.88, -0.05),
    new THREE.Vector2(0.6, 0.3),
    new THREE.Vector2(0.01, 0.45),
  ];
  const bellGeo = new THREE.LatheGeometry(bellPoints, 28);

  const bellMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uColor: { value: new THREE.Color(hueHex) },
      uPhase: { value: Math.random() * 6.28 },
      uBioDim: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime;
      uniform float uPhase;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vY;

      void main() {
        vec3 pos = position;
        float pulse = sin(uTime * 2.1 + uPhase);
        float rim = smoothstep(0.6, -0.15, pos.y);
        pos.xz *= 1.0 + pulse * 0.16 * rim;
        pos.y += pulse * 0.08 * (1.0 - rim);
        vY = pos.y;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uPhase;
      uniform float uBioDim;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vY;

      void main() {
        float fresnel = pow(1.0 - abs(dot(vNormalV, vViewDir)), 1.9);
        float ring = smoothstep(0.02, -0.14, vY);
        float shimmer = 0.75 + 0.25 * sin(uTime * 3.0 + uPhase);
        float intensity = (0.3 + 0.9 * fresnel + 0.7 * ring) * shimmer * uBioDim;
        gl_FragColor = vec4(uColor * intensity, clamp(intensity * 0.78, 0.08, 0.92));
      }
    `,
  });

  const bell = new THREE.Mesh(bellGeo, bellMat);
  group.add(bell);

  // Glowing core organ
  const coreGeo = new THREE.SphereGeometry(0.35, 14, 12);
  coreGeo.scale(0.9, 1.3, 0.9);
  const coreMat = new THREE.MeshStandardMaterial({
    color: hueHex,
    emissive: hueHex,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    transparent: true,
    opacity: 0.85,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 0.08;
  group.add(core);

  // Ribbon tentacles (TubeGeometry)
  const tentacleGroup = new THREE.Group();
  const tentMat = new THREE.MeshBasicMaterial({
    color: hueHex,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = 0.35 + (i % 2) * 0.42;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * r, -0.08, Math.sin(a) * r),
      new THREE.Vector3(Math.cos(a + 0.25) * (r * 0.9), -1.1, Math.sin(a + 0.25) * (r * 0.9)),
      new THREE.Vector3(Math.cos(a - 0.15) * (r * 1.15), -2.2, Math.sin(a - 0.15) * (r * 1.15)),
      new THREE.Vector3(Math.cos(a + 0.3) * (r * 0.7), -3.2, Math.sin(a + 0.3) * (r * 0.7)),
    ]);
    const tGeo = new THREE.TubeGeometry(curve, 14, 0.024, 5, false);
    tentacleGroup.add(new THREE.Mesh(tGeo, tentMat));
  }
  group.add(tentacleGroup);

  tagClickable(group, 'crystal-jelly');

  const basePos = new THREE.Vector3();
  let initialized = false;
  const _toObj = new THREE.Vector3();

  return {
    group,
    update: (time, _dt, _camPos, headlampPos, headlampDir, headlampIntensity) => {
      if (!initialized) {
        basePos.copy(group.position);
        initialized = true;
      }
      const p = bellMat.uniforms.uPhase.value;
      group.position.y = basePos.y + Math.sin(time * 0.8 + p) * 0.9;
      group.position.x = basePos.x + Math.cos(time * 0.35 + p) * 0.55;
      tentacleGroup.rotation.y = Math.sin(time * 0.6 + p) * 0.25;

      // Bioluminescence shines brightest when direct harsh spotlight is OFF it!
      _toObj.copy(group.position).sub(headlampPos);
      const dist = _toObj.length();
      const align = dist > 0.1 ? _toObj.dot(headlampDir) / dist : 0;
      const hitByBeam = headlampIntensity > 0.15 && align > 0.9 && dist < 35;
      const targetDim = hitByBeam ? 0.45 : 1.15;
      bellMat.uniforms.uBioDim.value = THREE.MathUtils.lerp(
        bellMat.uniforms.uBioDim.value,
        targetDim,
        0.08
      );
      coreMat.emissiveIntensity = bellMat.uniforms.uBioDim.value * 1.5;
    },
  };
}

// 7. GIANT SQUID SILHOUETTE (Architeuthis dux at ~960m)
export function createGiantSquid(
  textures: ProceduralTextures,
  uniforms: OceanUniforms
): AnimatedEntity {
  const group = new THREE.Group();

  const mantleMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0x7d2936,
      emissive: 0x160508,
      emissiveIntensity: 0.45,
      roughness: 0.42,
      metalness: 0.15,
      bumpMap: textures.organicBump,
      bumpScale: 0.05,
    }),
    uniforms,
    { receiveCaustics: false }
  );
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x101824,
    emissive: 0x14506e,
    emissiveIntensity: 0.85,
    roughness: 0.06,
    metalness: 0.4,
  });

  // Tapered mantle
  const mantlePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 4.6),
    new THREE.Vector2(0.42, 3.2),
    new THREE.Vector2(0.88, 1.0),
    new THREE.Vector2(0.92, -1.2),
    new THREE.Vector2(0.68, -2.3),
  ];
  const mantleGeo = new THREE.LatheGeometry(mantlePts, 20);
  mantleGeo.rotateX(Math.PI / 2);
  const mantle = new THREE.Mesh(mantleGeo, mantleMat);
  group.add(mantle);

  // Arrow tail fins
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.2, -0.8);
  finShape.lineTo(0, -1.8);
  finShape.lineTo(-1.2, -0.8);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  finGeo.rotateX(Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, mantleMat);
  fin.position.set(0, 0.05, 4.5);
  group.add(fin);

  // Head + huge deep-sea eyes
  const headGeo = new THREE.SphereGeometry(0.68, 16, 14);
  headGeo.scale(0.95, 0.9, 1.35);
  const head = new THREE.Mesh(headGeo, mantleMat);
  head.position.z = -2.6;
  group.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.24, 14, 14);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.56, 0.08, -2.55);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-0.56, 0.08, -2.55);
  group.add(eyeL, eyeR);

  // 8 arms + 2 long feeding tentacles
  const armsPivot = new THREE.Group();
  armsPivot.position.z = -3.1;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0),
      new THREE.Vector3(Math.cos(a) * 0.55, Math.sin(a) * 0.55, -1.8),
      new THREE.Vector3(Math.cos(a) * 0.25, Math.sin(a) * 0.25, -3.7),
    ]);
    armsPivot.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.08, 6, false), mantleMat));
  }
  for (let s = -1; s <= 1; s += 2) {
    const tCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.3, -0.1, 0),
      new THREE.Vector3(s * 0.7, -0.35, -3.2),
      new THREE.Vector3(s * 0.45, 0.2, -6.5),
    ]);
    armsPivot.add(new THREE.Mesh(new THREE.TubeGeometry(tCurve, 16, 0.055, 6, false), mantleMat));
  }
  group.add(armsPivot);

  const squidRim = new THREE.PointLight(0x5ac8e8, 22, 22, 1.4);
  squidRim.position.set(0.5, 2.2, 3.2);
  group.add(squidRim);

  tagClickable(group, 'giant-squid');

  return {
    group,
    update: (time) => {
      const a = time * 0.22;
      // Sleek horizontal broadside jetting left with arms trailing naturally right
      group.position.x = 4.6 + Math.sin(a) * 1.2;
      group.position.z = -18.2 + Math.cos(a * 0.7) * 0.55;
      group.rotation.set(
        0.04 + Math.sin(time * 0.65) * 0.03,
        -Math.PI * 0.48 + Math.sin(a * 0.9) * 0.12,
        0.22 + Math.sin(time * 0.7) * 0.04,
        'YXZ'
      );
      armsPivot.rotation.z = Math.sin(time * 0.9) * 0.14;
      armsPivot.rotation.x = Math.cos(time * 0.75) * 0.08;
    },
  };
}

// 8. HUMPBACK ANGLERFISH (Composite predator with glowing esca lure)
export function createAnglerfish(
  textures: ProceduralTextures,
  uniforms: OceanUniforms
): AnimatedEntity {
  const group = new THREE.Group();

  const skinMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.anglerfishColor,
      roughness: 0.52,
      metalness: 0.08,
      bumpMap: textures.organicBump,
      bumpScale: 0.12,
      clearcoat: 0.45,
      clearcoatRoughness: 0.35,
    }),
    uniforms,
    { receiveCaustics: false }
  );
  const toothMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0xf0f4f5,
      roughness: 0.16,
      metalness: 0.12,
      transparent: true,
      opacity: 0.9,
    }),
    uniforms,
    { receiveCaustics: false }
  );

  // Globular body with side-projected mottled skin UVs
  const bodyGeo = new THREE.SphereGeometry(0.95, 24, 18);
  bodyGeo.scale(0.88, 0.95, 1.25);
  assignSidePlanarUVs(bodyGeo, 1.2, -1.2, -0.95, 0.95);
  const body = new THREE.Mesh(bodyGeo, skinMat);
  group.add(body);

  // Glossy abyssal eyes catching headlamp light
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1620,
    emissive: 0x163848,
    emissiveIntensity: 0.45,
    roughness: 0.04,
    clearcoat: 1.0,
  });
  const eyeGeo = new THREE.SphereGeometry(0.095, 12, 12);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.56, 0.34, 0.68);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-0.56, 0.34, 0.68);
  group.add(eyeL, eyeR);

  // Lower jaw & curved needle teeth
  const jawGeo = new THREE.SphereGeometry(0.75, 16, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  jawGeo.scale(0.92, 0.65, 1.15);
  const jaw = new THREE.Mesh(jawGeo, skinMat);
  jaw.position.set(0, -0.25, 0.45);
  jaw.rotation.x = -0.35;
  group.add(jaw);

  const toothGeo = new THREE.ConeGeometry(0.032, 0.32, 6);
  for (let i = -4; i <= 4; i++) {
    const t = new THREE.Mesh(toothGeo, toothMat);
    const angle = i * 0.24;
    t.position.set(Math.sin(angle) * 0.52, -0.26, 0.65 + Math.cos(angle) * 0.5);
    t.rotation.x = -0.38;
    t.rotation.z = -angle * 0.22;
    group.add(t);
  }

  // Translucent rayed pectoral, dorsal & tail fins
  const finMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0x4b4052,
      map: textures.fishFinAlpha,
      alphaMap: textures.fishFinAlpha,
      transparent: true,
      opacity: 0.82,
      roughness: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    uniforms,
    { receiveCaustics: false }
  );
  const tailFinGeo = new THREE.PlaneGeometry(0.95, 0.82);
  tailFinGeo.rotateY(Math.PI / 2);
  const tailFin = new THREE.Mesh(tailFinGeo, finMat);
  tailFin.position.set(0, 0.0, -1.52);
  group.add(tailFin);

  const pecGeo = new THREE.PlaneGeometry(0.62, 0.42);
  const pecL = new THREE.Mesh(pecGeo, finMat);
  pecL.position.set(0.84, -0.18, -0.12);
  pecL.rotation.set(0.1, -0.55, -0.15);
  const pecR = new THREE.Mesh(pecGeo, finMat);
  pecR.scale.x = -1;
  pecR.position.set(-0.84, -0.18, -0.12);
  pecR.rotation.set(0.1, 0.55, 0.15);
  group.add(pecL, pecR);

  // Illicium stalk + glowing bacterial esca bulb
  const stalkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.72, 0.45),
    new THREE.Vector3(0, 1.38, 1.05),
    new THREE.Vector3(0, 1.05, 1.72),
    new THREE.Vector3(0, 0.48, 1.85),
  ]);
  const stalk = new THREE.Mesh(new THREE.TubeGeometry(stalkCurve, 14, 0.025, 6, false), skinMat);
  group.add(stalk);

  const lureMat = new THREE.MeshStandardMaterial({
    color: 0x8cf7ff,
    emissive: 0x3ef0d8,
    emissiveIntensity: 3.2,
    roughness: 0.15,
  });
  const lure = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), lureMat);
  lure.position.set(0, 0.44, 1.86);
  group.add(lure);

  const lureLight = new THREE.PointLight(0x4bf5df, 10, 12, 1.8);
  lureLight.position.copy(lure.position);
  group.add(lureLight);

  tagClickable(group, 'anglerfish');

  let baseY = 0;
  let hasBase = false;

  return {
    group,
    update: (time) => {
      if (!hasBase) {
        baseY = group.position.y;
        hasBase = true;
      }
      lureMat.emissiveIntensity = 2.0 + Math.sin(time * 3.5) * 0.45;
      lureLight.intensity = 4.2 + Math.sin(time * 3.5) * 0.8;

      const a = time * 0.24;
      // Strict horizontal side profile facing right-3/4 so jaw, teeth & esca lure silhouette cleanly
      group.position.x = 3.2 + Math.sin(a) * 0.95;
      group.position.z = -11.0 + Math.cos(a * 0.75) * 0.42;
      group.position.y = baseY + Math.sin(time * 0.85) * 0.22;
      group.rotation.set(
        Math.sin(time * 0.55) * 0.03,
        Math.PI * 0.44 + Math.sin(a * 0.85) * 0.12,
        -0.05 + Math.sin(a) * 0.03,
        'YXZ'
      );
    },
  };
}

// 9. VAMPIRE SQUID (Velvety cloak + ear fins + glowing blue fin tips)
export function createVampireSquid(uniforms: OceanUniforms): AnimatedEntity {
  const group = new THREE.Group();

  const cloakMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0x621c28,
      emissive: 0x1a060b,
      emissiveIntensity: 0.5,
      roughness: 0.78,
      metalness: 0.06,
    }),
    uniforms,
    { receiveCaustics: false }
  );

  // Bell-shaped webbed arms + mantle
  const mantleGeo = new THREE.ConeGeometry(0.62, 1.45, 18, 1, true);
  const mantle = new THREE.Mesh(mantleGeo, cloakMat);
  mantle.position.y = 0.2;
  group.add(mantle);

  const domeGeo = new THREE.SphereGeometry(0.45, 16, 12);
  domeGeo.scale(1, 1.3, 1);
  const dome = new THREE.Mesh(domeGeo, cloakMat);
  dome.position.y = 0.85;
  group.add(dome);

  // Large sapphire-blue eyes
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x16558f,
    emissive: 0x1d7ed6,
    emissiveIntensity: 0.9,
    roughness: 0.1,
  });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), eyeMat);
  eyeL.position.set(0.32, 0.55, 0.22);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), eyeMat);
  eyeR.position.set(-0.32, 0.55, 0.22);
  group.add(eyeL, eyeR);

  // Ear-like paddle fins + glowing photophore tips
  const earGeo = new THREE.SphereGeometry(0.28, 10, 8);
  earGeo.scale(1.6, 0.25, 0.7);
  const earL = new THREE.Mesh(earGeo, cloakMat);
  earL.position.set(0.55, 1.05, 0);
  const earR = new THREE.Mesh(earGeo, cloakMat);
  earR.position.set(-0.55, 1.05, 0);
  group.add(earL, earR);

  const glowMat = new THREE.MeshBasicMaterial({ color: 0x3bd8ff });
  const tipL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), glowMat);
  tipL.position.set(0.92, 1.05, 0);
  const tipR = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), glowMat);
  tipR.position.set(-0.92, 1.05, 0);
  group.add(tipL, tipR);

  const vampRim = new THREE.PointLight(0x4aa8ff, 16, 16, 1.5);
  vampRim.position.set(0.4, 1.6, 2.6);
  group.add(vampRim);

  tagClickable(group, 'vampire-squid');

  let baseY = 0;
  let hasBase = false;

  return {
    group,
    update: (time) => {
      if (!hasBase) {
        baseY = group.position.y;
        hasBase = true;
      }
      earL.rotation.z = Math.sin(time * 2.5) * 0.38;
      earR.rotation.z = -Math.sin(time * 2.5) * 0.38;
      const a = time * 0.22;
      // Crisp horizontal side profile gliding right with full flared webbed cloak trailing left inside frame
      group.position.x = 3.2 + Math.sin(a) * 0.85;
      group.position.z = -12.6 + Math.cos(a * 0.75) * 0.4;
      group.position.y = baseY + Math.sin(time * 0.8) * 0.2;
      group.rotation.set(
        -0.08 + Math.sin(time * 0.5) * 0.03,
        Math.PI * 0.46 + Math.sin(a * 0.85) * 0.1,
        -0.22 + Math.sin(a) * 0.03,
        'YXZ'
      );
    },
  };
}

// 10. GIANT SIPHONOPHORE CHAIN (Multi-meter glowing colonial spiral)
export function createGiantSiphonophore(uniforms: OceanUniforms): AnimatedEntity {
  const group = new THREE.Group();

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const a = t * Math.PI * 4.2;
    pts.push(
      new THREE.Vector3(Math.cos(a) * (1.8 + t * 2.2), (t - 0.5) * 4.5, Math.sin(a) * (1.8 + t * 2.2))
    );
  }
  const spineCurve = new THREE.CatmullRomCurve3(pts);
  const spineGeo = new THREE.TubeGeometry(spineCurve, 64, 0.06, 6, false);
  const spineMat = new THREE.MeshStandardMaterial({
    color: 0x7ef2ff,
    emissive: 0x2ec4ff,
    emissiveIntensity: 1.8,
    roughness: 0.2,
    transparent: true,
    opacity: 0.88,
  });
  const spine = new THREE.Mesh(spineGeo, spineMat);
  group.add(spine);

  // Glowing zooid nodes along chain
  const nodeGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const nodeMat = new THREE.MeshBasicMaterial({ color: 0xa5fbff });
  const nodes = new THREE.InstancedMesh(nodeGeo, nodeMat, 42);
  const _dummy = new THREE.Object3D();
  for (let i = 0; i < 42; i++) {
    spineCurve.getPoint(i / 41, _dummy.position);
    _dummy.scale.setScalar(0.65 + Math.sin(i * 0.8) * 0.35);
    _dummy.updateMatrix();
    nodes.setMatrixAt(i, _dummy.matrix);
  }
  nodes.instanceMatrix.needsUpdate = true;
  group.add(nodes);

  const siphGlow = new THREE.PointLight(0x4ad8ff, 10, 14, 1.6);
  siphGlow.position.set(0, 0.5, 2.0);
  group.add(siphGlow);

  // Subtle ambient glow
  void uniforms;
  tagClickable(group, 'siphonophore');

  const _toObj = new THREE.Vector3();
  let baseY = 0;
  let hasBase = false;

  return {
    group,
    update: (time, _dt, _camPos, headlampPos, headlampDir, headlampIntensity) => {
      if (!hasBase) {
        baseY = group.position.y;
        hasBase = true;
      }
      group.rotation.y = time * 0.14;
      group.position.y = baseY + Math.sin(time * 0.48) * 0.45;
      // Glow dims slightly under direct spotlight
      _toObj.copy(group.position).sub(headlampPos);
      const dist = _toObj.length();
      const dirDot = dist > 0.1 ? _toObj.dot(headlampDir) / dist : 0;
      const lit = headlampIntensity > 0.2 && dirDot > 0.9 && dist < 35;
      spineMat.emissiveIntensity = THREE.MathUtils.lerp(
        spineMat.emissiveIntensity,
        lit ? 0.75 : 2.1 + Math.sin(time * 2.2) * 0.35,
        0.08
      );
    },
  };
}

// 11. HADAL SNAILFISH (Pseudoliparis swirei — textured translucent body + rayed wing fins)
export function createHadalSnailfish(
  textures: ProceduralTextures,
  uniforms: OceanUniforms
): AnimatedEntity {
  const group = new THREE.Group();

  const { bodyGeo, finGeo } = buildSculptedFishGeometries({
    length: 2.05,
    maxHeight: 0.6,
    maxWidth: 0.52,
    bodyArch: 0.04,
    tailPinch: 0.08,
    snoutRound: 0.48,
    tailFork: 0.04,
    tailLength: 0.65,
    tailHeight: 0.36,
    dorsalHeight: 0.24,
    pectoralSpan: 0.72,
    pectoralZ: 0.36,
    lengthSegs: 20,
    radialSegs: 16,
  });

  const bodyMat = injectOceanShader(
    new THREE.MeshPhysicalMaterial({
      map: textures.snailfishColor,
      emissive: 0x2a1e24,
      emissiveIntensity: 0.34,
      roughness: 0.22,
      metalness: 0.02,
      transparent: true,
      opacity: 0.9,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
    }),
    uniforms,
    {
      receiveCaustics: false,
      swim: { amp: 0.16, freq: 3.6, waveLen: 5.2, bodyLen: 2.05, headZ: 1.02 },
    }
  );
  const finMat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0xf7e1e7,
      map: textures.fishFinAlpha,
      alphaMap: textures.fishFinAlpha,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    uniforms,
    {
      receiveCaustics: false,
      swim: { amp: 0.16, freq: 3.6, waveLen: 5.2, bodyLen: 2.05, headZ: 1.02 },
    }
  );
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1016,
    roughness: 0.06,
    clearcoat: 1.0,
  });

  group.add(new THREE.Mesh(bodyGeo, bodyMat), new THREE.Mesh(finGeo, finMat));

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), eyeMat);
  eyeL.position.set(0.16, 0.09, 0.74);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), eyeMat);
  eyeR.position.set(-0.16, 0.09, 0.74);
  group.add(eyeL, eyeR);

  const snailRim = new THREE.PointLight(0xb2dcff, 14, 14, 1.5);
  snailRim.position.set(0.4, 1.4, 2.4);
  group.add(snailRim);

  tagClickable(group, 'hadal-snailfish');

  return {
    group,
    update: (time) => {
      const a = time * 0.42;
      group.position.x = 0.8 + Math.sin(a) * 1.2;
      group.position.z = -10.5 + Math.cos(a) * 0.9;
      group.rotation.set(
        0,
        Math.atan2(Math.cos(a) * 1.2, -Math.sin(a) * 0.9),
        Math.sin(time * 1.9) * 0.05,
        'YXZ'
      );
    },
  };
}

// 12. HADAL AMPHIPOD SWARM (Hirondellea gigas at Stop 9 / ~8,150m)
export function createAmphipodSwarm(uniforms: OceanUniforms, count: number): AnimatedEntity {
  const group = new THREE.Group();

  const geo = new THREE.CapsuleGeometry(0.055, 0.16, 4, 8);
  geo.rotateX(Math.PI / 2);
  const mat = injectOceanShader(
    new THREE.MeshStandardMaterial({
      color: 0xf0d7b5,
      emissive: 0x3b2c1a,
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.18,
    }),
    uniforms,
    { receiveCaustics: false }
  );

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;

  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = (Math.random() - 0.5) * 4.4;
    seeds[i * 4 + 1] = (Math.random() - 0.5) * 3.4;
    seeds[i * 4 + 2] = -8.4 - Math.random() * 3.8;
    seeds[i * 4 + 3] = 0.7 + Math.random() * 1.1;
  }
  group.add(mesh);

  const swarmRim = new THREE.PointLight(0xffdfb0, 14, 16, 1.5);
  swarmRim.position.set(0, 1.0, -8.5);
  group.add(swarmRim);

  tagClickable(group, 'hadal-amphipod');

  const _dummy = new THREE.Object3D();
  const _target = new THREE.Vector3();

  return {
    group,
    update: (time, _dt, _camPos, headlampPos, headlampDir, headlampIntensity) => {
      // Amphipods gather subtly toward illuminated area of the spotlight
      _target.copy(headlampPos).addScaledVector(headlampDir, 12).sub(group.position);
      const attract = headlampIntensity > 0.2 ? 0.22 : 0;

      for (let i = 0; i < count; i++) {
        const sx = seeds[i * 4];
        const sy = seeds[i * 4 + 1];
        const sz = seeds[i * 4 + 2];
        const spd = seeds[i * 4 + 3];

        const px = time * 1.2 * spd + i;
        const py = time * 0.9 * spd + i * 1.3;
        const pz = time * 1.0 * spd + i * 2.0;

        const x = THREE.MathUtils.lerp(sx, _target.x * 0.25, attract) + Math.sin(px) * 1.1;
        const y = THREE.MathUtils.lerp(sy, _target.y * 0.2, attract) + Math.cos(py) * 0.55;
        const z = sz + Math.sin(pz) * 0.9;

        const vx = Math.cos(px) * 1.1 * 1.2 * spd;
        const vy = -Math.sin(py) * 0.55 * 0.9 * spd;
        const vz = Math.cos(pz) * 0.9 * 1.0 * spd;
        const horiz = Math.max(0.25, Math.hypot(vx, vz));

        _dummy.position.set(x, y, z);
        _dummy.rotation.set(
          THREE.MathUtils.clamp(-Math.atan2(vy, horiz), -0.14, 0.14),
          Math.atan2(vx, vz),
          0,
          'YXZ'
        );
        _dummy.scale.setScalar(1.45 + (i % 4) * 0.2);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// 13. IRIDESCENT CTENOPHORES (Comb jellies drifting at ~320m twilight transition)
export function createCombJellyCluster(count = 10): AnimatedEntity {
  const group = new THREE.Group();
  const bodyGeo = new THREE.SphereGeometry(0.28, 12, 10);
  bodyGeo.scale(0.85, 1.35, 0.85);
  const bodyMat = new THREE.MeshBasicMaterial({
    color: 0x62f0ff,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const ribGeo = new THREE.TorusGeometry(0.22, 0.015, 6, 18);
  ribGeo.rotateY(Math.PI / 2);
  const ribMat = new THREE.MeshBasicMaterial({
    color: 0x9b8cff,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const items: Array<{ root: THREE.Group; phase: number; bx: number; by: number; bz: number; rib: THREE.Mesh }> = [];
  for (let i = 0; i < count; i++) {
    const item = new THREE.Group();
    const core = new THREE.Mesh(bodyGeo, bodyMat);
    const rib = new THREE.Mesh(ribGeo, ribMat);
    const rib2 = new THREE.Mesh(ribGeo, ribMat);
    rib2.rotation.y = Math.PI / 2;
    item.add(core, rib, rib2);

    const bx = (Math.random() - 0.5) * 18;
    const by = (Math.random() - 0.5) * 14;
    const bz = -7 - Math.random() * 14;
    item.position.set(bx, by, bz);
    item.scale.setScalar(0.65 + (i % 4) * 0.28);
    group.add(item);
    items.push({ root: item, phase: Math.random() * Math.PI * 2, bx, by, bz, rib });
  }

  return {
    group,
    update: (time) => {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        it.root.position.y = it.by + Math.sin(time * 0.55 + it.phase) * 1.1;
        it.root.position.x = it.bx + Math.cos(time * 0.35 + it.phase) * 0.85;
        it.root.rotation.y = time * 0.25 + it.phase;
        it.rib.rotation.z = time * 0.9 + it.phase;
      }
    },
  };
}

// 14. TRANSLUCENT SALP CHAIN (Colonial drifting ribbon at ~610m)
export function createSalpChain(count = 18): AnimatedEntity {
  const group = new THREE.Group();
  const barrelGeo = new THREE.CapsuleGeometry(0.18, 0.34, 4, 10);
  const barrelMat = new THREE.MeshBasicMaterial({
    color: 0xa4f4ff,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreGeo = new THREE.SphereGeometry(0.06, 8, 8);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffe4b5,
    transparent: true,
    opacity: 0.85,
  });

  const links: THREE.Group[] = [];
  for (let i = 0; i < count; i++) {
    const link = new THREE.Group();
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = -0.05;
    link.add(barrel, core);
    link.position.set(i * 0.42 - count * 0.21, 0, -13);
    group.add(link);
    links.push(link);
  }

  return {
    group,
    update: (time) => {
      for (let i = 0; i < links.length; i++) {
        const l = links[i];
        const t = time * 0.7 + i * 0.45;
        l.position.y = Math.sin(t) * 1.15;
        l.position.z = -12.5 + Math.cos(t * 0.7) * 1.6;
        l.rotation.z = Math.cos(t) * 0.38;
      }
      group.position.x = Math.sin(time * 0.14) * 5.2;
    },
  };
}

