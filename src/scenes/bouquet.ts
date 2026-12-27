import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blossomGeometry } from './botanical';
import { seededRandom } from './helpers';
import { leafGeometry } from './modeling';

/** Cut flowering shoots, with each pedicel connecting a node to a receptacle. */
export function addBouquet(scene: T.Scene, mouth: T.Vector3, stem: T.Material, green: T.Material) {
  const rand = seededRandom(9127);
  const stems: T.BufferGeometry[] = [];
  const count = 11, nodes = 14, blooms = 4;
  const leaves = new T.InstancedMesh(leafGeometry(15),green,count*nodes);
  const petals = new T.MeshPhysicalMaterial({
    color:'#fffaf0',roughness:.76,vertexColors:true,side:T.DoubleSide,
    sheen:.21,sheenColor:new T.Color('#e6dad2'),
  });
  const flowers = new T.InstancedMesh(blossomGeometry(5,true),petals,count*nodes*blooms);
  const stalks = new T.InstancedMesh(new T.CylinderGeometry(.00055,.0008,1,5,1,true),stem,flowers.count);
  const pose = new T.Object3D(), tint = new T.Color();
  const up = new T.Vector3(0,1,0), front = new T.Vector3(0,0,1);
  const origin = new T.Vector3(), axis = new T.Vector3();
  let slot = 0;
  for (let i=0;i<count;i++) {
    const a = i*2.39996 + rand()*.3;
    const outward = new T.Vector3(Math.cos(a),0,Math.sin(a));
    const reach = .11 + .46 * Math.sqrt(i/count);
    const height = .37 + .28*(1-i/count) + (rand()-.5)*.18;
    const root = mouth.clone().addScaledVector(outward,.012 + .022*i/count);
    const tip = root.clone().addScaledVector(outward,reach).addScaledVector(up,height);
    const stemCurve = new T.CatmullRomCurve3([
      root.clone().addScaledVector(up,-.39).addScaledVector(outward,-.026),
      root.clone().addScaledVector(up,-.066).addScaledVector(outward,-.009),
      root, root.clone().addScaledVector(outward,reach*.31).addScaledVector(up,height*.68),
      tip,
    ]);
    stems.push(new T.TubeGeometry(stemCurve,48,.00245,8));
    for (let j=0;j<nodes;j++) {
      const t = j/(nodes-1);
      stemCurve.getPoint(.54+.46*t,origin);
      const azimuth = a+j*2.4+rand()*.32;
      const size = (.055+.041*rand())*(1-.49*t);
      pose.position.copy(origin);
      pose.rotation.set(.43+rand()*.67,azimuth,.5+rand()*1.19,'YXZ');
      pose.scale.set(size*.79,size,size);
      pose.updateMatrix();
      const leaf = i*nodes+j;
      leaves.setMatrixAt(leaf,pose.matrix);
      leaves.setColorAt(leaf,tint.setHSL(.19+rand()*.08,.32,.41+rand()*.3));
      if (j<4 || (rand()<.41 && j!==nodes-1)) continue;
      for (let k=0;k<blooms;k++) {
        const phi = azimuth + k*2.4;
        const length = .022 + rand()*.034;
        axis.set(Math.cos(phi),rand()*1.7-.34,Math.sin(phi)).normalize();
        pose.position.copy(origin).addScaledVector(axis,.5*length);
        pose.quaternion.setFromUnitVectors(up,axis);
        pose.scale.set(1,length,1);
        pose.updateMatrix();
        stalks.setMatrixAt(slot,pose.matrix);
        pose.position.copy(origin).addScaledVector(axis,length);
        pose.quaternion.setFromUnitVectors(front,axis);
        pose.rotateZ(phi);
        pose.scale.setScalar(.010 + rand()*.009);
        pose.updateMatrix();
        flowers.setMatrixAt(slot++,pose.matrix);
      }
    }
  }
  flowers.count = stalks.count = slot;
  flowers.name = 'white-flowering-branches';
  stalks.name = 'bouquet-pedicels';
  const branches = new T.Mesh(mergeGeometries(stems,false)!,stem);
  stems.forEach(g=>g.dispose());
  for (const part of [leaves,flowers,stalks,branches]) {
    part.castShadow = part.receiveShadow = true;
    scene.add(part);
  }
}
