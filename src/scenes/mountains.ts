import * as THREE from 'three';
import { createSurface, fbm2D } from './textures';

/**
 * One eroded alpine massif rather than stacked billboards: a single height field
 * carries several peaks at different depths, so ridges overlap naturally and the
 * silhouette, snow line and aerial perspective all come from the same surface.
 */

interface Summit {
  x: number;
  z: number;
  height: number;
  radius: number;
  sharpness: number;
}

const SUMMITS: Summit[] = [
  // High massif: a main horn with shoulders, so the crest is not a single cone.
  { x: 34, z: -320, height: 51, radius: 100, sharpness: 1.5 },
  { x: -34, z: -304, height: 36, radius: 74, sharpness: 1.45 },
  { x: 112, z: -334, height: 44, radius: 82, sharpness: 1.4 },
  { x: -148, z: -302, height: 42, radius: 92, sharpness: 1.4 },
  { x: 224, z: -352, height: 30, radius: 104, sharpness: 1.35 },
  { x: -292, z: -360, height: 28, radius: 116, sharpness: 1.3 },
  // Mid ridge, darker and partly forested.
  { x: -66, z: -232, height: 22, radius: 86, sharpness: 1.45 },
  { x: 96, z: -242, height: 27, radius: 80, sharpness: 1.4 },
  { x: -222, z: -222, height: 23, radius: 92, sharpness: 1.35 },
  // Forested foothills close to the far bank.
  { x: -128, z: -186, height: 17, radius: 84, sharpness: 1.3 },
  { x: 24, z: -190, height: 10, radius: 92, sharpness: 1.3 },
  { x: 186, z: -196, height: 15, radius: 88, sharpness: 1.3 },
];

const WIDTH = 900;
const DEPTH = 300;
const CENTER_Z = -270;
// Sculpt in a compact parameter domain, then convert to metres. Stretch the
// depth from the foot of the range so it still meets the 170 m ground patch.
const SCALE = 12;
const TOE_Z = -120;
const depthM = (z: number) =>
  z * SCALE + (1 - SCALE) * TOE_Z * THREE.MathUtils.smoothstep(z, -280, TOE_Z);
const SEGMENTS_X = 720;
const SEGMENTS_Z = 224;

const smoothstep = THREE.MathUtils.smoothstep;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const ridged = (value: number) => 1 - Math.abs(2 * value - 1);

/** Smooth cone envelope of every summit, with sharp saddles between them. */
function massifBase(x: number, z: number) {
  let height = 0;
  for (const summit of SUMMITS) {
    const distance = Math.hypot((x - summit.x) / summit.radius, (z - summit.z) / (summit.radius * 1.15));
    height = Math.max(height, summit.height * Math.pow(Math.max(0, 1 - distance), summit.sharpness));
  }
  // A broad shoulder ties the isolated cones into one range.
  return height + 8 * Math.exp(-(((z + 300) / 150) ** 2)) * (1 - smoothstep(Math.abs(x), 250, 430));
}

function buildMassif() {
  const geometry = new THREE.PlaneGeometry(WIDTH, DEPTH, SEGMENTS_X, SEGMENTS_Z).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const seed = 913;
  const channels = new Float32Array(position.count);
  const heights = new Float32Array(position.count);

  for (let i = 0; i < position.count; i++) {
    // Concentrate samples along the central skyline without shrinking the range.
    const horizontal = position.getX(i) / (WIDTH / 2);
    const x = WIDTH / 2 * horizontal * (0.36 + 0.64 * horizontal ** 2), localZ = position.getZ(i), worldZ = localZ + CENTER_Z;
    const u = (x + WIDTH / 2) / WIDTH, v = (localZ + DEPTH / 2) / DEPTH;

    // Domain warp bends the fractal ridges, avoiding a symmetrical cone.
    const warp = (fbm2D(u, v, 12, 5, seed, 4) - 0.5) * 54;
    const base = massifBase(x + warp * 0.55, worldZ);
    // Ridged multifractal: broad spurs first, then crags and fine rock detail.
    let ridgeSum = 0, amplitude = 1, norm = 0;
    for (let octave = 0; octave < 5; octave++) {
      const frequency = 14 * 2 ** octave;
      const sample = ridged(fbm2D(u + warp * 0.001, v,
        frequency, Math.round(frequency * 0.44), seed + octave * 17, 2));
      ridgeSum += sample * amplitude;
      norm += amplitude;
      amplitude *= 0.52;
    }
    ridgeSum /= norm;
    const gully = Math.pow(ridged(fbm2D(u + warp * 0.0008, v, 82, 13, seed + 17, 3)), 4);
    channels[i] = gully;
    // Deep striations descend obliquely from exposed upper ridges.
    const fracture = ridged(fbm2D(u + 0.034 * v + 0.00027 * warp, v, 148, 24, 732, 3));
    const carve = base * gully * 0.19 + smoothstep(base, 17, 43) * fracture ** 3 * 3.5;
    const emergence = smoothstep(localZ, -DEPTH / 2, -DEPTH / 2 + 26) * (1 - smoothstep(localZ, DEPTH / 2 - 30, DEPTH / 2));
    const height = Math.max(-1.4, base * (0.68 + ridgeSum * 0.66) - carve) * emergence - 1.4;
    // Taper the foothills along with their distance to the viewer.
    const z = depthM(worldZ);
    const relief = (z / worldZ) * (.7 + .3 * smoothstep(-worldZ, 195, 300));
    position.setXYZ(i, x * SCALE, -1.4 + (height + 1.4) * relief, z);
    heights[i] = height;
  }
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;

  const colors = new Float32Array(3 * position.count);
  const rockDark = new THREE.Color('#28262a');
  const rockMid = new THREE.Color('#394558');
  const rockLight = new THREE.Color('#796858');
  const forest = new THREE.Color('#21372d');
  const meadow = new THREE.Color('#34321f');
  const snowLit = new THREE.Color('#e6eef2');
  const snowShade = new THREE.Color('#7795b4');
  const haze = new THREE.Color('#a9c7de');
  const color = new THREE.Color(), snow = new THREE.Color(), rock = new THREE.Color();

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i), y = heights[i];
    const u = .5 + x / (WIDTH * SCALE), v = 1 - geometry.attributes.uv.getY(i);
    const ny = normal.getY(i), north = -normal.getZ(i);

    // Sedimentary bands and bleached ribs.
    const strata = 0.5 + 0.5 * Math.sin(y * 0.55 + fbm2D(u, v, 9, 6, seed + 23, 3) * 5.5);
    const band = fbm2D(u, v, 13, 8, seed + 29, 2);
    rock.copy(rockDark).lerp(rockMid, strata * 0.75);
    rock.lerp(rockLight, clamp01(band * 1.3 - 0.3) * 0.5);
    // Meadow at the toe, dark conifer belt, then bare rock.
    const meadowTint = 1 - smoothstep(y, 0.5, 4);
    const forestTint = smoothstep(y, 1.5, 6) * (1 - smoothstep(y, 20, 29));
    const forestNoise = fbm2D(u, v, 220, 44, seed + 37, 3);
    color.copy(rock)
      .lerp(forest, forestTint * (0.45 + forestNoise * 0.55))
      .lerp(meadow, meadowTint * 0.9);

    // Snow accumulates above the snow line on ledges, and fills the couloirs.
    const gully = channels[i];
    const snowLine = 33 + (fbm2D(u, v, 17, 10, seed + 31, 4) - 0.5) * 10 - gully * 7;
    // Deep channels retain snow below the main line. High, steep ribs
    // still expose rock between the snowfields.
    const altitude = smoothstep(y, snowLine - 3, snowLine + 9);
    const retention = ny + 0.17 * gully + 0.09 * altitude + 0.06 * north;
    const talus = fbm2D(u+.024*v,v,319,59,seed+9,2);
    const coverage = altitude * smoothstep(retention + .35*(talus-.5), .63, .85);

    snow.copy(snowShade).lerp(snowLit, clamp01(0.22 + ny * 0.78));
    color.lerp(snow, coverage);

    // Retain only sheltered crevices and distant haze in the base colour.
    // The actual light direction can be changed on the shooting rig.
    color.multiplyScalar((1 - .41 * gully) * (1 + (.5 - talus)*.46));
    const cloudShadow = fbm2D(u, v, 3, 2, seed + 53, 3);
    const distance = Math.hypot(x, z);
    color.lerp(haze, smoothstep(distance, 500, 3620) * .065);
    const mist = Math.exp(-(((y - 18 - cloudShadow * 6) / 6) ** 2));
    color.lerp(haze, mist * 0.063 * smoothstep(distance, 800, 2350));
    color.toArray(colors,3*i);
    // Keep the grain in world metres despite the higher sampling density
    // near the skyline. A small skew follows the dip of the bedding.
    geometry.attributes.uv.setXY(i,(x + .23*position.getY(i))/324,(-z+.44*position.getY(i))/324);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Build the massif with a finely tiled rock normal map. */
export function addAlpineMassif(parent: THREE.Object3D) {
  const rockSurface = createSurface({
    size: 384, normalStrength: 4.5,
    height: (u,v) => {
      const warp = .075 * (fbm2D(u,v,6,5,735,3)-.5);
      const crack = ridged(fbm2D(u+warp,v,32,9,733,3));
      return .47*fbm2D(u,v,13,7,732,4) + .36*crack**4 + .17*fbm2D(u,v,122,95,739,2);
    },
    color: (_u, _v, h) => {
      const albedo = .69 + .58*h;
      return [albedo, albedo, albedo];
    },
  });
  const material = new THREE.MeshStandardMaterial({
    ...rockSurface, vertexColors: true, roughness: 0.97, metalness: 0,
    normalScale: new THREE.Vector2(.62,.62),
    envMapIntensity: 0.4,
  });
  const mesh = new THREE.Mesh(buildMassif(), material);
  mesh.name = 'eroded-alpine-massif';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
