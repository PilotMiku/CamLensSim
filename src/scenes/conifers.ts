import * as T from 'three';
import { seededRandom } from './helpers';
import { LAKE } from './lake';

// Swept side shoots taper towards the tip of a fir branch. The alpha
// cutout resolves needle clusters up close. Average coverage remains
// high enough for the distant forest to survive mip filtering.
function firSpray() {
  const n=256, data=new Uint8Array(n*n*4);
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const x=(i+.5)*2/n-1, v=(j+.5)/n;
    const side=Math.abs(x), u=side/Math.max(.01,2*Math.min(v,1-v));
    const twig=v-.18*side+.017*Math.sin(19*v+3*x)+.01*Math.cos(x*9);
    const needle=.5+.5*Math.sin(620*twig-22*side+Math.sin(110*x));
    const shoot=.5+.5*Math.cos(twig*124+Math.sin(twig*29));
    const edge=.44+.39*shoot+.19*needle+.11*Math.sin(47*twig+3*x);
    const light=Math.sqrt(Math.min(1,.48+.28*shoot+.18*needle+.16*side));
    const k=4*(j*n+i);
    data[k]=Math.round(247*light);
    data[k+1]=Math.min(255,Math.round(255*light));
    data[k+2]=Math.round(244*light);
    data[k+3]=u<edge ? 255 : 0;
  }
  const map=new T.DataTexture(data,n,n);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// One unit-height fir. Each downward sweeping frond starts on the trunk.
// Folded triangular sprays retain gaps between tiers even against the sky.
function firGeometry(tiers: number, seed: number) {
  const rand = seededRandom(seed);
  const positions: number[] = [], colors: number[] = [], faces: number[] = [], uv: number[] = [];
  function vertex(x: number, y: number, z: number, value: number) {
    positions.push(x, y, z);
    colors.push(value, value, value * .9);
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5;
    for (const h of [-.055, .998]) {
      const r = h < 0 ? .014 : .001;
      uv.push(.5,.5);
      vertex(r * Math.cos(a), h, r * Math.sin(a), .31);
      colors[colors.length - 2] *= .52;
      colors[colors.length - 1] *= .39;
    }
    const p = i * 2, q = (i + 1) % 5 * 2;
    faces.push(p,p+1,q,q,p+1,q+1);
  }
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers-1), h = .18 + t * .81;
    const count = tiers > 10 ? 11 : 8;
    const phase = rand() * 6.28;
    for (let j = 0; j < count; j++) {
      const index = positions.length / 3;
      const a = phase + (j + .4 * rand()) * 2 * Math.PI / count;
      const c = Math.cos(a), s = Math.sin(a);
      const reach = (.145 * (1 - t) ** .72 + .014) * (.48 + .82 * rand());
      const droop = reach * (.12 + .51 * rand());
      const shade = (.72 + .36 * rand()) * (.52 + .48 * t);
      uv.push(.5,0, 0,.5, 1,.5, .5,1);
      vertex(0, Math.min(1, h + .044), 0, .42 * shade);
      for (const side of [-1,1]) {
        const w = reach * side * (.19 + .19 * rand());
        vertex(.64 * reach * c - s * w, h - droop, .64 * reach * s + c * w, .77 * shade);
      }
      vertex(c * reach, h - .87 * droop, s * reach, shade * 1.18);
      if (tiers > 10) {
        uv.push(.5,.5);
        vertex(c * reach * .62, h - .45 * droop, s * reach * .62, shade);
        for (const k of [0,1,4,0,4,2,1,3,4,2,4,3]) faces.push(index + k);
      } else {
        for (const k of [0,1,3,0,3,2]) faces.push(index + k);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

export function addConifers(scene: T.Scene, heightAt: (x: number, z: number) => number) {
  const rand = seededRandom(1041), transform = new T.Object3D();
  const green = new T.Color('#325748'), sunlit = new T.Color('#697845'), color = new T.Color();
  const material = new T.MeshStandardMaterial({ map: firSpray(), alphaTest: .29, side: T.DoubleSide, roughness: .94, vertexColors: true });
  // Share a spatial grid across the two levels of detail. Only trees
  // in adjacent cells can overlap the 1.2 m exclusion circle.
  const cells = new Map<number, T.Vector2[]>();
  const spacing = 1.2;
  const key = (i: number, j: number) => i + j*512;
  function plant(x: number, z: number) {
    const cx = Math.floor(x/spacing), cz = Math.floor(z/spacing);
    for (let i=cx-1;i<=cx+1;i++) for (let j=cz-1;j<=cz+1;j++) {
      const bucket = cells.get(key(i,j));
      if (bucket?.some(p => (p.x-x)**2 + (p.y-z)**2 < spacing**2)) return false;
    }
    const id = key(cx,cz), bucket = cells.get(id) ?? [];
    bucket.push(new T.Vector2(x,z));
    cells.set(id,bucket);
    return true;
  }
  for (const near of [true,false]) {
    const firs = new T.InstancedMesh(firGeometry(near ? 14 : 8,near ? 149 : 522),material,near ? 172 : 1790);
    firs.name = near ? 'shore-firs' : 'distant-firs';
    let planted = 0;
    for (let i = 0; i < firs.count; i++) {
      const grove = Math.floor(i / (near ? 10 : 24));
      // Reserve the last clusters for reverse angles from the water.
      // Keep the original sightline from the meadow open.
      const flank = !near && i>=1510;
      const angle = .21 + (grove * 1.72) % 2.74 + (rand()-.5)*.4;
      const setback = 1.02 + .34 * rand();
      const x = flank ? (grove%2===0?1:-1)*(22+rand()*29)
        : near ? LAKE.x + Math.cos(angle) * LAKE.rx * setback
        : 61 * Math.sin(grove * 2.4) + (rand() - .5) * 26;
      const z = flank ? 6+31*Math.sin(2.83*grove)+rand()*15
        : near ? LAKE.z - Math.sin(angle) * LAKE.rz * setback
        : -99 - 40 * Math.sin(grove * 1.4) ** 2 + (rand() - .5) * 22
          + T.MathUtils.smoothstep(Math.abs(x),34,67) * 53;
      const y = heightAt(x,z);
      if (y < LAKE.y + .45 || !plant(x,z)) continue;
      const slot = planted++;
      const height = (near ? 2.15 + 4.8 * rand() : 3.2 + 7.1 * rand()) * (.9 + .21*Math.sin(grove));
      const breadth = height * (.74 + .53*rand());
      transform.position.set(x,y,z);
      transform.rotation.set(.07*rand()-.035,6.28*rand(),.09*rand()-.045);
      transform.scale.set(breadth,height,breadth);
      transform.updateMatrix();
      firs.setMatrixAt(slot,transform.matrix);
      firs.setColorAt(slot,color.copy(green).lerp(sunlit,rand()**2));
    }
    firs.count = planted;
    firs.receiveShadow = true;
    scene.add(firs);
  }
}
