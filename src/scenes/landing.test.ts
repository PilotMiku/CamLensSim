import * as T from 'three';
import { afterAll, expect, it, vi } from 'vitest';
import { addLanding, landingClearance } from './landing';
import { LAKE } from './lake';
import { disposeScene } from './modeling';
import { terrainHeight } from './outdoor';
import { berth, displacedKg, draftForMass } from './rowboat';

vi.mock('./textures',()=>({createWoodSurface:()=>({})}));

const scene=new T.Scene();
addLanding(scene,terrainHeight);
scene.updateMatrixWorld(true);
afterAll(()=>disposeScene(scene));
const meshes=(name:string)=>scene.getObjectsByProperty('name',name) as T.Mesh[];

it('places the empty boat at its freshwater displacement with a dry sole and bed clearance',()=>{
  const draft=draftForMass(berth.massKg);
  expect(draft).toBeCloseTo(.1034,4);
  expect(displacedKg(draft)).toBeCloseTo(berth.massKg,2);
  expect(draftForMass(berth.massKg+20)).toBeGreaterThan(draft);
  expect(()=>draftForMass(500)).toThrow(RangeError);
  const hull=meshes('rowboat-planking')[0], floor=meshes('rowboat-sole')[0];
  const bounds=new T.Box3().setFromObject(hull,true);
  expect(LAKE.y-bounds.min.y).toBeCloseTo(draft,6);
  expect(new T.Box3().setFromObject(floor,true).min.y-LAKE.y).toBeGreaterThan(.03);
  const p=new T.Vector3(), pos=hull.geometry.attributes.position;
  let clearance=Infinity, margin=-Infinity;
  for(let i=0;i<pos.count;i++) {
    p.fromBufferAttribute(pos,i).applyMatrix4(hull.matrixWorld);
    clearance=Math.min(clearance,p.y-terrainHeight(p.x,p.z));
    margin=Math.max(margin,landingClearance(p.x,p.z));
  }
  expect(clearance).toBeGreaterThan(.09);
  expect(margin).toBeLessThan(0);
});

it('displaces the design mass to within 2% using the actual immersed triangles',()=>{
  // Independently integrate depth over each projected triangle. A triangle
  // straddling the surface has either one dry or one wet corner.
  const hull=meshes('rowboat-planking')[0], g=hull.geometry;
  const p=g.attributes.position, indices=g.index!;
  const tri=new T.Triangle(), cross=new T.Vector3();
  let volume=0;
  for(let i=0;i<indices.count;i+=3) {
    tri.setFromAttributeAndIndices(p,indices.getX(i),indices.getX(i+1),indices.getX(i+2));
    const [a,b,c]=[tri.a,tri.b,tri.c].map(v=>LAKE.y-v.applyMatrix4(hull.matrixWorld).y).sort((x,y)=>x-y);
    if(c<=0) continue;
    const area=-tri.getNormal(cross).y*tri.getArea();
    if(b<=0) volume+=area*c**3/((c-a)*(c-b)*3);
    else {
      volume+=area*(a+b+c)/3;
      if(a<0) volume-=area*a**3/((a-b)*(a-c)*3);
    }
  }
  expect(Math.abs(1000*volume-berth.massKg)).toBeLessThan(.02*berth.massKg);
});

it('supports both oars across the two rowing thwarts',()=>{
  const oars=meshes('rowboat-oar'), seats=meshes('rowboat-thwart');
  expect(oars).toHaveLength(2);
  expect(seats).toHaveLength(3);
  const up=new T.Vector3(0,1,0);
  for (const oar of oars) {
    for (const seat of seats.slice(0,2)) {
      const point=oar.parent!.localToWorld(new T.Vector3(oar.position.x,0,seat.position.z));
      const top=new T.Raycaster(point.clone().add(up),up.clone().negate()).intersectObject(seat)[0];
      const lower=new T.Raycaster(point,up).intersectObject(oar)[0];
      expect(lower.point.y).toBeCloseTo(top.point.y,5);
    }
  }
});

it('keeps the ladder legs straight through the submerged rungs and both lines clear of the gunwale',()=>{
  const rails=meshes('landing-ladder'), ropes=meshes('mooring-line');
  expect(rails).toHaveLength(2);
  expect(ropes).toHaveLength(2);
  for (const rail of rails) {
    const {position}=rail.geometry.attributes;
    let offset=0;
    for(let j=0;j<position.count;j++) {
      if(position.getY(j)<-.1) offset=Math.max(offset,Math.abs(position.getZ(j)+10.28));
    }
    expect(offset).toBeCloseTo(.022,5);
  }
  const rim=meshes('rowboat-gunwales')[0];
  for(const rope of ropes) {
    const path=(rope.geometry as T.TubeGeometry).parameters.path;
    const v=new T.Vector3(), down=new T.Vector3(0,-1,0);
    let gap=Infinity;
    for(let i=0;i<=100;i++) {
      path.getPointAt(i/100,v).applyMatrix4(rope.matrixWorld);
      const hit=new T.Raycaster(v.clone().sub(down),down).intersectObject(rim)[0];
      if (hit) gap=Math.min(gap,hit.distance-1);
    }
    expect(gap).toBeGreaterThan(.009);
  }
});
