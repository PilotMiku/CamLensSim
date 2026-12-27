import { refineSurface } from './refineSurface';
import * as T from 'three';
import barbRelief from './assets/robin/feather-normal.png?url';
import normal from './assets/robin/normal.png?url';
import roughness from './assets/robin/rough.png?url';
import specular from './assets/robin/spec.png?url';
import { fitRobin } from './robinScale';
import { preparedMesh } from './preparedMesh';

// The asset is posed on flat ground. Bend the soles by arc length in the
// plane perpendicular to the perch, fading to the original pose at the tarsi.
function gripPerch(bird: T.Group, geometry: T.BufferGeometry, toes: Set<number>, radius: number) {
  bird.userData.perchRadius = radius;
  const pads = bird.userData.feet as T.Vector3[];
  const [left,right] = pads.map(pad => bird.worldToLocal(pad.clone()));
  const axis = right.clone().sub(left).normalize();
  const forward = axis.clone().cross(new T.Vector3(0,1,0)).normalize();
  const up = forward.clone().cross(axis).normalize();
  const r = radius/bird.scale.x;
  const { position, normal } = geometry.attributes;
  const p = new T.Vector3(), delta = new T.Vector3(), n = new T.Vector3();
  // The two feet have different toe spreads and pitches. Measure the lowest
  // point under the centre and each end before bending the sole.
  const contacts = [left,right].map(root => {
    let sole = Infinity;
    const ends = [{ height: Infinity, span: 0 },{ height: Infinity, span: 0 }];
    for (const i of toes) {
      p.fromBufferAttribute(position,i);
      if ((p.x>0) !== (root.x>0)) continue;
      delta.copy(p).sub(root);
      const height = delta.dot(up), reach = delta.dot(forward);
      const span = Math.abs(reach)*bird.scale.x;
      if (Math.hypot(reach,delta.dot(axis))*bird.scale.x<.0015) sole = Math.min(sole,height);
      const end = ends[Number(reach>0)];
      if (span>.0045 && height<end.height) {
        end.height = height;
        end.span = span;
      }
    }
    return { root,sole,ends };
  });
  if (contacts.some(c => !Number.isFinite(c.sole) || c.ends.some(e => !e.span))) return;
  const base = (contacts[0].sole+contacts[1].sole)/2;
  for (const pad of pads) pad.y += base*bird.scale.x;
  for (const i of toes) {
    p.fromBufferAttribute(position,i);
    const { root,sole,ends } = contacts[Number(p.x>0)];
    delta.copy(p).sub(root);
    const height = delta.dot(up)-base, reach = delta.dot(forward);
    const end = ends[Number(reach>0)];
    const span = Math.abs(reach)*bird.scale.x;
    const contact = T.MathUtils.lerp(sole,end.height,T.MathUtils.smoothstep(span,.002,end.span));
    const blend = 1 - T.MathUtils.smoothstep(height*bird.scale.x,.0025,.006);
    const angle = reach/r;
    const radial = r + height + base - contact;
    p.addScaledVector(forward, blend*(radial*Math.sin(angle)-reach))
      .addScaledVector(up, blend*(radial*Math.cos(angle)-r-height));
    position.setXYZ(i,p.x,p.y,p.z);
    n.fromBufferAttribute(normal,i).applyAxisAngle(axis,blend*angle);
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export async function perchedRobin(url: string, focus: T.Vector3Like) {
  const { geo, parts } = await preparedMesh('robin', url);
  const loader = new T.TextureLoader();
  const [normalMap,roughnessMap,specularColorMap,featherNormal] = await Promise.all(
    [normal,roughness,specular,barbRelief].map(url => loader.loadAsync(url)));
  for (const texture of [normalMap,roughnessMap,specularColorMap,featherNormal,...parts.map(part=>part.map)]) {
    texture.anisotropy = 8;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
  }
  // Three reads specular intensity from alpha, while the supplied atlas
  // stores it as grey RGB. Use that atlas for the RGB specular tint.
  specularColorMap.colorSpace = T.NoColorSpace;
  const materials = parts.map(({ kind, map, feathers }) => feathers ? new T.MeshPhysicalMaterial({
    map, side: T.DoubleSide, vertexColors: true, alphaTest: .36, alphaToCoverage: true,
    normalMap: featherNormal, normalScale: new T.Vector2(.35, .35),
    roughness: .84, sheen: .24, sheenColor: 0xddc9af, sheenRoughness: .74,
  }) : new T.MeshPhysicalMaterial({
    map, side: T.DoubleSide,
    normalMap:kind==='eye' ? null : normalMap,
    normalScale:new T.Vector2(.55,.55),
    roughnessMap, specularColorMap,
    roughness: kind === 'eye' ? 0.22 : 1,
    clearcoat: kind === 'eye' ? 0.8 : 0,
    clearcoatRoughness: .09,
    sheenRoughness: .68,
    sheen: kind === 'eye' ? 0 : 0.2, sheenColor: 0xddc9af,
  }));
  const mesh = new T.Mesh(geo, materials);
  mesh.name = 'eurasian-robin';
  mesh.castShadow = mesh.receiveShadow = true;
  const bird = new T.Group();
  bird.name = 'life-size-robin';
  bird.add(mesh);
  bird.rotation.y = 1.14;
  // Align the visible surface of the near eye with the scene's focus shortcut.
  const eye = new T.Box3(), p = new T.Vector3();
  for (const group of geo.groups) {
    if (parts[group.materialIndex!].kind !== 'eye') continue;
    for (let j = group.start; j < group.start + group.count; j++) {
      p.fromBufferAttribute(geo.attributes.position, geo.index!.getX(j));
      if (p.x < 0) eye.expandByPoint(p);
    }
  }
  // The posed feather cards intersect the eye spheres. Move only the
  // overlapping face vertices behind each corneal cap, in head coordinates.
  const position = geo.attributes.position;
  const nearEye = eye.getCenter(new T.Vector3());
  const radius = eye.getSize(new T.Vector3()).x*.5;
  const delta = new T.Vector3(), axis = new T.Vector3();
  const eyes = new Set<number>();
  for (const group of geo.groups) if (parts[group.materialIndex!].kind === 'eye') {
    for (let j=group.start;j<group.start+group.count;j++) eyes.add(geo.index!.getX(j));
  }
  for (let i=0;i<position.count;i++) {
    if (eyes.has(i)) continue;
    p.fromBufferAttribute(position,i);
    axis.copy(nearEye).multiplyScalar(p.x<0 ? 1 : -1);
    delta.copy(p).sub(axis);
    if (delta.lengthSq()>4*radius*radius) continue;
    axis.normalize();
    const depth = delta.dot(axis);
    if (depth<=0) continue;
    const radial = delta.addScaledVector(axis,-depth).length()/radius;
    const amount = 1-T.MathUtils.smoothstep(radial,.55,1.16);
    p.addScaledVector(axis,-amount*Math.max(0,depth-radius*.5));
    position.setXYZ(i,p.x,p.y,p.z);
  }
  // Keep the alpha-cut feather cards planar. Only round the solid anatomy.
  const cards = new Set(parts.flatMap((part,i) => part.feathers ? [i] : []));
  refineSurface(geo, 9000, .000009, cards);
  const bill = new T.Vector3(0,0,-Infinity), tail = new T.Vector3(0,0,Infinity);
  const feet = [new T.Box3(),new T.Box3()];
  const toes = new Set<number>();
  for (const group of geo.groups) {
    const feathers = cards.has(group.materialIndex!);
    for (let i=group.start;i<group.start+group.count;i++) {
      p.fromBufferAttribute(geo.attributes.position,geo.index!.getX(i));
      if (feathers) {
        if (p.z<tail.z) tail.copy(p);
      } else {
        if (p.z>bill.z) bill.copy(p);
        // Only the feet occupy the lowest 7 mm of the solid anatomy.
        if (p.y<-.123) feet[Number(p.x>0)].expandByPoint(p);
        if (p.y<-.115) toes.add(geo.index!.getX(i));
      }
    }
  }
  const pad = (box: T.Box3) => box.getCenter(new T.Vector3());
  const cornea = nearEye.clone().add(new T.Vector3(-radius,0,0));
  fitRobin(bird,focus,cornea,bill,tail,[pad(feet[0]),pad(feet[1])]);
  gripPerch(bird,geo,toes,.016);
  return bird;
}
