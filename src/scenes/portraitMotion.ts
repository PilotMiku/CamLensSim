import * as T from 'three';

function snapshot(actor: T.Group) {
  const joints = new Map<T.Bone, T.Quaternion>();
  actor.traverse(o => {
    if (o instanceof T.Bone) joints.set(o, o.quaternion.clone());
  });
  return {
    position: actor.position.clone(), rotation: actor.quaternion.clone(),
    scale: actor.scale.x, joints,
  };
}

/**
 * The scene owns the settled pose at all times except during a preview
 * draw. Picking, shadows for the final exposure, and the trace BVH must
 * never accidentally freeze a partially turned head.
 */
export class PortraitMotion {
  private readonly start: number;
  private readonly duration: number;
  private readonly from: ReturnType<typeof snapshot>;
  private readonly to: ReturnType<typeof snapshot>;

  constructor(private readonly actor: T.Group, apply: () => void, previous?: PortraitMotion) {
    // A second selection can interrupt the first one midway through a turn.
    let current: ReturnType<typeof snapshot> | undefined;
    if (previous?.actor === actor) previous.preview(performance.now(), () => { current = snapshot(actor); });
    this.from = current ?? snapshot(actor);
    apply();
    this.to = snapshot(actor);
    this.duration = 310 + Math.min(190, this.from.rotation.angleTo(this.to.rotation)*145);
    this.start = performance.now();
  }

  preview(now: number, draw: () => void) {
    const t = (now-this.start)/this.duration;
    if (t >= 1) return false;
    const { actor, from, to } = this;
    const body = T.MathUtils.smoothstep(t, 0, 1);
    const follow = T.MathUtils.smoothstep(t, .09, 1);
    const lead = T.MathUtils.smoothstep(t, 0, .91);
    try {
      actor.position.lerpVectors(from.position, to.position, body);
      actor.scale.setScalar(T.MathUtils.lerp(from.scale, to.scale, body));
      actor.quaternion.slerpQuaternions(from.rotation, to.rotation, body);
      for (const [bone, q] of from.joints) {
        const weight = /Hand|wrist|手首|髪|Finger/.test(bone.name) ? follow
          : /Head|Neck|頭|首/.test(bone.name) ? lead : body;
        bone.quaternion.slerpQuaternions(q,to.joints.get(bone)!,weight);
      }
      actor.updateMatrixWorld(true);
      draw();
      return true;
    } finally {
      actor.position.copy(to.position);
      actor.scale.setScalar(to.scale);
      actor.quaternion.copy(to.rotation);
      for (const [bone, q] of to.joints) bone.quaternion.copy(q);
      actor.updateMatrixWorld(true);
    }
  }
}
