import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { RenderQuality } from '../domain/types';
import { RENDER_QUALITY } from '../data/renderQuality';
import { createWaterNormalTexture } from './textures';

export const LAKE = { x: 3, y: -.8, z: -46, rx: 34, rz: 38, ior: 1.333 } as const;
export const RIPPLE_SCALE = .018;

// A mesh in metres, with +V facing north. Concentrate the rings where the
// gravel shelf drops away. Depth comes from the same basin as the actual bed.
export function lakeGeometry(bed: (x: number, z: number) => number) {
  const segments = 160, rings = 28;
  const position: number[] = [], depth: number[] = [], uv: number[] = [], index: number[] = [];
  function vertex(x: number, y: number) {
    position.push(x, y, 0);
    depth.push(Math.max(0, LAKE.y - bed(x + LAKE.x, LAKE.z - y)));
    uv.push(.5 + x / (2 * LAKE.rx), .5 + y / (2 * LAKE.rz));
  }
  vertex(0, 0);
  for (let i = 1; i <= rings; i++) {
    const radius = 1 - (1 - i / rings) ** 2;
    const start = position.length / 3;
    for (let j = 0; j < segments; j++) {
      const theta = j * 2 * Math.PI / segments;
      vertex(LAKE.rx * radius * Math.cos(theta), LAKE.rz * radius * Math.sin(theta));
      const a = start + j, b = start + (j + 1) % segments;
      if (i === 1) index.push(0, a, b);
      else index.push(a - segments, a, b, a - segments, b, b - segments);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('waterDepth', new THREE.Float32BufferAttribute(depth, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A planar mirror for distant radiance, with a refracted path through shallow water. */
export function createLake(bed: (x: number, z: number) => number, sun: THREE.DirectionalLight,
  gravel: THREE.Texture, print = false) {
  const shader = {
    name: 'AlpineLakeReflection',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: /* glsl */`
      attribute float waterDepth;
      varying vec3 vWorldPosition;
      varying vec2 vUv;
      varying float thickness;
      void main() {
        vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
        vUv = uv;
        thickness = waterDepth;
        vec3 transformed = position;
        #include <project_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      #include <packing>
      uniform sampler2D tDiffuse, rippleMap, gravelMap, solarDepth;
      uniform mat4 solarMatrix;
      uniform vec2 texel;
      uniform vec3 sunDirection;
      uniform bool hasDepth;
      uniform mat4 textureMatrix;
      uniform samplerCube sky;
      uniform vec2 repeatUV;
      uniform bool tile;
      varying vec3 vWorldPosition;
      varying vec2 vUv;
      varying float thickness;
      const float ior = ${LAKE.ior};
      // The sun shadow map is orthographic. Bilinearly filter four depth
      // comparisons at the point where light enters the lake.
      float sunlightAt(vec3 entry) {
        if (!hasDepth) return 1.;
        vec3 p = (solarMatrix*vec4(entry,1.)).xyz;
        if (any(lessThan(p,vec3(0.))) || any(greaterThan(p,vec3(1.)))) return 1.;
        vec2 cell=p.xy/texel-.5, fraction=fract(cell);
        float sum=0.;
        for(int j=0;j<4;j++) {
          vec2 corner=vec2(float(j%2),float(j/2));
          vec2 uv=(floor(cell)+corner+.5)*texel;
          vec2 weight=mix(1.-fraction,fraction,corner);
          float depth=unpackRGBAToDepth(texture2D(solarDepth,uv));
          sum+=weight.x*weight.y*step(p.z-.00012,depth);
        }
        return sum;
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 path = vWorldPosition - cameraPosition;
        vec3 view = normalize(path);
        vec3 slope = texture2D(rippleMap, vUv * repeatUV).xyz * 2.0 - 1.0;
        vec3 normal = normalize(vec3(slope.x, 0., -slope.y) * ${RIPPLE_SCALE} + vec3(0.,slope.z,0.));
        vec3 ray = reflect(view, normal);
        // Project the change of direction in the mirror's own camera.
        // The matrix includes lens shift, focal length and the active print tile.
        vec3 delta = (ray - reflect(view, vec3(0,1,0))) * length(path);
        vec2 local = (vUv - .5) * vec2(${LAKE.rx * 2}.0, ${LAKE.rz * 2}.0);
        vec4 projected = textureMatrix * vec4(local + vec2(delta.x, -delta.z), delta.y, 1.);
        vec2 p = projected.xy / max(projected.w, 1e-5);
        float edge = max(abs(p.x-.5),abs(p.y-.5));
        float fade = tile ? 0. : smoothstep(.47,.5,edge);
        vec3 skyColor = textureCube(sky,vec3(-ray.x,ray.yz)).rgb;
        vec3 reflection = mix(texture2D(tDiffuse,p).rgb,skyColor,fade);

        // Snell's law and unpolarised dielectric Fresnel, air to water.
        float ci = clamp(-dot(view,normal),0.,1.);
        float ct = sqrt(1. - (1. - ci*ci)/(ior*ior));
        vec2 r = vec2(ci - ior * ct, ior * ci - ct) / vec2(ci + ior * ct, ior * ci + ct);
        float fresnel = .5 * dot(r,r);
        // Follow both refracted paths to a locally horizontal bed. A piling
        // shades transmitted light without blackening the sky reflection.
        vec3 down = refract(view,normal,1./ior);
        vec3 light = refract(-sunDirection,vec3(0.,1.,0.),1./ior);
        float waterToEye = thickness/max(.5,-down.y);
        float sunToBed = thickness/max(.5,-light.y);
        vec3 bed = vWorldPosition + down*waterToEye;
        vec3 entry = bed - light*sunToBed;
        vec3 transmittance = exp(-vec3(1.34,.58,.42)*(sunToBed+waterToEye));
        float sand = texture2D(gravelMap,bed.xz*.96).g;
        float direct = sunlightAt(entry);
        vec3 stones = vec3(.195,.164,.099)*(.54+2.45*sand)*(.29+.71*direct);
        vec3 bottom = mix(vec3(.012,.103,.122),stones,transmittance);
        gl_FragColor = vec4(mix(bottom,reflection,fresnel),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };
  const lake = new Reflector(lakeGeometry(bed), {
    textureWidth: 1024, textureHeight: 512, clipBias: 0.00002, multisample: 0, shader,
  });
  const uniforms = (lake.material as THREE.ShaderMaterial).uniforms;
  const ripples = createWaterNormalTexture();
  uniforms.rippleMap = { value: ripples };
  uniforms.gravelMap = { value: gravel };
  uniforms.solarMatrix = { value: sun.shadow.matrix };
  uniforms.solarDepth = { value: null };
  uniforms.hasDepth = { value: false };
  uniforms.texel = { value: new THREE.Vector2(1,1).divide(sun.shadow.mapSize) };
  uniforms.sunDirection = { value: new THREE.Vector3() };
  uniforms.repeatUV = { value: ripples.repeat };
  uniforms.tile = { value: false };
  uniforms.sky = { value: null };
  (lake.material as THREE.ShaderMaterial).addEventListener('dispose', () => ripples.dispose());
  let reuse = 0;
  const reflect = lake.onBeforeRender;
  lake.onBeforeRender = function (...args) {
    uniforms.solarDepth.value = sun.shadow.map?.texture ?? null;
    uniforms.hasDepth.value = !!sun.shadow.map && sun.visible;
    uniforms.sunDirection.value.subVectors(sun.position,sun.target.position).normalize();
    const background = args[1].background;
    uniforms.sky.value = background instanceof THREE.CubeTexture ? background : null;
    const crop = args[2].userData.printScale;
    uniforms.tile.value = !!crop && Math.min(...crop) < .999;
    if (!crop && args[2].userData.moving && reuse > 0) {
      reuse--;
      return;
    }
    reuse = 4;
    reflect.apply(this, args);
  };
  lake.name = 'alpine-lake-reflection';
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(LAKE.x, LAKE.y, LAKE.z);
  const target = lake.getRenderTarget();
  return { lake, target,
    setQuality(quality: RenderQuality) {
      const scale = RENDER_QUALITY[quality].resolutionScale * (print ? 2 : 1);
      const width = Math.round(1024 * scale), height = Math.round(512 * scale);
      if (target.width !== width || target.height !== height) {
        reuse = 0;
        target.setSize(width, height);
      }
    },
  };
}
