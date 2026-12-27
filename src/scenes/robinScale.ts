import * as T from 'three';

// The Wildlife Trusts gives a body length of 14 cm for Erithacus rubecula.
// Use the posed bill-to-tail chord as the scale reference for both meshes.
export const ROBIN_LENGTH = .14;
export const ROBIN_EYE = { x:.0262, y:2.1226, z:.0331 };

export function fitRobin(bird: T.Group, focus: T.Vector3Like, eye: T.Vector3,
  bill: T.Vector3, tail: T.Vector3, feet: [T.Vector3,T.Vector3]) {
  bird.scale.setScalar(ROBIN_LENGTH / bill.distanceTo(tail));
  bird.position.copy(focus).sub(eye.clone().multiplyScalar(bird.scale.x).applyQuaternion(bird.quaternion));
  bird.updateMatrixWorld(true);
  bird.userData.bill = bird.localToWorld(bill);
  bird.userData.tail = bird.localToWorld(tail);
  bird.userData.feet = feet.map(p=>bird.localToWorld(p));
  return bird;
}
