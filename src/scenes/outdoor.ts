import { applyAfternoonSky, positionAfternoonSun } from './afternoonSky';
import { addVisibleSun } from './sunlight';
import { addStreetLamp } from './fixtures';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OUTDOOR_POSE_LIMITS } from '../domain/camera';
import type { SceneDefinition } from './types';
import { makeBroadleafTree, makeGrassTuft, seededRandom } from './helpers';
import { createModeling, disposeScene, surfaceMaterial } from './modeling';
import { createSurface, fbm2D } from './textures';
import { createLake, LAKE } from './lake';
import { addAlpineMassif } from './mountains';
import { addLanding, landingClearance, landingPoint, boatPoint } from './landing';
import { addConifers } from './conifers';
import { foliageMaterial, meadow, blossomGeometry } from './botanical';

/** The lake is a real depression; terrain never covers the water inside its basin. */
export function terrainHeight(x: number, z: number): number {
  const r = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  // Small rocky coves within the outer rim. Keep the entire mesh edge buried.
  const distance = r + Math.sin(Math.PI * THREE.MathUtils.smoothstep(r, .7, 1)) *
    (.038 * Math.sin(.25*x + .11*z) + .024 * Math.cos(.58*z - .24*x) + .01 * Math.sin(1.42*x + .71*z));
  const shore = THREE.MathUtils.smoothstep(distance, 0.74, 1.0);
  const hills = Math.max(-0.25, 0.7 + 1.4 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.06)
    + 0.35 * Math.sin(x * 0.31 + z * 0.19) + 0.12 * Math.cos(x * 0.7 - z * 0.53));
  // A low gravel shelf exposes the reflection. The foreground rises gradually
  // towards the camera, with taller banks either side of the water.
  const slope = THREE.MathUtils.smoothstep(z, -9, 20);
  const meadow = -0.48 + 3.2 * slope + (0.06 + 0.16 * slope) * hills;
  const nearBank = THREE.MathUtils.smoothstep(z, -26, -10)
    * (1 - THREE.MathUtils.smoothstep(Math.abs(x - 3), 9, 30));
  const farSlope = THREE.MathUtils.smoothstep(-z, 80, 147)
    * (1.4 + 5.1 * THREE.MathUtils.smoothstep(x, -34, 49) + hills);
  return THREE.MathUtils.lerp(-2.2 - 3.1 * (1 - THREE.MathUtils.smoothstep(r, .17, .81)), THREE.MathUtils.lerp(hills, meadow, nearBank) + farSlope, shore);
}

/** Locate the flooded edge of the depression, including the sloping far bank. */
export function waterlineRadius(angle: number) {
  const dx = LAKE.rx * Math.cos(angle), dz = LAKE.rz * Math.sin(angle);
  let low = .74, high = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (low+high)/2;
    if (terrainHeight(LAKE.x+dx*mid, LAKE.z+dz*mid) < LAKE.y) low = mid;
    else high = mid;
  }
  return (low+high)/2;
}

// Match these focus shortcuts to visible surfaces, including the first
// flower's root and its exact stem length.
const fieldFlower = { x: -.73, z: 9.62, height: .38 };
const birchPoint = { x: -2.852, y: 3.40981, z: 2.1635 };

export const outdoorScene: SceneDefinition = {
  id: 'outdoor', name: '室外高山湖畔', subtitle: 'ALPINE LAKESIDE · CLEAR AFTERNOON 16:00',
  defaultPose: { x: 1.8, y: 4.36, z: 18, yawDeg: 1.2, pitchDeg: -1.45 },
  cameraNear: 0.10, cameraFar: 7100,
  poseLimits: { ...OUTDOOR_POSE_LIMITS, floorHeight: (x,z) => terrainHeight(x,z) + .18 },
  defaultFocusPoint: birchPoint,
  landmarks: [
    { id: 'foreground', label: '前景 · 野花', position: {
      x: fieldFlower.x, y: terrainHeight(fieldFlower.x,fieldFlower.z) + fieldFlower.height, z: fieldFlower.z,
    } },
    { id: 'tree', label: '中景 · 桦树', position: birchPoint },
    { id: 'boat', label: '木艇', position: boatPoint },
    { id: 'landing', label: '栈桥', position: landingPoint },
    { id: 'lake', label: '湖面', position: { x: 3, y: -0.8, z: -46 } },
    { id: 'mountain', label: '远山', position: { x: 377.13, y: 568.596, z: -3546.82 } },
  ],
  create(context) {
    const scene = new THREE.Scene();
    // Clear alpine air retains a little blue atmospheric perspective at long distances.
    scene.fog = new THREE.FogExp2('#a8c8e4', 0.000107);
    const sky = applyAfternoonSky(scene, 'outdoor');
    const { mesh } = createModeling(scene);
    const rand = seededRandom(20240721);

    const groundSurface = createSurface({ size: 512, repeat: [128, 128], normalStrength: 3.8,
      height: (u,v) => .62*fbm2D(u,v,12,12,81) + .38*fbm2D(u,v,115,90,82,2),
      color: (_u, _v, h) => [0.38 + h * 0.34, 0.39 + h * 0.31, 0.27 + h * 0.25],
    });
    const groundMaterial = surfaceMaterial(groundSurface, '#eeead5');
    groundMaterial.vertexColors = true;
    const ground = new THREE.PlaneGeometry(340, 340, 220, 220).rotateX(-Math.PI / 2);
    const gp = ground.attributes.position;
    const colors = new Float32Array(gp.count * 3);
    const dryGrass = new THREE.Color('#b7ab6b');
    const gravelTint = new THREE.Color('#dacbb5');
    const concentrate = (v: number) => v * (.36 + .64 * (v/170) ** 2);
    const color = new THREE.Color();
    for (let i = 0; i < gp.count; i++) {
      // Redistribute the grid to the camera and near shore without extra faces.
      const x = concentrate(gp.getX(i)), z = concentrate(gp.getZ(i));
      const y = terrainHeight(x,z);
      gp.setXYZ(i,x,y,z);
      ground.attributes.uv.setXY(i,x/340+.5,.5-z/340);
      const beach = 1 - THREE.MathUtils.smoothstep(y - LAKE.y, .15, .83);
      const cover = fbm2D(x/150,z/150,16,12,416,3);
      const patch = THREE.MathUtils.smoothstep(cover, .31, .73);
      color.set('#57774a').lerp(dryGrass,patch).lerp(gravelTint,beach)
        .multiplyScalar((.69 + .57 * patch) * (.56 + .44*THREE.MathUtils.smoothstep(y-LAKE.y,0,.19)))
        .toArray(colors,i*3);
    }
    ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ground.computeVertexNormals();
    mesh(ground, groundMaterial);

    addLanding(scene,terrainHeight);
    // The far bank is interrupted by stones and reeds, rather than a rectangular plane edge.
    const rock = createSurface({ size: 512, repeat: [2, 2], normalStrength: 4.4,
      height: (u, v) => fbm2D(u, v, 18, 18, 117) * 0.6 + fbm2D(u, v, 80, 80, 118) * 0.25,
      color: (u, v, h) => { const moss = fbm2D(u, v, 6, 7, 19) > 0.64;
        return moss ? [0.29 + h * 0.13, 0.33 + h * 0.16, 0.16 + h * 0.1]
          : [0.40 + h * 0.20, 0.40 + h * 0.19, 0.35 + h * 0.18]; },
    });
    const stoneMaterial = surfaceMaterial(rock, '#e5e3d5', 0.93);
    // Fractured, partially buried boulders share one mesh across shore and trail.
    const stoneSource = new THREE.IcosahedronGeometry(1, 4);
    const stoneGeometry = mergeVertices(stoneSource);
    stoneSource.dispose();
    const vertices = stoneGeometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
      const grain = 1 + 0.13 * Math.sin(4 * x + 2 * z) * Math.cos(3 * y - z) + .033 * Math.sin(13*x-8*y)*Math.cos(9*z+3*x);
      vertices.setXYZ(i, x * grain + 0.12 * y, Math.min(y * grain, 0.67 + 0.17 * x), z * grain);
    }
    stoneGeometry.computeVertexNormals();
    const stones = new THREE.InstancedMesh(stoneGeometry, stoneMaterial, 75 + 16);
    stones.castShadow = stones.receiveShadow = true;
    scene.add(stones);
    const stone = new THREE.Object3D();
    let boulders = 0;
    for (let i = 0; i < 75; i++) {
      const angle = rand() * Math.PI * 2;
      const x = 3 + Math.cos(angle) * (31 + rand() * 5);
      const z = -46 + Math.sin(angle) * (35 + rand() * 4);
      const size = 0.10 + rand() * 0.46;
      stone.position.set(x, terrainHeight(x, z), z);
      stone.scale.set(1.5, 0.5, 0.8 + rand()).multiplyScalar(size);
      stone.rotation.set(rand(), rand() * 6.28, rand());
      stone.updateMatrix();
      if (landingClearance(x,z) > 2.2*size) stones.setMatrixAt(boulders++,stone.matrix);
    }

    const scree=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),stoneMaterial,2380);
    // Worn local cobbles with rounded edges and a flatter bedding plane.
    const cobbleSource=new THREE.IcosahedronGeometry(1,1);
    const cobble=mergeVertices(cobbleSource);
    cobbleSource.dispose();
    const cp=cobble.attributes.position;
    for(let i=0;i<cp.count;i++){
      const x=cp.getX(i),y=cp.getY(i),z=cp.getZ(i);
      const r=1+.095*Math.sin(5*x+2*z)*Math.cos(3*y-3*z)+.06*Math.cos(7*x-y);
      cp.setXYZ(i,x*r+.21*z,Math.max(-.55,y*r),z*r+.12*y);
    }
    cobble.computeVertexNormals();
    const cobbles=new THREE.InstancedMesh(cobble,stoneMaterial,scree.count);
    let worn=0;
    const gravel = seededRandom(31924);
    let pebbles = 0;
    for (let i=0;i<scree.count;i++) {
      const a = gravel() * Math.PI * 2;
      const r = waterlineRadius(a) + (gravel()-.22)*.092;
      const x = LAKE.x+LAKE.rx*r*Math.cos(a), z = LAKE.z+LAKE.rz*r*Math.sin(a);
      stone.position.set(x,terrainHeight(x,z)-.025,z);
      stone.rotation.set(gravel()*.6,gravel()*6.28,gravel()*.42);
      const size = .045 + gravel()**3 * (.28 + .29*Math.sin(12*a)**4);
      stone.scale.set(1.4,.61,1).multiplyScalar(size);
      stone.updateMatrix();
      color.setScalar(.42+gravel()*.86);
      if (landingClearance(x,z) <= 1.4*size) continue;
      if (z>-27 && Math.abs(x)<23) {
        cobbles.setMatrixAt(worn,stone.matrix);
        cobbles.setColorAt(worn++,color);
      } else {
        scree.setMatrixAt(pebbles,stone.matrix);
        scree.setColorAt(pebbles++,color);
      }
    }
    scree.count = pebbles;
    scree.receiveShadow = scree.castShadow = true;
    cobbles.count=worn;
    cobbles.receiveShadow=cobbles.castShadow=true;
    scene.add(scree,cobbles);

    addAlpineMassif(scene);

    const birch = surfaceMaterial(createSurface({
      size: 512, repeat:[2,3], normalStrength:3,
      height:(u,v)=> .68*fbm2D(u,v,9,94,302,3)+.32*fbm2D(u,v,54,12,303,3),
      color:(u,v,h)=>{
        const scar = THREE.MathUtils.smoothstep(h,.61,.76);
        const l=.55+.24*fbm2D(u,v,12,6,304,3)-.51*scar;
        return [l,l*.95,l*.84];
      },
    }), '#fffcf6', .87);
    const leafMaterial = foliageMaterial();
    for (const [x, z, height] of [[-2.9, 2.0, 8.9], [-3.9, -5, 6.6], [-5.8, -2, 5.2], [8.1, -5, 4.1]] as const) {
      const tree = makeBroadleafTree(height, Math.floor(rand() * 1e7), birch, leafMaterial);
      tree.position.set(x, terrainHeight(x, z), z);
      tree.rotation.y = rand() * 6.28;
      scene.add(tree);
    }
    addConifers(scene, terrainHeight);
    const pathCenter = (z: number) => 4.0 - 1.95 * Math.sin(z * 0.17);
    scene.add(meadow(terrainHeight, 492, [-8, 10, -7, 20], 28500,
      (x, z) => Math.abs(x - pathCenter(z)) - 0.575));
    // Meadow blades are batched; the central sightline to the water stays open.
    const grass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    for (let i = 0; i < 42; i++) {
      const x = (rand() - 0.5) * 28, z = 5 + rand() * 12;
      if (Math.abs(x-pathCenter(z))<.86) continue;
      const tuft = makeGrassTuft(new THREE.Vector3(x, terrainHeight(x, z), z), 14, 0.35 + rand() * 0.55, 0.5, i + 411, grass);
      if (tuft) scene.add(tuft);
    }
    // Patches of reeds follow the true waterline at different depths.
    const reed = new THREE.PlaneGeometry(1,1,1,3);
    const blades = reed.attributes.position;
    for (let i=0;i<blades.count;i++) {
      const t=blades.getY(i)+.5;
      blades.setXYZ(i,blades.getX(i)*(1-.98*t),t,.32*t*t);
    }
    reed.computeVertexNormals();
    const reeds = new THREE.InstancedMesh(reed,new THREE.MeshStandardMaterial({
      side:THREE.DoubleSide,roughness:.9,
    }),7200);
    const bank = seededRandom(1086), stalk = new THREE.Object3D();
    let rushes = 0;
    for(let patch=0;patch<90;patch++) {
      const a=bank()*Math.PI*2;
      const hue=.14+bank()*.09;
      const left = waterlineRadius(a-.045), right = waterlineRadius(a+.045);
      for(let j=0;j<80;j++) {
        const f = bank(), theta=a+(f-.5)*.09;
        const radius = THREE.MathUtils.lerp(left,right,f)-.006+bank()*.022;
        const x=3+34*radius*Math.cos(theta),z=-46+38*radius*Math.sin(theta);
        const h=.23+.54*bank();
        stalk.position.set(x,terrainHeight(x,z)-.07,z);
        stalk.rotation.set(0,bank()*Math.PI*2,(bank()-.5)*.68,'YXZ');
        stalk.scale.set(.018+bank()*.032,h,h);
        stalk.updateMatrix();
        color.setHSL(hue,.38,.12+.23*bank());
        if (landingClearance(x,z) <= .35) continue;
        reeds.setMatrixAt(rushes,stalk.matrix);
        reeds.setColorAt(rushes++,color);
      }
    }
    reeds.count = rushes;
    reeds.name = 'shore-reeds';
    reeds.receiveShadow = true;
    scene.add(reeds);
    const flowerMaterial = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, side: THREE.DoubleSide, roughness: 0.72, sheen: 0.4, sheenColor: new THREE.Color('#fff2e0') });
    const wildflowers = new THREE.InstancedMesh(blossomGeometry(5, true), flowerMaterial, 900);
    const transform = new THREE.Object3D();
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.002, 0.004, 1, 7, 1, true),
      new THREE.MeshStandardMaterial({ color: '#536339', roughness: 0.96 }), wildflowers.count);
    let planted = 0;
    for (let i = 0; i < wildflowers.count; i++) {
      const x = i ? -6 + rand() * 14 : fieldFlower.x, z = i ? -6 + rand() * 18 : fieldFlower.z;
      const track = pathCenter(z);
      if (Math.abs(x-track)<.65) continue;
      const height = i ? .115+rand()*.19 : fieldFlower.height;
      const base = terrainHeight(x, z);
      const tilt = i ? .38*Math.sin(z*2+x) + .23*(rand()-.5) : 0;
      transform.position.set(x-Math.sin(tilt)*height,base+Math.cos(tilt)*height,z);
      transform.rotation.set(-Math.PI / 2 + rand() * 0.7, rand() * 6.28, rand());
      transform.scale.setScalar(.012+rand()*.021);
      transform.updateMatrix();
      wildflowers.setMatrixAt(planted, transform.matrix);
      transform.position.set(x-Math.sin(tilt)*height/2,base+Math.cos(tilt)*height/2-.006,z);
      transform.rotation.set(0,0,tilt);
      transform.scale.set(1,height+.012,1);
      transform.updateMatrix();
      stems.setMatrixAt(planted, transform.matrix);
      const variant = Math.floor(fbm2D(x/15,z/16,5,5,137,2)*8)%4;
      if (variant === 0) color.set('#9b8ecb');
      else if (variant === 1) color.set('#ffca48');
      else if (variant === 2) color.set('#fffcf4');
      else color.set('#f8b6b8');
      wildflowers.setColorAt(planted++, color);
    }
    wildflowers.name = 'meadow-flowers';
    stems.name = 'meadow-stems';
    wildflowers.count = stems.count = planted;
    wildflowers.receiveShadow = true;
    scene.add(wildflowers, stems);

    // Narrow worn track follows the ground instead of floating above the hills.
    const path = new THREE.PlaneGeometry(1.15, 28, 10, 200).rotateX(-Math.PI / 2);
    const pp = path.attributes.position;
    const trailColors=new Float32Array(pp.count*3);
    const pathWidth=(z:number)=>.97+.126*Math.sin(z*1.7)+.049*Math.sin(6.43*z)+.024*Math.cos(11.3*z);
    for (let i = 0; i < pp.count; i++) {
      const z = pp.getZ(i) + 6;
      const across=pp.getX(i);
      const x = across * pathWidth(z) + pathCenter(z);
      const verge = THREE.MathUtils.smoothstep(Math.abs(across),.29,.575);
      const wear=fbm2D(x*.1,z*.1,25,31,120);
      path.attributes.uv.setXY(i,across*.49,z*.45);
      pp.setXYZ(i,x,terrainHeight(x,z)+.014+.009*wear-.032*verge,z);
      color.set('#ffe0b6').lerp(gravelTint,verge).multiplyScalar((.5+.91*wear)*(1-.42*verge)).toArray(trailColors,i*3);
    }
    path.setAttribute('color',new THREE.BufferAttribute(trailColors,3));
    path.computeVertexNormals();
    mesh(path, new THREE.MeshStandardMaterial({ ...rock, vertexColors:true, roughness: 1 }));
    // Gravel is pushed towards the two verges, leaving a worn centre.
    const grit=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),stoneMaterial,1200);
    let scattered=0;
    for(let i=0;i<grit.count;i++){
      const z=gravel()*25-7.5;
      const across=(gravel()<.5?-1:1)*(.62-.58*gravel()**2);
      const x=pathCenter(z)+across*pathWidth(z);
      if(landingClearance(x,z)<.12) continue;
      const size=.009+gravel()**3*(.008+.06*Math.abs(across));
      const verge=THREE.MathUtils.smoothstep(Math.abs(across),.29,.575);
      stone.position.set(x,terrainHeight(x,z)+.017*(1-verge)-.12*size,z);
      stone.scale.set(1.22,.45,.74).multiplyScalar(size);
      stone.rotation.set(.32*gravel(),6.28*gravel(),.34*gravel());
      stone.updateMatrix();
      grit.setMatrixAt(scattered,stone.matrix);
      grit.setColorAt(scattered++,color.setScalar(.57+gravel()*.86));
    }
    grit.count=scattered;
    grit.receiveShadow=grit.castShadow=true;
    scene.add(grit);
    // Small foreground stones soften transitions between meadow and trail.
    for (let i = 0; i < 16; i++) {
      const z = -5+rand()*14;
      const x = Math.min(-4+rand()*5.4,pathCenter(z)-1.3);
      stone.position.set(x, terrainHeight(x, z), z);
      stone.rotation.set(0, i * 2.4, 0);
      stone.scale.set(1.3, 0.65, 1).multiplyScalar(0.22 + rand() * 0.52);
      stone.updateMatrix();
      stones.setMatrixAt(boulders++,stone.matrix);
    }
    stones.count = boulders;
    scene.add(new THREE.HemisphereLight('#cee6ff', '#80764e', 0.7));
    const sun = new THREE.DirectionalLight('#fff0d2', 4.2);
    sun.name = 'alpine-sunlight';
    sun.position.set(-30, 36, 12);
    sun.target.position.set(0, 0, -12);
    positionAfternoonSun(sun, 80, sky.sunDirection);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 220 });
    sun.shadow.normalBias = 0.03;
    sun.shadow.bias = -0.0002;
    sun.shadow.radius = 1.2;
    scene.add(sun, sun.target);
    const reflection = createLake(terrainHeight, sun, rock.map, context?.print);
    scene.add(reflection.lake);
    const solarModel = addVisibleSun(scene, sun, 360);
    // Stand on the left verge of the existing lakeside track, aimed down over it.
    const beam = addStreetLamp(scene, [8.2, terrainHeight(8.2, 13.5), 13.5], 4.2, [-0.6, 0, 0.2],
      [6.4, terrainHeight(6.4, 10.6) + 0.04, 10.6], 165, 18);
    return { scene, sky, sunlight: { sun, model: solarModel, beam, density: 0.00145, distance: 100, groundHeight: 0, heightFalloff: 0.1 }, setQuality: reflection.setQuality, dispose() { disposeScene(scene); reflection.target.dispose(); sky.dispose(); } };
  },
};
