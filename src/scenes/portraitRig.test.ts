import { existsSync, readFileSync } from 'node:fs';
import * as T from 'three';
import { expect, it, vi } from 'vitest';
import { stances } from './portraitOptions';
import { bindPortrait, poseRig } from './portraitRig';
import { preparedMesh } from './preparedMesh';

const subjects = ['aerith','aerith-sunny','tifa','cartethyia','phoebe','phrolova','elysia','maid','lynae','chisa','summer','denia','jahoda'];

for (const id of subjects) {
  const path = 'models/prepared/' + id + '/actor.bin';
  it.skipIf(!existsSync(path))(id + ' retains normalized weights, iris anchors and articulated arms', async () => {
    const download = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(new Uint8Array(readFileSync(path))));
    const textures = vi.spyOn(T.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new T.Texture());
    try {
      const { geo, parts, bones } = await preparedMesh(id, path);
      const mesh = new T.SkinnedMesh(geo);
      mesh.name = id;
      expect(bones?.length).toBe(id === 'tifa' ? 13 : id.startsWith('aerith') ? 49 : 19);
      bindPortrait(mesh, bones!);
      const { skinIndex, skinWeight, position } = geo.attributes;
      const p = new T.Vector3(), rest = new T.Vector3();
      const hands: number[][] = [[], []];
      let invalid = 0, drift = 0;
      for (let i = 0; i < position.count; i++) {
        let total = 0;
        for (let k = 0; k < 4; k++) {
          const w = skinWeight.getComponent(i, k);
          if (skinIndex.getComponent(i, k) >= bones!.length || w < 0) invalid++;
          total += w;
        }
        if (!(Math.abs(total - 1) < 1e-6)) invalid++;
        drift = Math.max(drift, mesh.getVertexPosition(i, p).distanceTo(rest.fromBufferAttribute(position, i)));
        const primary = bones![skinIndex.getX(i)].name;
        if (/^(Hand|Index|Middle|Ring|Pinky|Thumb)/.test(primary)) hands[primary.endsWith('L') ? 0 : 1].push(i);
      }
      expect(invalid).toBe(0);
      expect(drift).toBeLessThan(1e-6);
      let iris = 0;
      for (const group of geo.groups) {
        if (parts[group.materialIndex!].kind !== 'eye') continue;
        for (let k = group.start; k < group.start + group.count; k++) {
          const index = geo.index!.getX(k);
          if (bones![skinIndex.getX(index)].name !== 'Head' || skinWeight.getX(index) !== 1) invalid++;
          iris++;
        }
      }
      expect(iris).toBeGreaterThan(0);
      expect(invalid).toBe(0);
      const reach = (id: string) => {
        poseRig(mesh, stances.find(s => s.id === id)!, false);
        mesh.updateMatrixWorld(true);
        return hands.map(indices => indices.reduce((max, i) => Math.max(max, Math.abs(mesh.getVertexPosition(i, p).x)), 0));
      };
      const standing = reach('relaxed');
      expect(Math.max(...standing)).toBeLessThan(.35);
      expect(Math.min(...reach('open'))).toBeGreaterThan(.5);
      expect(reach('relaxed')).toEqual(standing);
      // Both feet stay level even at unequal stride lengths. The torso can
      // counter-rotate without skewing the iris line or the ground plane.
      const bone = (name: string) => mesh.skeleton.getBoneByName(name)!;
      const pos = (name: string) => bone(name).getWorldPosition(new T.Vector3());
      for (const stance of stances) {
        poseRig(mesh,stance,false);
        mesh.updateMatrixWorld(true);
        const left = pos('Hand_L'), right = pos('Hand_R');
        expect(Math.abs(left.y-right.y) + Math.abs(left.z-right.z)).toBeGreaterThan(.026);
        if (stance.id === 'tilt') expect(left.y).toBeGreaterThan(pos('LowerArm_L').y);
        if (id === 'tifa') {
          expect(bone('Hips').quaternion.w).toBe(1);
        } else {
          const a = pos('Foot_L'), b = pos('Foot_R');
          expect(Math.abs(a.y-b.y)).toBeLessThan(.001);
          if (id === 'elysia') {
            // The low costume panels used to determine the floor instead of the soles.
            const bottom = (part: 'hair' | 'cloth') => {
              let y = Infinity;
              for (const group of geo.groups) {
                if (parts[group.materialIndex!].kind !== part) continue;
                for (let i = group.start; i < group.start + group.count; ++i) {
                  y = Math.min(y, mesh.getVertexPosition(geo.index!.getX(i), p).y);
                }
              }
              return y;
            };
            const sole = bottom('cloth');
            expect(a.y - sole).toBeCloseTo(.096, 3);
            expect(bottom('hair')).toBeGreaterThan(sole);
          }
          expect(Math.abs(a.z-b.z)).toBeGreaterThan(.048);
          for (const side of ['L','R']) {
            const q = bone('Foot_'+side).getWorldQuaternion(new T.Quaternion());
            expect(new T.Vector3(0,1,0).applyQuaternion(q).y).toBeCloseTo(1,6);
          }
        }
      }
      if (id.startsWith('aerith')) {
        const curl = () => bone('Pinky2_L').quaternion.angleTo(new T.Quaternion());
        const opened = curl();
        poseRig(mesh, stances[0], false);
        expect(curl()).toBeGreaterThan(opened+.1);
        expect(curl()).toBeGreaterThan(bone('Index2_L').quaternion.angleTo(new T.Quaternion()));
      }
      geo.dispose();
      mesh.skeleton.dispose();
      for (const mat of [mesh.material].flat()) mat.dispose();
    } finally {
      download.mockRestore();
      textures.mockRestore();
    }
  });
}
