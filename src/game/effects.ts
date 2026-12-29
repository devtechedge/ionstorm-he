import * as THREE from 'three';
import { AERIAL_GLSL, OUTPUT_GLSL, SKY_GLSL, type AtmosphereUniforms } from './atmosphere';

export type ParticleKind = 'glow' | 'smoke';

export interface ParticleMeshes {
  glow: THREE.InstancedMesh;
  smoke: THREE.InstancedMesh;
  dispose: () => void;
}

const VERTEX = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec3 center = instanceMatrix[3].xyz;
  float s = length(instanceMatrix[0].xyz);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = center + (right * position.x + up * position.y) * s;
  vWorldPos = wp;
  vColor = instanceColor;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const GLOW_FRAGMENT = /* glsl */ `
uniform sampler2D uSprite;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying vec3 vWorldPos;
void main() {
  float a = texture2D(uSprite, vUv).a;
  // HDR additive core so the bloom pass picks up fire, sparks and engine glow
  gl_FragColor = vec4(vColor * (a * a * vAlpha * 2.8), 1.0);
  ${OUTPUT_GLSL}
}
`;

const SMOKE_FRAGMENT = /* glsl */ `
uniform sampler2D uSprite;
uniform sampler2D uIrrTex;
uniform vec3 uSunColor;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying vec3 vWorldPos;
${SKY_GLSL}
${AERIAL_GLSL}
void main() {
  float a = texture2D(uSprite, vUv).a * vAlpha;
  if (a < 0.01) discard;
  vec3 amb = texture2D(uIrrTex, vec2(0.25, 0.5)).rgb;
  vec3 col = vColor * (amb * 1.15 + uSunColor * 0.32);
  col = aerialApply(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, a);
  ${OUTPUT_GLSL}
}
`;

/** Camera-facing soft sprite batches: additive HDR glows and lit alpha-blended smoke. */
export function createParticleMeshes(
  uniforms: AtmosphereUniforms,
  hdr: boolean,
  sprite: THREE.Texture,
  max: number
): ParticleMeshes {
  const defines = hdr ? {} : { SKY_ENCODED: '' };
  const build = (fragmentShader: string, blending: THREE.Blending, order: number): THREE.InstancedMesh => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAlpha', alpha);
    const material = new THREE.ShaderMaterial({
      defines,
      uniforms: {
        uSprite: { value: sprite },
        uIrrTex: uniforms.uIrrTex,
        uSkyTex: uniforms.uSkyTex,
        uSunColor: uniforms.uSunColor,
        uFogParams: uniforms.uFogParams,
        uFogTint: uniforms.uFogTint,
      },
      vertexShader: VERTEX,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending,
    });
    const mesh = new THREE.InstancedMesh(geo, material, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = order;
    return mesh;
  };

  const smoke = build(SMOKE_FRAGMENT, THREE.NormalBlending, 1);
  const glow = build(GLOW_FRAGMENT, THREE.AdditiveBlending, 2);

  return {
    glow,
    smoke,
    dispose: () => {
      for (const mesh of [glow, smoke]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    },
  };
}
