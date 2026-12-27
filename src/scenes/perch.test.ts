import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { expect, it, vi } from 'vitest';
import { seededRandom } from './helpers';
import { disposeScene } from './modeling';
import { perchedRobin } from './perchedRobin';
import { robinPerch } from './robinPerch';
import { ROBIN_EYE } from './robinScale';

const path = 'models/prepared/robin/actor.bin';
it.skipIf(!existsSync(path))('supports the front and rear digits of both feet and seats lichen on the displaced bark', async () => {
  const download = vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(new Uint8Array(readFileSync(path))));
  const textures = vi.spyOn(THREE.TextureLoader.prototype,'loadAsync').mockResolvedValue(new THREE.Texture());
  const scene = new THREE.Scene(), material = new THREE.MeshStandardMaterial();
  try {
    const bird = await perchedRobin(path,ROBIN_EYE);
    scene.add(bird);
    robinPerch(scene,bird,material,seededRandom(991827));
    scene.updateMatrixWorld(true);
    const perch = scene.getObjectByName('robin-perch') as THREE.Mesh;
    const tree = new MeshBVH(perch.geometry);
    const feet = bird.userData.feet as THREE.Vector3[];
    const across = feet[1].clone().sub(feet[0]).normalize();
    const forward = across.clone().cross(new THREE.Vector3(0,1,0)).normalize();
    const body = bird.getObjectByName('eurasian-robin') as THREE.Mesh;
    const vertices = body.geometry.attributes.position;
    const p = new THREE.Vector3(), delta = new THREE.Vector3();
    for (const foot of feet) {
      const gap = [Infinity, Infinity];
      for (let i=0;i<vertices.count;i++) {
        p.fromBufferAttribute(vertices,i).applyMatrix4(body.matrixWorld);
        delta.copy(p).sub(foot);
        const reach = delta.dot(forward);
        if (Math.abs(reach)<.005 || delta.lengthSq()>.015**2 || p.y>foot.y) continue;
        const side = Number(reach>0);
        gap[side] = Math.min(gap[side],tree.closestPointToPoint(p)!.distance);
      }
      expect(Math.max(...gap)).toBeLessThan(.0002);
    }
    const lichen = scene.getObjectByName('foliose-lichen') as THREE.Mesh;
    const lobes = lichen.geometry.attributes.position;
    let clearance = Infinity, lift = 0;
    for (let i=0;i<lobes.count;i+=7) {
      p.fromBufferAttribute(lobes,i).applyMatrix4(lichen.matrixWorld);
      clearance = Math.min(clearance,p.distanceTo(feet[0]),p.distanceTo(feet[1]));
      lift = Math.max(lift,tree.closestPointToPoint(p)!.distance);
    }
    expect(clearance).toBeGreaterThan(.012);
    expect(lift).toBeLessThan(.0007);
  } finally {
    disposeScene(scene);
    material.dispose();
    download.mockRestore();
    textures.mockRestore();
  }
});
