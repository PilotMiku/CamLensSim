import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createModeling } from './modeling';

export function addPanelling(scene: T.Scene) {
  const parts: T.BufferGeometry[] = [];
  const rail = (x: number,y: number,z: number,w: number,h: number,d: number) =>
    parts.push(new RoundedBoxGeometry(w,h,d,1,.003).translate(x,y,z));
  rail(0,.406,-2.585,8.92,.812,.034);
  for (let i=0;i<12;i++) {
    const x = (i-5.5)*.742;
    rail(x,.406,-2.562,.676,.62,.021);
    for (const s of [-1,1]) {
      rail(x+s*.32,.413,-2.547,.015,.571,.016);
      rail(x,.413+s*.281,-2.547,.654,.015,.016);
    }
  }
  rail(0,.054,-2.552,8.92,.108,.04);
  rail(0,.761,-2.553,8.92,.091,.034);
  rail(0,.816,-2.537,8.92,.028,.071);
  rail(0,.732,-2.534,8.92,.013,.024);
  const paint = new T.MeshStandardMaterial({color:'#828e81',roughness:.58});
  const wall = createModeling(scene).mesh(mergeGeometries(parts,false)!,paint);
  wall.name = 'atelier-panelling';
  parts.forEach(g=>g.dispose());
}

export function windowTrim(frame: T.Group, timber: T.Material, brass: T.Material) {
  const model = createModeling(frame);
  for (const sign of [-1,1]) {
    const x = sign*.566;
    model.box(timber,[x,0,-.082],[.036,1.71,.125],.002);
    model.box(timber,[x,0,.031],[.086,1.74,.038],.004);
    model.box(timber,[x+sign*.034,0,.052],[.012,1.74,.014],.004);
    model.box(timber,[0,sign*.833,-.08],[1.11,.051,.129],.003);
    for (const y of [-.54,.54]) {
      model.mesh(new T.CylinderGeometry(.007,.007,.071,12),brass,[sign*.504,y,.078]);
    }
  }
  model.box(brass,[0,-.089,.086],[.033,.077,.01],.004);
  model.tube(brass,[[0,-.088,.088],[0,-.088,.115],[.058,-.088,.12]],.007,12);
  for (const x of [-1.025,.68]) {
    model.tube(brass,[[x,.78,-.065],[x,.78,.16],[x,.82,.2]],.01,12);
    model.ellipsoid(brass,[x<0?-1.066:.73,.82,.2],[.03,.024,.024],18);
  }
  for (let i=0;i<10;i++) {
    const x = -.81+i*.047;
    model.mesh(new T.TorusGeometry(.031,.003,8,26).rotateY(Math.PI/2),brass,[x,.816,.2]);
    model.box(brass,[x,.78,.195],[.008,.021,.032],.002);
  }
}

/** Slatted park bench facing the path. The seat top is 45 cm above grade. */
export function addParkBench(scene: T.Scene, location: T.Vector3Tuple) {
  const bench = new T.Group();
  bench.name = 'park-bench';
  bench.position.set(...location);
  bench.rotation.y = -1.29;
  scene.add(bench);
  const { mesh, tube } = createModeling(bench);
  const iron = new T.MeshStandardMaterial({ color:'#2d3936', roughness:.54, metalness:.66 });
  const oak = new T.MeshStandardMaterial({ color:'#965b35', roughness:.78 });
  const slat = new RoundedBoxGeometry(1.72,.034,.084,1,.005);
  for (let i=0;i<5;i++) mesh(slat,oak,[0,.433,.19-.095*i]);
  const tilt = .20;
  for (let i=0;i<4;i++) {
    const y = .537+.095*i;
    mesh(slat,oak,[0,y,-.22-(y-.432)*Math.tan(tilt)]).rotation.x = Math.PI/2-tilt;
  }
  for (const x of [-.685,.685]) {
    tube(iron,[[x,.003,.201],[x,.338,.201],[x,.385,.19],[x,.393,.142],
      [x,.393,-.19],[x,.401,-.234],[x,.436,-.253],[x,.842,-.335]],.023,32);
    tube(iron,[[x,.003,-.22],[x,.21,-.15],[x,.39,-.14]],.023,12);
    tube(iron,[[x,.39,.145],[x,.63,.132],[x,.633,-.135],[x,.615,-.293]],.016,18);
    for (const z of [-.22,.201]) mesh(new T.CylinderGeometry(.035,.051,.022,16),iron,[x,.011,z]);
  }
}
