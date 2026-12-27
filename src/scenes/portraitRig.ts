import * as T from 'three';
import type { Stance } from './portraitOptions';

export interface Joint { name: string; parent: number; position: [number, number, number] }

export function bindDress(mesh: T.SkinnedMesh, joints: Joint[]) {
  const positions = joints.map(({ position: [x,y,z] }) => new T.Vector3(x, y, -z));
  const bones = joints.map(({ name }) => Object.assign(new T.Bone(), { name }));
  joints.forEach(({ parent }, i) => {
    const bone = bones[i];
    bone.position.copy(positions[i]);
    if (parent >= 0) bone.position.sub(positions[parent]);
    (bones[parent] ?? mesh).add(bone);
  });
  mesh.normalizeSkinWeights();
  mesh.bind(new T.Skeleton(bones));
}

export function bindPortrait(mesh: T.SkinnedMesh, joints: Joint[]) {
  const bones = joints.map(({ name }) => Object.assign(new T.Bone(), { name }));
  joints.forEach(({ position, parent }, i) => {
    const bone = bones[i];
    bone.position.fromArray(position);
    if (parent >= 0) bone.position.sub(new T.Vector3().fromArray(joints[parent].position));
    (bones[parent] ?? mesh).add(bone);
  });
  mesh.bind(new T.Skeleton(bones));
}

// Pose in actor space before the final eye alignment. Store bind rotations
// once, including the non-identity GLTF axes and the auxiliary PMX chains.
const rest = new WeakMap<T.Object3D,T.Quaternion>();
const point = (bone: T.Object3D) => bone.getWorldPosition(new T.Vector3());
const orientation = (bone: T.Object3D) => bone.getWorldQuaternion(new T.Quaternion());
const angles = (pitch: number, yaw: number, roll: number) =>
  new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll,'YXZ'));

function rotate(bone: T.Object3D, rotation: T.Quaternion) {
  const parent = orientation(bone.parent!);
  bone.quaternion.premultiply(parent.clone().invert().multiply(rotation).multiply(parent));
}

function aim(bone: T.Object3D, end: T.Object3D, direction: T.Vector3) {
  const from = point(end).sub(point(bone)).normalize();
  rotate(bone, new T.Quaternion().setFromUnitVectors(from, direction.clone().normalize()));
}

interface Leg {
  side: number;
  hip: T.Object3D;
  knee: T.Object3D;
  ankle: T.Object3D;
  target: T.Vector3;
  sole: T.Quaternion;
}

// An analytic two-link solve keeps each shoe level. Both target heights
// receive the same offset, chosen by the leg closest to full extension.
// The free knee can then bend without either heel lifting off the path.
function plantFeet(legs: Leg[], stance: Stance, unit: number) {
  if (!legs.length) return;
  const { id, support, step } = stance;
  const span = Math.abs(legs[0].target.x-legs[1].target.x)/unit;
  const width = Math.max(.125, Math.min(.19, span)) + (id === 'open' ? .072 : id === 'tilt' ? -.018 : 0);
  const shift = support * (id === 'open' ? .022 : .036);
  let rise = -Infinity;
  const chains = legs.map(({side,hip,knee,ankle,target}) => {
    const origin = point(hip);
    const a = origin.distanceTo(point(knee)), b = point(knee).distanceTo(point(ankle));
    target.x += unit * (.5*side*(width-span)-shift);
    target.z += unit * step * (side === support ? -.38 : .62);
    const reach2 = a*a+b*b+2*a*b*Math.cos(.094);
    const horizontal2 = (target.x-origin.x)**2 + (target.z-origin.z)**2;
    rise = Math.max(rise,origin.y - Math.sqrt(Math.max(0,reach2-horizontal2)) - target.y);
    return {origin,a,b};
  });
  legs.forEach(({side,hip,knee,ankle,target,sole},i) => {
    const {origin,a,b} = chains[i];
    target.y += rise;
    const axis = target.clone().sub(origin);
    const d = axis.length();
    axis.normalize();
    const along = (a*a-b*b+d*d)/(2*d);
    const pole = new T.Vector3(side*(side === support ? .09 : -.08),0,1);
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const offset = axis.multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    aim(hip,knee,offset);
    aim(knee,ankle,target.clone().sub(point(knee)));
    const turnout = side*(side === support ? .075 : .15);
    rotate(ankle,angles(0,turnout,0).multiply(sole).multiply(orientation(ankle).invert()));
  });
}

// Outward and forward angles of the upper arm and forearm, followed by
// wrist pitch and roll. The free hand leads the gesture. Avoid a mirrored
// T pose even with both arms extended.
const gestures = {
  relaxed: [[.223, -.045, .076, .405, .16, -.04], [.25, -.123, .157, .225, .08, -.036]],
  tilt: [[.26, .135, -.41, 2.18, -.112, .12], [.258, -.205, .16, .15, .09, -.06]],
  lookBack: [[.18, -.23, .12, .05, .075, -.07], [.208, .012, -.24, .92, .12, -.13]],
  open: [[1.26, -.04, 1.41, .43, .089, -.125], [.89, -.046, 1.06, .345, .19, -.22]],
};

export function poseRig(root: T.Object3D, stance: Stance, pmx: boolean) {
  const gltf = !pmx && !(root instanceof T.SkinnedMesh);
  const bones = new Map<string,T.Bone>();
  root.traverse(o => {
    if (!(o instanceof T.Bone)) return;
    bones.set(o.name, o);
    const q = rest.get(o);
    if (q) o.quaternion.copy(q);
    else rest.set(o,o.quaternion.clone());
  });
  const joint = (name: string, jp: string, native: string) => bones.get(pmx ? jp : gltf ? native : name)!;
  const hips = joint('Hips','腰','Hips_02');
  const spine = joint('Spine','上半身','Spine_03');
  const chest = joint('Chest','上半身2','Chest_04');
  const neck = joint('Neck','首','Neck_05');
  const head = joint('Head','頭','Head_06');
  const headRest = orientation(head), chestRest = orientation(chest);
  const {id, support} = stance;
  const open = id === 'open', gown = !pmx && !gltf && !bones.has('UpperLeg_L');
  const sides = [1,-1].map(side => {
    const prefix = side > 0 ? '左' : '右';
    const limb = (name: string,jp: string,left: string,right: string) =>
      joint(name+(side>0?'_L':'_R'),prefix+jp,side>0?'Left_'+left:'Right_'+right);
    return {side, prefix, limb};
  });
  const legs: Leg[] = [];
  if (!gown) for (const {side,limb} of sides) {
    // PMX uses both the primary and the deform chain for the same leg.
    for (const suffix of pmx ? ['', 'D'] : ['']) {
      const hip = limb('UpperLeg','足'+suffix,'leg_0120','leg_0124');
      const knee = limb('LowerLeg','ひざ'+suffix,'knee_0121','knee_0125');
      const ankle = limb('Foot','足首'+suffix,'ankle_0122','ankle_0126');
      legs.push({side,hip,knee,ankle,target:point(ankle),sole:orientation(ankle)});
    }
  }
  const pelvis = gown ? new T.Quaternion() : angles(0,stance.hip,support*(open ? .018 : .034));
  rotate(hips,pelvis);
  if (legs.length) {
    // Scale by leg length, including PMX models authored in decimetres.
    const unit = point(legs[0].hip).distanceTo(point(legs[0].ankle))/.84;
    const primary = legs.filter((_,i)=>!pmx || i%2===0);
    plantFeet(primary,stance,unit);
    if (pmx) plantFeet([legs[1],legs[3]],stance,unit);
  }
  const lean = id === 'tilt' ? .102 : open ? -.043 : id === 'lookBack' ? .044 : .022;
  const roll = -support * (id === 'tilt' ? .076 : .045);
  const torso = angles(lean, stance.spine + (gown ? 0 : stance.hip), roll);
  const twist = torso.clone().multiply(pelvis.invert());
  const lower = new T.Quaternion().slerp(twist,.48);
  rotate(spine,lower);
  rotate(chest,twist.multiply(lower.invert()));
  const face = angles(stance.pitch,stance.turn,stance.tilt);
  const nod = face.clone().multiply(headRest).multiply(orientation(head).invert());
  const neckTurn = new T.Quaternion().slerp(nod,.39);
  rotate(neck,neckTurn);
  rotate(head,nod.multiply(neckTurn.invert()));

  const frame = orientation(chest).multiply(chestRest.invert());
  for (const {side,prefix,limb} of sides) {
    const collar = limb('Shoulder','肩','shoulder_058','shoulder_084');
    const upper = limb('UpperArm','腕','arm_059','arm_085');
    const elbow = limb('LowerArm','ひじ','elbow_061','elbow_087');
    const wrist = limb('Hand','手首','wrist_063','wrist_089');
    const [out,forward,reach,bend,drop,roll] = gestures[id][side>0?0:1];
    // Allow room for wide cuffs and stiff skirts. Keep the same joint
    // directions on T-, A- and already bent bind poses.
    const wide = pmx || gltf || ['denia','phoebe','chisa','lynae','jahoda'].includes(root.name);
    const space = open ? 0 : gown ? .10 : wide ? .077 : .025;
    const direction = (lateral: number, pitch: number) =>
      new T.Vector3(Math.sin(lateral)*side,-Math.cos(lateral)*Math.cos(pitch),Math.cos(lateral)*Math.sin(pitch))
        .applyQuaternion(frame);
    rotate(collar,angles(0, -side*.042, side*(open ? .126 : side===support ? -.04 : .025)));
    aim(upper,elbow,direction(out+space,forward));
    aim(elbow,wrist,direction(reach+space,bend));
    rotate(wrist,angles(drop,side*(open ? -.18 : .10),side*(roll-(gown ? .32 : 0))));
    // FBX fingers have the same actor-space bind axes even though the two
    // archives use different names. Curl about each posed palm's width axis.
    if (bones.has('Middle1_L')) {
      const suffix = side > 0 ? '_L' : '_R';
      const across = point(bones.get('Index1'+suffix)!).sub(point(bones.get('Pinky1'+suffix)!)).normalize();
      const ease = open ? .42 : id === 'tilt' && side > 0 ? .68 : 1;
      for (const [i,name] of ['Index','Middle','Ring','Pinky'].entries()) {
        const curl = -side * ease * (.34+.088*i);
        for (const [link,fraction] of [.31,.46,.23].entries()) {
          rotate(bones.get(name+(link+1)+suffix)!,new T.Quaternion().setFromAxisAngle(across,fraction*curl));
        }
      }
      rotate(bones.get('Thumb1'+suffix)!,angles(.081*ease,0,-side*.082));
    }
    if (pmx) {
      const tail = bones.get(prefix+'髪３')!;
      rotate(tail,new T.Quaternion().slerp(face.clone().invert(),.48));
      for (const [i,name] of ['人指','中指','薬指','小指'].entries()) {
        const finger = bones.get(prefix+name+'２');
        if (finger) rotate(finger,angles(0,0,-side*(open ? .058 : .14+.044*i)));
      }
    }
  }
  if (pmx) {
    for (let i=0;i<16;i++) {
      const ribbon = bones.get('S_1_'+i);
      if (ribbon) rotate(ribbon,angles(0,0,.07*stance.turn-.12*stance.tilt));
    }
  } else if (gltf) for (const [name,bone] of bones) {
    if (/Finger2_[LR]_/.test(name)) rotate(bone,angles(0,0,(name.includes('_L_')?-1:1)*(open ? .064 : .21)));
  }
}
