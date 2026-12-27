import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { describe, expect, it, vi } from 'vitest';
import { addFruitBowl, addTeaService } from './teaTable';

vi.mock('./textures',()=>({createSurface:()=>({})}));

function intersects(a: MeshBVH, b: MeshBVH, transform: T.Matrix4) {
  return a.bvhcast(b,transform,{intersectsTriangles:(p,q)=>p.intersectsTriangle(q)});
}

function teaSet() {
  const scene = new T.Scene();
  const material = new T.MeshStandardMaterial({side:T.DoubleSide});
  addTeaService(scene,.005,0,material,material,material);
  scene.updateMatrixWorld(true);
  return (name: string) => scene.getObjectByName(name) as T.Mesh;
}

describe('tea service',()=>{
  it('rests a single closed spoon on the scoop and heel with clearance at the neck',()=>{
    const spoon = teaSet()('tea-spoon');
    const bounds = new T.Box3().setFromObject(spoon,true);
    expect(bounds.min.y).toBeCloseTo(0,7);
    expect(bounds.min.x).toBeGreaterThan(.06); // Beyond the linen.
    const index = spoon.geometry.index!.array;
    const edges = new Map<string,number>();
    for (let i=0;i<index.length;i+=3) {
      for (let j=0;j<3;j++) {
        const a = index[i+j], b = index[i+(j+1)%3];
        const key = a<b ? a+'-'+b : b+'-'+a;
        edges.set(key,(edges.get(key) ?? 0)+1);
      }
    }
    expect([...edges.values()].every(count=>count===2)).toBe(true);
    for (const z of [0,-.04,-.124]) {
      const origin = spoon.localToWorld(new T.Vector3(0,.02,z));
      const ray = new T.Raycaster(origin,new T.Vector3(0,-1,0));
      const hits = ray.intersectObject(spoon);
      const bottom = hits.at(-1)!.point.y;
      if (z===-.04) expect(bottom).toBeGreaterThan(.005);
      else expect(bottom).toBeCloseTo(0,6);
      expect(hits[0].point.y-bottom).toBeGreaterThan(.0008);
      expect(hits[0].point.y-bottom).toBeLessThan(.0022);
    }
  });

  it('keeps both ends of the strap inside the cup wall and the tea clear of the clay',()=>{
    const get = teaSet(), cup = get('tea-cup'), tea = get('tea-infusion');
    const wall = new MeshBVH(cup.geometry,{indirect:true});
    const relative = cup.matrixWorld.clone().invert().multiply(tea.matrixWorld);
    expect(intersects(wall,new MeshBVH(tea.geometry),relative)).toBe(false);
    const center = cup.getWorldPosition(new T.Vector3());
    const handle = get('tea-handle');
    const {position,uv} = handle.geometry.attributes;
    for (let i=0;i<position.count;i++) {
      if (uv.getX(i)!==0 && uv.getX(i)!==1) continue;
      const point = handle.localToWorld(new T.Vector3().fromBufferAttribute(position,i));
      const ray = new T.Raycaster(new T.Vector3(center.x,point.y,point.z),new T.Vector3(1,0,0));
      const hits = ray.intersectObject(cup);
      expect(point.x).toBeGreaterThan(hits[0].point.x);
      expect(point.x).toBeLessThan(hits.at(-1)!.point.x);
    }
  });

  it('shades the footprints on the inside of the fruit bowl only',()=>{
    const scene = new T.Scene(), brass = new T.MeshPhysicalMaterial();
    addFruitBowl(scene,0,brass,brass,brass);
    scene.updateMatrixWorld(true);
    const dish = scene.getObjectByName('spun-brass-bowl') as T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;
    const map = dish.material.aoMap as T.DataTexture;
    expect(brass.aoMap).toBeNull();
    expect(map.channel).toBe(1);
    const {data,width,height} = map.image;
    function visibility(center: T.Vector3,side: number) {
      const origin = center.clone().add(new T.Vector3(0,side*.1,0));
      const ray = new T.Raycaster(origin,new T.Vector3(0,-side,0));
      const uv = ray.intersectObject(dish)[0].uv1!;
      return (data as Uint8Array)[Math.floor(uv.y*height)*width+Math.floor(uv.x*width)];
    }
    for (const apple of scene.getObjectsByProperty('name','orchard-apple')) {
      const center = apple.getWorldPosition(new T.Vector3());
      expect(visibility(center,1)).toBeLessThan(20);
      expect(visibility(center,-1)).toBe(255);
    }
  });

  it('supports the apples on the flat shelf, clear of the ribs and each other',()=>{
    const scene = new T.Scene(), material = new T.MeshStandardMaterial();
    const bowl = addFruitBowl(scene,0,material,material,material);
    scene.updateMatrixWorld(true);
    const apples = scene.getObjectsByProperty('name','orchard-apple') as T.Mesh[];
    expect(apples).toHaveLength(4);
    const support = new MeshBVH(bowl);
    const fruit = new MeshBVH(apples[0].geometry,{indirect:true});
    for (const [i,apple] of apples.entries()) {
      const bounds = new T.Box3().setFromObject(apple,true);
      expect(bounds.min.y).toBeCloseTo(.013,6);
      const stem = apple.getObjectByName('apple-stalk') as T.Mesh;
      const stalk = new MeshBVH(stem.geometry,{indirect:true});
      expect(intersects(fruit,stalk,stem.matrix)).toBe(true);
      const blade = apple.getObjectByName('apple-leaf') as T.Mesh | undefined;
      if (blade) {
        const relative = stem.matrix.clone().invert().multiply(blade.matrix);
        expect(intersects(stalk,new MeshBVH(blade.geometry),relative)).toBe(true);
      }
      const inverse = apple.matrix.clone().invert();
      // Bracket actual mesh contact to ten micrometres, avoiding equality at the floor.
      const shifted = apple.matrix.clone();
      shifted.elements[13] += .00001;
      expect(intersects(support,fruit,shifted)).toBe(false);
      shifted.elements[13] -= .00002;
      expect(intersects(support,fruit,shifted)).toBe(true);
      for (const other of apples.slice(i+1)) {
        expect(intersects(fruit,fruit,inverse.clone().multiply(other.matrix))).toBe(false);
      }
    }
  });
});
