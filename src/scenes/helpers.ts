import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { leafGeometry } from './modeling';

/** Deterministic PRNG so every scene is reproducible. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Revolve a 2D (radius, height) profile around the Y axis. */
export function latheGeometry(profile: Array<[number, number]>, segments = 64): THREE.LatheGeometry {
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
}

/** Sweep a 2D (z, y) profile along the X axis into a seamless backdrop surface. */
export function sweepSurface(width: number, profile: Array<[number, number]>): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const half = width / 2;
  let distance = 0;
  const vValues: number[] = [0];
  for (let i = 1; i < profile.length; i++) {
    distance += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]);
    vValues.push(distance);
  }
  for (let i = 0; i < profile.length; i++) {
    const [z, y] = profile[i];
    positions.push(-half, y, z, half, y, z);
    uvs.push(0, vValues[i] / 2.2, width / 2.2, vValues[i] / 2.2);
    if (i < profile.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Soft radial contact shadow card. */
export function addContactShadow(
  parent: THREE.Object3D,
  texture: THREE.Texture,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  opacity: number,
): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    opacity,
    color: 0x16110c,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.renderOrder = 1;
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

/** Branching broadleaf canopy made of individual cupped, instanced leaves. */
export function makeBroadleafTree(
  height: number, seed: number, trunkMaterial: THREE.Material, leafMaterial: THREE.Material,
  distant = false,
): THREE.Group {
  const group = new THREE.Group();
  const rand = seededRandom(seed);
  const wood: THREE.BufferGeometry[] = [];
  const tapered = (curve: THREE.Curve<THREE.Vector3>, segments: number, radius: number, endRadius: number, sides: number) => {
    const geometry = new THREE.TubeGeometry(curve, segments, radius, sides);
    const p = geometry.attributes.position;
    const c = new THREE.Vector3();
    const repeats = Math.max(1,Math.round(curve.getLength()/(2*Math.PI*radius)));
    for (let i = 0; i < p.count; i++) {
      const t = geometry.attributes.uv.getX(i);
      if (i%(sides+1)===0) curve.getPointAt(t,c);
      geometry.attributes.uv.setXY(i,geometry.attributes.uv.getY(i),t*repeats*.65);
      const scale = THREE.MathUtils.lerp(1, endRadius / radius, t);
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * scale, c.y + (p.getY(i) - c.y) * scale, c.z + (p.getZ(i) - c.z) * scale);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  const trunk = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,-height*.025,0), new THREE.Vector3(height*.016,height*.27,0),
    new THREE.Vector3(-height*.012,height*.6,height*.024), new THREE.Vector3(0,height*.92,0),
  ]);
  const bole = tapered(trunk,distant ? 14 : 48,height*.019,height*.001,distant ? 8 : 18);
  const bp = bole.attributes.position;
  for (let i=0;i<bp.count;i++) {
    const flare = Math.exp(-Math.max(0,bp.getY(i))*23/height);
    const radius = 1 + flare*(.45+.16*Math.cos(10*Math.PI*bole.attributes.uv.getX(i)));
    bp.setXYZ(i,bp.getX(i)*radius,bp.getY(i),bp.getZ(i)*radius);
  }
  bole.computeVertexNormals();
  wood.push(bole);

  // Sub-pixel twigs can use fewer segments on the far side of the garden.
  const limbs = distant ? 12 : 18, forks = distant ? 4 : 5;
  const sprays = distant ? 5 : 8, perSpray = distant ? 6 : 9;
  const twigs = new THREE.InstancedMesh(new THREE.CylinderGeometry(.00065,.0031,1,4,1,true),
    trunkMaterial,limbs*forks*sprays);
  const leaves = new THREE.InstancedMesh(leafGeometry(distant ? 2 : 3),leafMaterial,twigs.count*perSpray);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  const up = new THREE.Vector3(0,1,0), axis = new THREE.Vector3(), start = new THREE.Vector3();
  let twig = 0, slot = 0;
  for (let i = 0; i < limbs; i++) {
    const t = i / limbs, angle = i * 2.39996 + rand() * .9;
    const reach = height * (.32 - t*t*.23) * (.72 + rand() * .38);
    const root = trunk.getPointAt(.28+t*.67);
    const end = root.clone().add(new THREE.Vector3(Math.cos(angle)*reach, height*(.09+.13*rand()),Math.sin(angle)*reach));
    const elbow = root.clone().lerp(end,.47);
    elbow.y += height*(rand()*.12-.018);
    elbow.x += height*(rand()-.5)*.067;
    const limb = new THREE.CatmullRomCurve3([root,elbow,end]);
    wood.push(tapered(limb,distant ? 5 : 12,height*(.0072-t*.005),.0035,distant ? 5 : 8));
    for (let j = 0; j < forks; j++) {
      const base = limb.getPointAt(.34+.64*j/(forks-1));
      const a = angle + (j%2 ? 1 : -1)*(.47+rand());
      const length = height*(.075+.065*rand());
      const tip = base.clone().add(new THREE.Vector3(Math.cos(a)*length,length*(.24+rand()),Math.sin(a)*length));
      const middle = base.clone().lerp(tip,.55);
      middle.y += .026*height;
      const shoot = new THREE.CatmullRomCurve3([base,middle,tip]);
      wood.push(tapered(shoot,distant ? 3 : 6,.008,.0018,distant ? 4 : 5));
      const hue = .197 + rand()*.073;
      for (let k=0;k<sprays;k++) {
        shoot.getPointAt(.18 + .82*k/(sprays-1),start);
        const azimuth = a + k*2.4 + rand()*.48;
        axis.set(Math.cos(azimuth),rand()*1.4-.52,Math.sin(azimuth)).setLength(.22+rand()*.18);
        transform.position.copy(start).addScaledVector(axis,.5);
        transform.scale.set(1,axis.length(),1);
        transform.quaternion.setFromUnitVectors(up,axis.clone().normalize());
        transform.updateMatrix();
        twigs.setMatrixAt(twig++,transform.matrix);
        for (let l=0;l<perSpray;l++) {
          const f = .14 + .86*l/(perSpray-1);
          transform.position.copy(start).addScaledVector(axis,f);
          transform.rotation.set(.13+rand()*.81,azimuth+.54*rand(),(l%2 ? -1 : 1)*(.85+rand()*1.2),'YXZ');
          const size = distant ? .097+rand()*.067 : .061+rand()*.061;
          transform.scale.set(1.22*size,size,size);
          transform.updateMatrix();
          leaves.setMatrixAt(slot,transform.matrix);
          leaves.setColorAt(slot++,color.setHSL(hue+rand()*.021,.26+.2*rand(),.22+.2*f+.17*rand()));
        }
      }
    }
  }
  const branches = mergeGeometries(wood,false)!;
  wood.forEach(geometry=>geometry.dispose());
  const mesh = new THREE.Mesh(branches,trunkMaterial);
  mesh.name = 'broadleaf-trunk';
  leaves.name = 'broadleaf-leaves';
  twigs.name = 'broadleaf-twigs';
  for (const part of [mesh,twigs,leaves]) {
    part.castShadow = part.receiveShadow = true;
    group.add(part);
  }
  return group;
}

/** An open woody shrub with actual leaf silhouettes. */
export function makeShrub(size: number, seed: number, leafMaterial: THREE.Material): THREE.Group {
  const tree = makeBroadleafTree(size, seed, leafMaterial, leafMaterial);
  tree.scale.set(1.3, 0.7, 1.3);
  return tree;
}

/** A merged tuft of tapered grass blades with per-blade vertex colours. */
export function makeGrassTuft(
  origin: THREE.Vector3,
  count: number,
  height: number,
  spread: number,
  seed: number,
  material: THREE.Material,
): THREE.Mesh | null {
  const rand = seededRandom(seed);
  const blade = new THREE.Shape();
  blade.moveTo(-0.012, 0);
  blade.quadraticCurveTo(0.016, 0.45, 0.004, 1);
  blade.quadraticCurveTo(-0.018, 0.45, -0.012, 0);
  const base = new THREE.ShapeGeometry(blade, 6);
  const geometries: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const geo = base.clone();
    const hue = 0.1 + rand() * 0.12;
    const color = new THREE.Color().setHSL(hue, 0.28, 0.2 + rand() * 0.16);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let v = 0; v < geo.attributes.position.count; v++) {
      colors[v * 3] = color.r;
      colors[v * 3 + 1] = color.g;
      colors[v * 3 + 2] = color.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const angle = rand() * Math.PI * 2;
    const lean = spread * (0.3 + rand() * 0.7);
    const matrix = new THREE.Matrix4();
    matrix.compose(
      origin.clone().add(new THREE.Vector3((rand() - 0.5) * 0.2, 0, (rand() - 0.5) * 0.2)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.cos(angle) * lean, rand() * Math.PI, Math.sin(angle) * lean)),
      new THREE.Vector3(0.7 + rand() * 0.4, height * (0.55 + rand() * 0.6), 1),
    );
    geo.applyMatrix4(matrix);
    geometries.push(geo);
  }
  const merged = mergeGeometries(geometries, false);
  geometries.forEach((item) => item.dispose());
  base.dispose();
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A puffy cumulus cloud made from overlapping spheres (merged). */
export function makeCloud(
  origin: THREE.Vector3,
  size: number,
  seed: number,
): THREE.Mesh {
  const rand = seededRandom(seed);
  const geometries: THREE.BufferGeometry[] = [];
  const blobs = 8;
  for (let i = 0; i < blobs; i++) {
    const sphere = new THREE.SphereGeometry(1, 12, 10);
    const matrix = new THREE.Matrix4();
    const radius = size * (0.2 + rand() * 0.22);
    matrix.compose(
      origin.clone().add(new THREE.Vector3((rand() - 0.5) * size, (rand() - 0.5) * size * 0.3, (rand() - 0.5) * size * 0.6)),
      new THREE.Quaternion(),
      new THREE.Vector3(radius, radius * 0.55, radius * 0.7),
    );
    sphere.applyMatrix4(matrix);
    geometries.push(sphere);
  }
  const merged = mergeGeometries(geometries, false);
  geometries.forEach((item) => item.dispose());
  return new THREE.Mesh(merged!);
}
