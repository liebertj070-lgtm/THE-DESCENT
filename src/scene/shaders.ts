import * as THREE from 'three';

export interface OceanUniforms {
  uTime: { value: number };
  uDepth: { value: number };
  uAbsorptionRGB: { value: THREE.Vector3 };
  uSunIntensity: { value: number };
  uCausticsStrength: { value: number };
  uHeadlampPos: { value: THREE.Vector3 };
  uHeadlampDir: { value: THREE.Vector3 };
  uHeadlampIntensity: { value: number };
}

export function createOceanUniforms(): OceanUniforms {
  return {
    uTime: { value: 0 },
    uDepth: { value: 0 },
    uAbsorptionRGB: { value: new THREE.Vector3(1, 1, 1) },
    uSunIntensity: { value: 1 },
    uCausticsStrength: { value: 1 },
    uHeadlampPos: { value: new THREE.Vector3(0, 0, 0) },
    uHeadlampDir: { value: new THREE.Vector3(0, 0, -1) },
    uHeadlampIntensity: { value: 0 },
  };
}

/**
 * Injects physically motivated wavelength absorption and projected shallow caustics
 * into standard PBR materials while preserving full Three.js SpotLight headlamp
 * lighting and RoomEnvironment reflections.
 */
export interface OceanSwimOptions {
  amp: number;
  freq: number;
  waveLen?: number;
  bodyLen: number;
  headZ: number;
  mode?: 'fish' | 'wing' | 'jelly';
}

export function injectOceanShader<T extends THREE.MeshStandardMaterial>(
  material: T,
  uniforms: OceanUniforms,
  options: {
    receiveCaustics?: boolean;
    sunTintWeight?: number;
    swim?: OceanSwimOptions;
  } = {}
): T {
  const receiveCaustics = options.receiveCaustics ?? true;
  const sunTintWeight = options.sunTintWeight ?? 0.85;
  const swim = options.swim;
  const swimKey = swim
    ? `_sw_${swim.mode ?? 'fish'}_${swim.amp.toFixed(3)}_${swim.freq.toFixed(2)}_${swim.bodyLen.toFixed(2)}_${swim.headZ.toFixed(2)}`
    : '';

  material.customProgramCacheKey = () =>
    `ocean_pbr_${receiveCaustics ? 1 : 0}_${sunTintWeight.toFixed(2)}${swimKey}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uAbsorptionRGB = uniforms.uAbsorptionRGB;
    shader.uniforms.uCausticsStrength = uniforms.uCausticsStrength;
    shader.uniforms.uHeadlampPos = uniforms.uHeadlampPos;
    shader.uniforms.uHeadlampDir = uniforms.uHeadlampDir;
    shader.uniforms.uHeadlampIntensity = uniforms.uHeadlampIntensity;

    const swimVertexSnippet = swim
      ? swim.mode === 'wing'
        ? `
        float wingPhaseOffset = 0.0;
        #ifdef USE_INSTANCING
          wingPhaseOffset = instanceMatrix[3].x * 0.91 + instanceMatrix[3].y * 0.73 + instanceMatrix[3].z * 1.17;
        #endif
        float wingDist = abs( transformed.x );
        float wingNorm = clamp( wingDist / ${Math.max(0.1, swim.bodyLen).toFixed(3)}, 0.0, 1.0 );
        float wingPhase = uTime * ${swim.freq.toFixed(3)} + wingPhaseOffset - wingNorm * ${(swim.waveLen ?? 2.6).toFixed(3)} - transformed.z * 0.35;
        transformed.y += sin( wingPhase ) * ${swim.amp.toFixed(4)} * wingNorm * wingNorm;`
        : swim.mode === 'jelly'
          ? `
        float jellyPhaseOffset = 0.0;
        #ifdef USE_INSTANCING
          jellyPhaseOffset = instanceMatrix[3].x * 1.13 + instanceMatrix[3].y * 0.67 + instanceMatrix[3].z * 0.89;
        #endif
        float jellyTop = ${swim.headZ.toFixed(3)};
        float jellySpan = ${Math.max(0.1, swim.bodyLen).toFixed(3)};
        float jellyDown = clamp( (jellyTop - transformed.y) / jellySpan, 0.0, 1.2 );
        float jPulse = sin( uTime * ${swim.freq.toFixed(3)} + jellyPhaseOffset - jellyDown * ${(swim.waveLen ?? 3.4).toFixed(3)} );
        float bellMask = smoothstep( 0.05, 0.42, jellyDown ) * (1.0 - smoothstep( 0.52, 0.95, jellyDown ) * 0.65);
        float tentMask = smoothstep( 0.45, 1.05, jellyDown );
        transformed.xz *= 1.0 + jPulse * ${(swim.amp * 0.85).toFixed(4)} * bellMask;
        transformed.y += jPulse * ${(swim.amp * 0.25).toFixed(4)} * (1.0 - bellMask);
        transformed.x += sin( uTime * ${(swim.freq * 0.72).toFixed(3)} + jellyPhaseOffset - jellyDown * 5.0 ) * ${(swim.amp * 0.75).toFixed(4)} * tentMask;
        transformed.z += cos( uTime * ${(swim.freq * 0.61).toFixed(3)} + jellyPhaseOffset - jellyDown * 4.4 ) * ${(swim.amp * 0.65).toFixed(4)} * tentMask;`
          : `
        float fishPhaseOffset = 0.0;
        #ifdef USE_INSTANCING
          fishPhaseOffset = instanceMatrix[3].x * 1.31 + instanceMatrix[3].y * 0.97 + instanceMatrix[3].z * 1.13;
        #endif
        float zNorm = clamp( (${swim.headZ.toFixed(3)} - transformed.z) / ${Math.max(0.05, swim.bodyLen).toFixed(3)}, 0.0, 1.15 );
        float swimEnv = smoothstep( 0.08, 1.0, zNorm );
        float swimAngle = uTime * ${swim.freq.toFixed(3)} + fishPhaseOffset - zNorm * ${(swim.waveLen ?? 4.8).toFixed(3)};
        transformed.x += sin( swimAngle ) * ${swim.amp.toFixed(4)} * swimEnv * (0.28 + 0.72 * swimEnv);`
      : '';

    const swimVertexHeader = swim ? `uniform float uTime;\n` : '';

    shader.vertexShader =
      `${swimVertexHeader}varying vec3 vOceanWorldPos;\nvarying vec3 vOceanWorldNormal;\n` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>${swimVertexSnippet}`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
        vec4 oceanWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          oceanWp = instanceMatrix * oceanWp;
        #endif
        oceanWp = modelMatrix * oceanWp;
        vOceanWorldPos = oceanWp.xyz;
        vec3 oceanWn = objectNormal;
        #ifdef USE_INSTANCING
          oceanWn = mat3( instanceMatrix ) * oceanWn;
        #endif
        vOceanWorldNormal = normalize( mat3( modelMatrix ) * oceanWn );`
        );

    shader.fragmentShader =
      `
      uniform float uTime;
      uniform vec3 uAbsorptionRGB;
      uniform float uCausticsStrength;
      uniform vec3 uHeadlampPos;
      uniform vec3 uHeadlampDir;
      uniform float uHeadlampIntensity;
      varying vec3 vOceanWorldPos;
      varying vec3 vOceanWorldNormal;

      float oceanCausticPattern(vec2 uv, float t) {
        vec2 p = uv * 0.24;
        float c1 = sin(p.x * 3.1 + t * 1.15 + sin(p.y * 2.7 - t * 0.9));
        float c2 = cos(p.y * 3.5 - t * 1.05 + cos(p.x * 2.3 + t * 0.85));
        float v = abs(c1 + c2);
        return pow(clamp(1.0 - v * 0.55, 0.0, 1.0), 3.4);
      }
      ` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        // 1. Wavelength absorption on sunlit water column (headlamp cone preserves true local spectrum)
        vec3 toFrag = vOceanWorldPos - uHeadlampPos;
        float fragDist = length(toFrag);
        vec3 toFragDir = toFrag / max(fragDist, 0.001);
        float beamAlign = smoothstep(0.76, 0.97, dot(toFragDir, normalize(uHeadlampDir)));
        float beamAtten = 1.0 / (1.0 + 0.0028 * fragDist * fragDist);
        float beamRestore = clamp(uHeadlampIntensity * beamAlign * beamAtten * 2.2, 0.0, 1.0);

        vec3 sunSpectrum = mix(vec3(1.0), uAbsorptionRGB, ${sunTintWeight.toFixed(2)});
        vec3 finalSpectrum = mix(sunSpectrum, vec3(1.0), beamRestore);
        gl_FragColor.rgb *= mix(vec3(1.0), finalSpectrum, 0.9);

        // 2. Projected shallow caustics on upward-facing surfaces
        ${
          receiveCaustics
            ? `
        if (uCausticsStrength > 0.01) {
          float upFacing = smoothstep(-0.15, 0.85, vOceanWorldNormal.y);
          float cVal = oceanCausticPattern(vOceanWorldPos.xz + vOceanWorldPos.y * 0.15, uTime);
          float cVal2 = oceanCausticPattern(vOceanWorldPos.xz * 1.37 - 4.2, uTime * 1.28);
          float caustic = (cVal * 0.65 + cVal2 * 0.35) * upFacing * uCausticsStrength;
          gl_FragColor.rgb += vec3(0.45, 0.88, 1.0) * caustic * 0.48;
        }
        `
            : ''
        }

        #include <dithering_fragment>
        `
      );
  };

  return material;
}

export const UnderwaterLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    tLensDirt: { value: null },
    uTime: { value: 0 },
    uChromatic: { value: 0.002 },
    uGrain: { value: 0.01 },
    uVignette: { value: 0.56 },
    uAscentBlur: { value: 0.0 },
    uLensDirtStrength: { value: 0.24 },
    uCursorUV: { value: new THREE.Vector2(0.5, 0.5) },
    uCursorVel: { value: new THREE.Vector2(0, 0) },
    uCursorThrash: { value: 0.0 },
    uAspect: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tLensDirt;
    uniform float uTime;
    uniform float uChromatic;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uAscentBlur;
    uniform float uLensDirtStrength;
    uniform vec2 uCursorUV;
    uniform vec2 uCursorVel;
    uniform float uCursorThrash;
    uniform float uAspect;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      // 1. Subtle, gentle housing dome geometry (reduced from heavy screen warp)
      vec2 baseUv = 0.5 + centered * (1.0 + 0.015 * r2);

      // 2. Dynamic hydrodynamic water displacement & fluid wake
      vec2 toCursor = vUv - uCursorUV;
      toCursor.x *= uAspect;
      float cDist = length(toCursor);

      // Viscous fluid wake envelope (smooth Hermite falloff)
      float wakeEnv = smoothstep(0.34, 0.0, cDist);

      // Drag displacement: water pushed along cursor motion vector
      vec2 dragDisp = -uCursorVel * wakeEnv * 0.38;

      // Hydrodynamic eddy vortex / curl shedding in the wake of the cursor
      vec2 perpDir = vec2(-toCursor.y, toCursor.x) / max(cDist, 0.001);
      float swirlWave = sin(cDist * 26.0 - uTime * 6.5) * exp(-cDist * 7.5);
      vec2 vortexDisp = perpDir * swirlWave * 0.022;

      // Soft circular pressure wavelets that ripple outward when moving/thrashing
      vec2 radialDir = toCursor / max(cDist, 0.001);
      float rippleWave = sin(cDist * 34.0 - uTime * 9.0) * 0.009 * wakeEnv;
      vec2 rippleDisp = radialDir * rippleWave;

      vec2 fluidOffset = (dragDisp + vortexDisp + rippleDisp) * uCursorThrash;
      fluidOffset.x /= uAspect;

      vec2 distortedUv = baseUv + fluidOffset;

      // Chromatic aberration: edge housing dispersion + fluid refraction shear
      vec2 caOffset = centered * uChromatic * (0.5 + 2.0 * r2) + fluidOffset * 0.32;

      vec3 col;
      if (uAscentBlur > 0.01) {
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 5; i++) {
          float fi = float(i) / 4.0;
          vec2 sampleUv = mix(distortedUv, vec2(0.5), fi * uAscentBlur * 0.08);
          acc.r += texture2D(tDiffuse, clamp(sampleUv + caOffset, 0.001, 0.999)).r;
          acc.g += texture2D(tDiffuse, clamp(sampleUv, 0.001, 0.999)).g;
          acc.b += texture2D(tDiffuse, clamp(sampleUv - caOffset, 0.001, 0.999)).b;
        }
        col = acc / 5.0;
      } else {
        col.r = texture2D(tDiffuse, clamp(distortedUv + caOffset, 0.001, 0.999)).r;
        col.g = texture2D(tDiffuse, clamp(distortedUv, 0.001, 0.999)).g;
        col.b = texture2D(tDiffuse, clamp(distortedUv - caOffset, 0.001, 0.999)).b;
      }

      // Subtle lens dirt illuminated by bright pixels
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      float dirt = texture2D(tLensDirt, vUv).r;
      col += dirt * uLensDirtStrength * smoothstep(0.25, 0.95, luma) * vec3(0.75, 0.9, 1.0);

      // Cinema film grain
      float grain = (hash12(vUv * 850.0 + fract(uTime * 17.3)) - 0.5) * uGrain;
      col += grain;

      // Optical housing vignette: near-black abyssal navy corners, luminous center
      float vig = smoothstep(0.92, 0.2, length(centered) * (0.88 + uVignette));
      vec3 navyCorner = vec3(0.006, 0.045, 0.092);
      col = mix(navyCorner + col * 0.18, col * 1.04, vig);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};
