import robinUrl from '../../models/prepared/robin/actor.bin?url';
export { robinUrl };
const files = import.meta.glob<string>([
  '../../models/prepared/miku.bin',
  '../../models/prepared/*/actor.bin',
  '../../models/prepared/*/*.{png,jpeg}',
  '../../models/miku/textures/*.png',
  '../../models/genshin-impact-furina/source/*.glb',
], { eager: true, query: '?url', import: 'default' });

export const asset = (suffix: string) => Object.entries(files).find(([key]) => key.endsWith(suffix))?.[1];
const prepared = [
  ['cartethyia', '卡提希娅'], ['phoebe', '菲比'], ['phrolova', '弗洛洛'],
  ['lynae', '琳奈'], ['denia', '达妮娅'], ['chisa', '千咲'], ['summer', '千咲 · 泳装'],
  ['elysia', '爱莉希雅'], ['maid', '爱莉希雅 · 女仆'],
];
export const characters = [
  { id: 'aerith', name: '爱丽丝 · 常态', url: asset('/aerith/actor.bin') },
  { id: 'aerith-sunny', name: '爱丽丝 · 夏日泳装', url: asset('/aerith-sunny/actor.bin') },
  { id: 'tifa', name: '蒂法 · 长裙', url: asset('/tifa/actor.bin') },
  { id: 'miku', name: '初音未来', url: asset('/miku.bin') },
  { id: 'furina', name: '芙宁娜', url: asset('/genshin_impact_-_furina.glb') },
  { id: 'jahoda', name: '雅珂达', url: asset('/jahoda/actor.bin') },
  ...prepared.map(([id, name]) => ({ id, name, url: asset('/' + id + '/actor.bin') })),
].filter((item): item is { id: string; name: string; url: string } => !!item.url);

// Camera-facing yaw, neck turn, shoulder/hip counter-rotation and the
// weight-bearing side (+1 anatomical left). Angles in radians.
export const stances = [
  { id: 'relaxed', name: '自然站立', body: -.17, turn: .13, tilt: .044, pitch: .024, spine: -.085, hip: .068, support: -1, step: .075 },
  { id: 'lookBack', name: '侧身回眸', body: 1.02, turn: -.853, tilt: .078, pitch: .055, spine: -.255, hip: .074, support: -1, step: .134 },
  { id: 'tilt', name: '歪头微倾', body: -.42, turn: .304, tilt: -.214, pitch: .071, spine: .16, hip: -.092, support: 1, step: .106 },
  { id: 'open', name: '舒展双臂', body: .255, turn: -.34, tilt: .10, pitch: -.065, spine: -.153, hip: .065, support: 1, step: .122 },
] as const;
export type Stance = typeof stances[number];
export type Character = typeof characters[number];
