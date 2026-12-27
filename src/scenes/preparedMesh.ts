import * as T from 'three';
import type { Joint } from './portraitRig';
import { deinterleaveGeometry } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { asset } from './portraitOptions';
import reviewed from './portraitSurfaces.json';
import type { Surface } from './portraitMaterials';

interface Part {
  kind: Surface; map: string; start: number; count: number; opaque?: boolean; feathers?: boolean;
  normal?: string; layer?: 'roots' | 'strands' | 'lashes' | 'lace';
}

interface Review { start: number; count: number; map: string; skin: number[] }
const surfaces: Record<string, Record<number, Review>> = reviewed;

// Split mixed atlases into two contiguous draw ranges. Keep the UVs, weights
// and triangle winding intact, including for the static path tracer.
function splitSurfaces(id: string, groups: Part[], indices: Uint32Array) {
  return groups.flatMap((part, index) => {
    const entry = surfaces[id]?.[index];
    if (!entry || !entry.skin.length) return [part];
    const { start, count, map } = part;
    if (entry.start * 3 !== start || entry.count * 3 !== count || entry.map !== map || part.kind !== 'cloth') {
      console.warn('Surface review is stale', id, index);
      return [part];
    }
    const source = indices.slice(start, start + count);
    let cursor = start;
    const ends = [0, ...entry.skin, count / 3];
    const result: Part[] = [];
    for (const kind of ['cloth', 'skin'] as const) {
      const begin = cursor;
      for (let i = kind === 'cloth' ? 0 : 1; i + 1 < ends.length; i += 2) {
        const run = source.subarray(ends[i] * 3, ends[i + 1] * 3);
        indices.set(run, cursor);
        cursor += run.length;
      }
      if (cursor > begin) result.push({ start: begin, count: cursor - begin, kind, map });
    }
    return result;
  });
}

// These two costume atlases mask the neck along with hidden skin underneath
// clothing. Keep the covered triangles masked and expose only the neck.
function separateNeck(id: string, geo: T.BufferGeometry, part: Part): Part[] {
  if (part.kind !== 'skin' || !['chisa', 'lynae'].includes(id) || part.map !== (id === 'chisa' ? '3.png' : '2.png')) {
    return [part];
  }
  const positions = geo.attributes.position;
  const indices = geo.index!.array as Uint32Array;
  const neck: number[] = [];
  let cursor = part.start;
  for (let j = part.start; j < part.start + part.count; j += 3) {
    const a = indices[j], b = indices[j + 1], c = indices[j + 2];
    if (Math.max(positions.getY(a), positions.getY(b), positions.getY(c)) > -.145) {
      neck.push(a, b, c);
    } else {
      indices[cursor++] = a;
      indices[cursor++] = b;
      indices[cursor++] = c;
    }
  }
  indices.set(neck, cursor);
  return [{ ...part, count: cursor - part.start },
    { ...part, start: cursor, count: neck.length, opaque: true }].filter(p => p.count > 0);
}

// The jacket has an opaque lining, but the supplied body still contains
// complete arms under it with different elbow weights. Omit only triangles
// entirely inside the two sleeves. Preserve the wrist overlap under the cuff.
function insideJacket(geo: T.BufferGeometry, bones: Joint[], part: Part) {
  if (part.map !== '4.png') return part;
  const { position, skinIndex } = geo.attributes;
  const ids = geo.index!.array;
  const arm = bones.map(j => /^(UpperArm|LowerArm|Shoulder)_/.test(j.name));
  const hidden = (i: number) => {
    if (!arm[skinIndex.getX(i)]) return false;
    const x = Math.abs(position.getX(i)), y = position.getY(i);
    const along = .49*(x-.149) - .87*(y+.192);
    return x > .112 && along > .004 && along < .325;
  };
  let end = part.start;
  for (let i = end; i < part.start+part.count; i += 3) {
    if (hidden(ids[i]) && hidden(ids[i+1]) && hidden(ids[i+2])) continue;
    ids[end++] = ids[i];
    ids[end++] = ids[i+1];
    ids[end++] = ids[i+2];
  }
  return { ...part, count: end-part.start };
}

// This costume extends below the soles in bind pose. Its normalization in
// the source archive used the tips of the two back panels as the floor,
// leaving both ankle pivots below the shoes. Calibrate against the boots.
function fitBoots(geo: T.BufferGeometry, bones: Joint[], groups: Part[]) {
  const { position, normal, skinIndex, skinWeight } = geo.attributes;
  const ids = geo.index!.array;
  const boots = groups.find(g => g.map === '3.png')!;
  const panels = groups.find(g => g.map === '0.png')!;
  let sole = Infinity;
  for (let j = boots.start; j < boots.start+boots.count; j++) sole = Math.min(sole, position.getY(ids[j]));
  const feet = ['L','R'].map(side => {
    const foot = bones.findIndex(b => b.name === 'Foot_'+side);
    bones[foot].position[1] = sole + .096;
    const shin = bones[foot].parent;
    bones[shin].position[1] = -.978;
    return { foot, shin };
  });
  for (const i of new Set(ids.subarray(boots.start,boots.start+boots.count))) {
    const height = position.getY(i)-sole;
    if (height >= .194) continue;
    const {foot,shin} = feet[position.getX(i)>0 ? 0 : 1];
    const blend = T.MathUtils.smoothstep(height,.114,.194);
    skinIndex.setXYZW(i,foot,shin,0,0);
    skinWeight.setXYZW(i,1-blend,blend,0,0);
  }
  // Curve the suspended panels back from the knees, keeping the shoulder
  // attachments fixed. Transport normals with the same bend.
  const n = new T.Vector3();
  for (const i of new Set(ids.subarray(panels.start,panels.start+panels.count))) {
    const t = T.MathUtils.clamp((-position.getY(i)-.64)/.94,0,1);
    if (!t) continue;
    const falloff = t*t*(3-2*t), derivative = -6*t*(1-t)/.94;
    position.setY(i,position.getY(i)+.315*falloff);
    position.setZ(i,position.getZ(i)-.14*falloff);
    n.fromBufferAttribute(normal,i);
    n.y = (n.y+.14*derivative*n.z)/(1+.315*derivative);
    n.normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
}

// Layout written by prepare-fbx.mjs. Attribute blocks share the downloaded buffer.
export async function preparedMesh(id: string, url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('无法读取模型 ' + id);
  const data = await response.arrayBuffer();
  const offset = new DataView(data).getUint32(0, true);
  const { vertices, groups, bones }: { vertices: number; groups: Part[]; bones?: Joint[] } =
    JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, offset - 4)));
  const geo = new T.BufferGeometry();
  const fields = [['position', 0, 3], ['normal', 3, 3], ['uv', 6, 2]] as const;
  if (bones) {
    const buffer = new T.InterleavedBuffer(new Float32Array(data, offset, vertices * 8), 8);
    for (const [key, start, size] of fields) {
      geo.setAttribute(key, new T.InterleavedBufferAttribute(buffer, size, start));
    }
    deinterleaveGeometry(geo);
    geo.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(data, offset + vertices * 32, vertices * 4), 4));
    geo.setAttribute('skinWeight', new T.BufferAttribute(new Float32Array(data, offset + vertices * 40, vertices * 4), 4));
  } else {
    // The robin is a static posed mesh and still uses the planar layout.
    for (const [key, start, size] of fields) {
      geo.setAttribute(key, new T.BufferAttribute(new Float32Array(data, offset + vertices * start * 4, vertices * size), size));
    }
  }
  if (id === 'robin' && groups.some(group => group.feathers)) {
    const packed = new Float32Array(data, offset + vertices * 32, vertices);
    const colors = new Float32Array(vertices * 3);
    const tint = new T.Color();
    for (let i = 0; i < vertices; i++) tint.setHex(packed[i]).toArray(colors, i * 3);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  }
  geo.setIndex(new T.BufferAttribute(new Uint32Array(data, offset + vertices * (bones ? 56 : 36)), 1));
  const maps = new Map<string, T.Texture>();
  const colors = new Set(groups.map(g => g.map));
  const files = new Set([...colors, ...groups.flatMap(g => g.normal ? [g.normal] : [])]);
  await Promise.all([...files].map(async name => {
    const path = asset('/' + id + '/' + name);
    if (!path) throw new Error('缺少贴图 ' + id + '/' + name);
    const map = await new T.TextureLoader().loadAsync(path);
    await map.image?.decode?.();
    map.colorSpace = colors.has(name) ? T.SRGBColorSpace : T.NoColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    maps.set(name, map);
  }));
  if (id === 'elysia' && bones) fitBoots(geo,bones,groups);
  const surfaces = splitSurfaces(id, groups, geo.index!.array as Uint32Array);
  const parts = surfaces.flatMap(part => separateNeck(id, geo, part)).map((part, index) => {
    const { start, count, kind, map, opaque, feathers, normal, layer } =
      id === 'chisa' && bones ? insideJacket(geo, bones, part) : part;
    geo.addGroup(start, count, index);
    return { kind, map: maps.get(map)!, opaque, feathers, normal: normal ? maps.get(normal) : undefined, layer };
  });
  return { geo, parts, bones };
}
