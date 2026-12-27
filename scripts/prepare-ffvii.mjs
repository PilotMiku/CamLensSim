// Convert the three supplied exports once, keeping the archives out of the client.
// The packed attributes and groups use the same layout as prepare-fbx.mjs.
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import * as T from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const subjects = [
  ['aerith', 'aerith-default', 'AerithDefault.fbx'],
  ['aerith-sunny', 'ffvii-ever-crisis-aerith-sunny-robe', 'original_mesh/skin_ch004_004.fbx'],
  ['tifa', 'tifa-remake-longdress-outfit', 'model/model.dae'],
];

// Surface, colour atlas, optional tangent-space normal atlas and coverage.
// The two FBXs use unrelated material names even where they share anatomy.
const defaultParts = {
  '0000': ['skin', 'Head'], '0001': ['cloth', 'BodyA', 'BodyA'],
  '0002': ['hair', 'Head', null, 'lashes'], '0003': ['skin', 'BodyB', 'BodyB'],
  '0004': ['cloth', 'BodyA', 'BodyA'], '0005': ['leather', 'BodyB', 'BodyB'],
  '0006': ['hair', 'Hair', null, 'roots'], '0007': ['eye', 'Eye'],
  '0008': ['cloth', 'BodyA', 'BodyA', 'lace'], '0009': ['skin', 'Head', 'Head'],
  '0010': ['hair', 'Hair', null, 'strands'], '0011': ['hair', 'Hair', null, 'strands'],
};
const sunnyParts = {
  body_geo: ['cloth', 'Body', 'Body'], doubleside_geo: ['cloth', 'Body', 'Body', 'lace'],
  eye_geo: ['eye', 'Eye'], eyelash_geo: ['hair', 'Hair', null, 'lashes'],
  hair_geo: ['hair', 'Hair', null, 'roots'], hair_tp_geo: ['hair', 'Hair', null, 'strands'],
  head_geo: ['skin', 'Head', 'Head'], inmouth_geo: ['skin', 'Head'], skin_geo: ['skin', 'Body', 'Body'],
};
const dressParts = {
  PC0002_01_Mouth: 'skin', PC0002_01_PurpleDress: 'cloth', PC0002_01_Skin: 'skin',
  PC0002_01_Eye: 'eye', PC0002_01_MarineCharm: 'gem', PC0002_01_Head: 'skin',
  ______001: 'hair', FABRIC_1_FRONT_1212: 'cloth',
};

function extract(archive, entry) {
  const data = execFileSync('tar', ['-xOf', archive, entry], { maxBuffer: 64 << 20 });
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
}

// JPEG albedo and separate grayscale masks must be packed together so that
// raster, path tracing and the compute preview all sample the same alpha.
function decodeJpeg(path) {
  if (process.platform !== 'darwin') {
    return PNG.sync.read(execFileSync('convert', [path, 'png:-'], { maxBuffer: 32 << 20 }));
  }
  const dir = mkdtempSync(join(tmpdir(), 'portrait-texture-'));
  try {
    const png = join(dir, 'channel.png');
    execFileSync('sips', ['-s', 'format', 'png', path, '--out', png]);
    return PNG.sync.read(readFileSync(png));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The baked hair JPEG in the dress export uses different UV islands from
// the supplied cards. Both meshes have the same 8/16-column strip layout.
// Use the dedicated strand mask from the default FBX, with two V rows for
// the long dress. Retain each character's own hair pigment.
const maskFile = 'models/aerith-default/textures/tex_ch004_009_hair_AAAT.tga.png';
// The Sunny Robe atlas has a byte-identical coverage channel. This also
// supports rebuilding just the DAE with the other prepared models present.
const strandMask = existsSync(maskFile) ? maskFile : 'models/prepared/aerith-sunny/Hair.png';
function strandAtlas(dress) {
  const source = PNG.sync.read(readFileSync(strandMask));
  const pigment=dress ? [53,44,44] : [156,121,96];
  const size = source.width;
  const image = new PNG({ width:size, height:size });
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const i=4*(y*size+x);
    const k=.76+.24*source.data[i]/255;
    for (let c=0; c<3; c++) image.data[i+c] = Math.round(pigment[c]*k);
    image.data[i+3]=source.data[i+3];
  }
  return image;
}

function textures(id, archive, input, out) {
  const files = new Set();
  const read = file => PNG.sync.read(readFileSync(input + file));
  const tga = name => new TGALoader().parse(extract(archive, 'PC0003_00_' + name + '.tga'));
  const sunny = id === 'aerith-sunny', dress = id === 'tifa';
  function atlas(name, mask) {
    if (mask === 'strands' && !sunny) {
      const file='Hair-strands.png';
      if (!files.has(file)) {
        files.add(file);
        writeFileSync(out+file, PNG.sync.write(strandAtlas(dress)));
      }
      return file;
    }
    const masked = dress ? name === 'FABRIC_1_FRONT_1212' : !sunny && mask === 'lace';
    const original = dress ? name + '_albedo.jpeg' : sunny ? 'Aerith_' + name + '_D.png' : 'PC0003_00_' + name + '_C.tga.png';
    const file = name + (masked && !dress ? '-' + mask : '') + (dress && !masked ? '.jpeg' : '.png');
    if (files.has(file)) return file;
    files.add(file);
    if (!masked) copyFileSync(input + original, out + file);
    else {
      const color = dress ? decodeJpeg(input + original) : read(original);
      const alpha = dress ? decodeJpeg(input + name + '_opacity.jpeg')
        : read('PC0003_00_BodyA_A.tga.png');
      if (color.width !== alpha.width || color.height !== alpha.height) throw new Error('Mask resolution mismatch ' + name);
      for (let i = 0; i < color.data.length; i += 4) color.data[i+3] = alpha.data[i];
      writeFileSync(out + file, PNG.sync.write(color));
    }
    return file;
  }
  function normalMap(name) {
    if (!name) return;
    const file = name + '-normal.png';
    if (files.has(file)) return file;
    files.add(file);
    const src = dress ? read(name + '_normal.png') : sunny ? read('Aerith_' + name + '_N.png')
      : name === 'Head' ? tga('Head_N') : read('PC0003_00_' + name + '_N.tga.png');
    // Keep normals linear and limit the resident size of the detail atlas.
    const step = src.width > 1024 ? 2 : 1;
    const image = new PNG({ width: src.width / step, height: src.height / step });
    for (let y = 0; y < src.height; y += step) for (let x = 0; x < src.width; x += step) {
      const dest = 4*(y/step*image.width+x/step);
      for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (let i = 0; i < step; i++) for (let j = 0; j < step; j++) {
          sum += src.data[4*((y+i)*src.width+x+j)+k];
        }
        image.data[dest+k] = Math.round(sum/(step*step));
      }
      image.data[dest+3] = 255;
    }
    writeFileSync(out + file, PNG.sync.write(image));
    return file;
  }
  return ([kind, name, normal, layer]) => ({ kind, map: atlas(name, layer), normal: normalMap(normal), layer });
}

function loadAerith(data, sunny) {
  // FBXLoader resolves texture filenames against a DOM. Use the external
  // atlases above and leave the embedded texture references unloaded.
  const previous = T.TextureLoader.prototype.load, browser = globalThis.window;
  let root;
  try {
    globalThis.window = { URL };
    T.TextureLoader.prototype.load = () => new T.Texture();
    root = new FBXLoader().parse(data, '');
  } finally {
    T.TextureLoader.prototype.load = previous;
    if (browser) globalThis.window = browser;
    else delete globalThis.window;
  }
  if (!sunny) root.rotateY(-Math.PI / 2);
  root.updateMatrixWorld(true);
  const pieces = [], sources = new Map();
  root.traverse(o => {
    if (o.isBone && !sources.has(o.name)) sources.set(o.name, o);
    if (!o.isSkinnedMesh || o.name === 'eye_shadow_geo') return;
    const profile = sunny ? sunnyParts[o.name] : defaultParts[o.name.slice(0,4)];
    if (!profile) throw new Error('Unknown FBX section ' + o.name);
    pieces.push({ profile, geo: o.geometry.applyMatrix4(o.matrixWorld), joints: o.skeleton.bones });
  });

  // Collapse the facial, roll and accessory chains to their nearest
  // animated ancestors. Preserve the original joint centres and add weights
  // of aliases before normalising, including those of the sleeves and cuffs.
  const bones = [], aliases = new Map();
  function add(name, parent, source) {
    const p = sources.get(source).getWorldPosition(new T.Vector3());
    const index = bones.push({ name, parent, position: p.toArray() }) - 1;
    aliases.set(source, index);
    return index;
  }
  const hips = add('Hips', -1, sunny ? 'hip' : 'C_Hip_a');
  const spine = add('Spine', hips, sunny ? 'spine2' : 'C_Spine_b');
  const chest = add('Chest', spine, sunny ? 'spine4' : 'C_Spine_d');
  const neck = add('Neck', chest, sunny ? 'neck' : 'C_Neck_a');
  add('Head', neck, sunny ? 'head' : 'C_Head_a');
  for (const side of ['L','R']) {
    const limb = (name, parent, standard, summer) => add(name + '_' + side, parent,
      sunny ? (side === 'L' ? 'left_' : 'right_') + summer : side + '_' + standard + '_a');
    const shoulder = limb('Shoulder', chest, 'Shoulder', 'shoulder');
    const arm = limb('UpperArm', shoulder, 'UpperArm', 'arm');
    const lower = limb('LowerArm', arm, 'Forearm', 'forearm');
    const hand = limb('Hand', lower, 'Hand', 'hand');
    for (const finger of ['Thumb','Index','Middle','Ring','Pinky']) {
      let parent = hand;
      for (let i=1; i<=3; ++i) {
        const source = sunny ? (side === 'L' ? 'left_' : 'right_') + 'hand_' + finger.toLowerCase() + i
          : side + '_' + finger + '_' + 'abc'[i-1];
        parent = add(finger+i+'_'+side, parent, source);
      }
    }
    const leg = limb('UpperLeg', hips, 'UpperLeg', 'upleg');
    const knee = limb('LowerLeg', leg, 'Foreleg', 'leg');
    limb('Foot', knee, 'Foot', 'foot');
  }
  for (const piece of pieces) {
    piece.joints = piece.joints.map(o => {
      for (let joint = o; joint; joint = joint.parent) {
        if (aliases.has(joint.name)) return aliases.get(joint.name);
      }
      return hips;
    });
  }
  return { pieces, bones };
}

// The Assimp DAE has one shared index for all vertex channels, identity
// transforms and a baked pose. Exclude the two exported rig control shapes.
function loadDress(data) {
  const xml = new TextDecoder().decode(data);
  const pieces = [];
  const numbers = text => text.trim().split(/\s+/).map(Number);
  for (const [, id, body] of xml.matchAll(/<geometry id="(meshId\d+)"[^>]*>([\s\S]*?)<\/geometry>/g)) {
    const start = xml.indexOf('<instance_geometry url="#' + id + '"');
    if (start === -1 || xml.slice(xml.lastIndexOf('<node ', start), start).includes('name="cs_')) continue;
    const name = xml.slice(start, xml.indexOf('</instance_geometry>', start)).match(/target="#([^"]+)"/)[1];
    const kind = dressParts[name];
    if (!kind || /<input offset="[^0]/.test(body)) throw new Error('Unsupported DAE section ' + id);
    const geo = new T.BufferGeometry();
    for (const [key, channel, size] of [['position','positions',3], ['normal','normals',3], ['uv','tex0',2]]) {
      const tag = '<float_array id="' + id + '-' + channel + '-array"';
      const array = body.slice(body.indexOf(tag)).match(/^[^>]*>([^<]+)</);
      geo.setAttribute(key, new T.Float32BufferAttribute(numbers(array[1]), size));
    }
    if (kind === 'hair') {
      const uv=geo.attributes.uv;
      for (let i=0;i<uv.count;i++) uv.setY(i,2*uv.getY(i));
    }
    const index = numbers(body.match(/<p>([^<]+)<\/p>/)[1]);
    const counts = numbers(body.match(/<vcount>([^<]+)<\/vcount>/)[1]);
    if (counts.some(n => n !== 3) || index.length !== counts.length * 3) throw new Error('Expected triangles');
    geo.setIndex(index);
    const normal = ['hair','eye','gem'].includes(kind) || name.endsWith('Mouth') ? null : name;
    pieces.push({ profile: [kind, name, normal, kind === 'hair' ? 'strands' : undefined], geo });
  }
  if (pieces.length !== 8) throw new Error('Incomplete long dress export');
  return { pieces };
}

// In the source DAE the lowest folds sit 46–80 mm above the soles.
// Lower the train to the path, keeping the drape at the waist unchanged.
// Transform normals by the inverse transpose of the same vertical stretch.
function settleTrain(v, normal, i) {
  const h = v.y + 1.57552;
  if (h >= .632) return;
  const dx = T.MathUtils.clamp((v.x + .145) / .19, 0, 1);
  const dy = T.MathUtils.clamp((h - .112) / .52, 0, 1);
  const lift = .045 + .032 * dx*dx*(3-2*dx);
  const fade = 1 - dy*dy*(3-2*dy);
  v.y -= lift * fade;
  const ny = normal.getY(i) / (1 + lift*6*dy*(1-dy)/.52);
  const nx = normal.getX(i) + ny*fade*.032*6*dx*(1-dx)/.19;
  const nz = normal.getZ(i);
  const length = Math.hypot(nx,ny,nz) || 1;
  normal.setXYZ(i,nx/length,ny/length,nz/length);
}

// The posed DAE has no armature. These are joint centres in the normalized
// mesh (metres from the eyes). The two wrists have different depths.
function dressSkeleton() {
  const bones = [
    { name: 'Hips', parent: -1, position: [.009,-.58,-.083] },
    { name: 'Spine', parent: 0, position: [.009,-.456,-.073] },
    { name: 'Chest', parent: 1, position: [.009,-.30,-.09] },
    { name: 'Neck', parent: 2, position: [.008,-.129,-.086] },
    { name: 'Head', parent: 3, position: [.005,-.058,-.067] },
  ];
  for (const [side, pivots] of [
    ['L', [[.047,-.15,-.087], [.132,-.181,-.093], [.168,-.412,-.069], [.226,-.615,-.049]]],
    ['R', [[-.033,-.15,-.087], [-.118,-.181,-.093], [-.147,-.412,-.058], [-.198,-.615,-.024]]],
  ]) {
    let parent = 2;
    for (const [i, name] of ['Shoulder','UpperArm','LowerArm','Hand'].entries()) {
      parent = bones.push({ name: name+'_'+side, parent, position: pivots[i] }) - 1;
    }
  }
  return bones;
}

// Follow welded edges upward from each hand to the underarm. At the waist
// the skirt, forearm and bodice overlap in projection, so an X cut would
// pull the fabric outward with the hands. UV splits share a position key.
function dressArms(geo) {
  const v = geo.attributes.position;
  const index = geo.index.array;
  const parent = new Int32Array(v.count).fill(-1);
  const weld = new Map();
  const root = i => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const seeds = [];
  for (let i=0; i<v.count; ++i) {
    if (v.getY(i) > -.266) continue;
    const key = [v.getX(i),v.getY(i),v.getZ(i)].map(n=>Math.round(n*10000)).join('/');
    parent[i] = weld.get(key) ?? i;
    weld.set(key,parent[i]);
    if (Math.abs(v.getX(i)) > .24) seeds.push(i);
  }
  for (let j=0; j<index.length; j+=3) for (let k=0; k<3; ++k) {
    const a=index[j+k], b=index[j+(k+1)%3];
    if (parent[a] !== -1 && parent[b] !== -1) parent[root(a)] = root(b);
  }
  const arms = new Set(seeds.map(root));
  if (arms.size !== 2) throw new Error('Cannot isolate both arms of the dress model');
  return i => parent[i] !== -1 && arms.has(root(i));
}

function dressInfluence(v, arm, bones) {
  const smooth = (a,b,t) => T.MathUtils.smoothstep(t,a,b);
  const pair = (a,b,t) => [[a,1-t],[b,t]];
  const {x,y,z} = v;
  if (arm !== undefined) {
    const first = x>0 ? 5 : 9;
    const lateral = Math.abs(x - .007);
    if (arm) {
      if (y < -.51) return pair(first+2, first+3, smooth(.58,.647,-y));
      return pair(first+1, first+2, smooth(.359,.457,-y));
    }
    if (y > -.266 && y < -.115) {
      const upper = bones[first+1].position;
      const distance = Math.hypot(x-upper[0], Math.max(0,y-upper[1]), (z-upper[2])*.78);
      const collar = (1-smooth(.047,.088,distance))*smooth(.044,.105,lateral);
      const sleeve = smooth(.081,.147,lateral+.37*(-y-.18))*(1-smooth(-.046,-.017,z));
      const blend = smooth(.193,.266,-y);
      const weight = blend*sleeve+(1-blend)*collar;
      const raise = smooth(.081,.149,lateral+.48*(-y-.158));
      if (weight > .001) return [[2,1-weight],[first,weight*(1-raise)],[first+1,weight*raise]];
    }
  }
  // The independent embroidered train is fixed below the waist.
  if (y < -.45) return pair(0,1,smooth(-.595,-.45,y));
  if (y < -.29) return pair(1,2,smooth(-.45,-.29,y));
  const neck = smooth(-.163,-.062,y)*(1-smooth(.07,.115,Math.abs(x)));
  return neck < .5 ? pair(2,3,2*neck) : pair(3,4,2*neck-1);
}

function pack({ pieces, bones }, material) {
  const eyes = new T.Box3(), bounds = new T.Box3();
  for (const { geo, profile } of pieces) {
    geo.computeBoundingBox();
    bounds.union(geo.boundingBox);
    if (profile[0] === 'eye') eyes.union(geo.boundingBox);
  }
  if (eyes.isEmpty()) throw new Error('Missing eye mesh');
  const center = eyes.getCenter(new T.Vector3());
  const scale = 1.57552 / (center.y - bounds.min.y);
  const dress = !bones;
  if (dress) {
    bones = dressSkeleton();
  } else for (const bone of bones) {
    bone.position = new T.Vector3().fromArray(bone.position).sub(center).multiplyScalar(scale).toArray();
  }
  const head = bones.findIndex(b => b.name === 'Head'), chest = bones.findIndex(b => b.name === 'Chest');
  const legs = ['L','R'].map(side => ['UpperLeg','LowerLeg'].map(name =>
    bones.findIndex(b => b.name === name + '_' + side)));
  const values = [], indices = [], weights = [], joints = [], groups = [];
  const v = new T.Vector3();
  const transition = (a,b,t) => [[a, 1-t], [b, t]];
  for (const piece of pieces) {
    const { geo, profile } = piece;
    const part = material(profile);
    const { position, normal, uv, skinIndex, skinWeight } = geo.attributes;
    if (!position || !normal || !uv || ![normal, uv].every(a => a.count === position.count)) {
      throw new Error('Invalid attributes for ' + part.map);
    }
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).sub(center).multiplyScalar(scale);
      if (profile[1] === 'FABRIC_1_FRONT_1212') settleTrain(v, normal, i);
      position.setXYZ(i, v.x, v.y, v.z);
    }
    const isArm = profile[1] === 'PC0002_01_PurpleDress' ? dressArms(geo) : undefined;
    const skinned = new T.BufferGeometry();
    skinned.setAttribute('position', position);
    skinned.setAttribute('normal', normal);
    skinned.setAttribute('uv', uv);
    if (geo.index) skinned.setIndex(geo.index);
    const ids = new T.Uint16BufferAttribute(new Uint16Array(4*position.count),4);
    const weights4 = new T.Float32BufferAttribute(new Float32Array(4*position.count),4);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      let influence;
      if (part.kind === 'eye' || part.layer === 'lashes') influence = [[head, 1]];
      else if (part.kind === 'hair') {
        influence = transition(chest, head, T.MathUtils.smoothstep(v.y, -.47, -.10));
      } else if (dress) {
        influence = dressInfluence(v, isArm?.(i), bones);
      } else {
        const combined = new Map();
        for (let j = 0; j < 4; j++) {
          const weight = skinWeight.getComponent(i, j);
          if (!weight) continue;
          const bone = piece.joints[skinIndex.getComponent(i, j)];
          combined.set(bone, (combined.get(bone) ?? 0) + weight);
        }
        influence = [...combined];
        // Cloth simulated by the original game's separate skirt chain would
        // otherwise be rigidly attached to Hips. Couple the two panels to
        // the knees, cross-fading on the centre seam and at the waist.
        if (part.kind === 'cloth' && combined.has(0) && v.y < -.66) {
          const knee = T.MathUtils.smoothstep(-v.y, .98, 1.19);
          const left = T.MathUtils.smoothstep(v.x, -.11, .11);
          const drape = T.MathUtils.smoothstep(-v.y, .66, .925);
          influence = [[0,1-drape]];
          for (const [j,[thigh,shin]] of legs.entries()) {
            const w = drape*(j===0 ? left : 1-left);
            influence.push([thigh,w*(1-knee)]);
            if (knee>0) influence.push([shin,w*knee]);
          }
          influence = influence.filter(([,w])=>w>0);
        }
      }
      const total = influence.reduce((sum,[,w]) => sum+w, 0);
      if (!(total > 0)) throw new Error('Unweighted vertex ' + part.map);
      influence.sort((a,b) => b[1]-a[1]).forEach(([bone, weight], j) => {
        ids.setComponent(i,j,bone);
        weights4.setComponent(i,j,weight/total);
      });
    }
    skinned.setAttribute('skinIndex', ids);
    skinned.setAttribute('skinWeight', weights4);
    const indexed = skinned.index ? skinned : mergeVertices(skinned, 1e-6);
    const a = indexed.attributes;
    const base = values.length / 8;
    groups.push({ ...part, start: indices.length, count: indexed.index.count });
    for (const index of indexed.index.array) indices.push(base + index);
    for (let i = 0; i < a.position.count; i++) {
      values.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i),
        a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i), a.uv.getX(i), a.uv.getY(i));
    }
    for (const joint of a.skinIndex.array) joints.push(joint);
    for (const weight of a.skinWeight.array) weights.push(weight);
  }
  const header = Buffer.from(JSON.stringify({ groups, vertices: values.length / 8, bones }));
  const prefix = Buffer.alloc(4 + Math.ceil(header.length/4)*4, 32);
  prefix.writeUInt32LE(prefix.length);
  header.copy(prefix, 4);
  return Buffer.concat([prefix, ...[Float32Array.from(values), Uint16Array.from(joints),
    Float32Array.from(weights), Uint32Array.from(indices)].map(a => Buffer.from(a.buffer))]);
}

for (const [id, folder, entry] of subjects) {
  const base = 'models/' + folder, out = 'models/prepared/' + id + '/';
  const input = base + '/textures/', source = base + '/source/';
  const file = existsSync(source) && readdirSync(source).find(f => /\.(zip|7z)$/i.test(f));
  if (!file || !existsSync(input)) continue;
  const archive = source + file, output = out + 'actor.bin';
  const modified = path => statSync(path).mtimeMs;
  const inputs = [archive, import.meta.filename, ...readdirSync(input).map(f => input + f)];
  if (id !== 'aerith-sunny') inputs.push(strandMask);
  if (existsSync(output) && modified(output) > Math.max(...inputs.map(modified))) {
    const data = readFileSync(output);
    const { groups } = JSON.parse(data.toString('utf8', 4, data.readUInt32LE()));
    if (groups.every(g => existsSync(out+g.map) && (!g.normal || existsSync(out+g.normal)))) continue;
  }
  console.log('Preparing', id);
  mkdirSync(out, { recursive: true });
  const data = extract(archive, entry);
  const model = id === 'tifa' ? loadDress(data) : loadAerith(data, id === 'aerith-sunny');
  writeFileSync(output, pack(model, textures(id, archive, input, out)));
}
