import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEFAULT_POSE_LIMITS } from '../domain/camera';
import { DEFAULT_FOCUS_POINT, DEFAULT_POSE } from '../data/equipment';
import type { SceneDefinition } from './types';
import { ceramicGeometry, createModeling, disposeScene, leafGeometry } from './modeling';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { addPanelling, windowTrim } from './joinery';
import { addBouquet } from './bouquet';
import { addFruitBowl, addTeaService } from './teaTable';
import { foliageMaterial } from './botanical';
import { makeBroadleafTree, seededRandom } from './helpers';
import { applyAfternoonSky, positionAfternoonSun } from './afternoonSky';
import { addVisibleSun } from './sunlight';
import { addPendantLamp } from './fixtures';
import {
  createArtworkTexture,
  createContactShadowTexture,
  createLinenSurface,
  createPaperSurface,
  createPlasterSurface,
  createStonewareSurface,
  createWoodSurface,
} from './textures';

/** World units are metres; the subject table top sits at y = 0.78. */
const TABLE_TOP = 0.78;
let areaTablesReady = false;
const LINEN_TOP = TABLE_TOP + .005;
// The default focus lies on the front flute, 114 mm in front of the axis.
const VASE_Z = DEFAULT_FOCUS_POINT.z - .114;

function addContactShadow(
  parent: THREE.Object3D,
  texture: THREE.Texture,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  opacity: number,
) {
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    opacity,
    color: 0x1b1712,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.name = 'raster-contact-shadow';
  mesh.userData.pathTracingExclude = true;
  mesh.renderOrder = 1;
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

export const indoorScene: SceneDefinition = {
  id: 'indoor',
  name: '室内静物',
  subtitle: 'CERAMIC ATELIER · CLEAR AFTERNOON 16:00',
  defaultPose: { ...DEFAULT_POSE },
  cameraNear: 0.08,
  cameraFar: 60,
  poseLimits: DEFAULT_POSE_LIMITS,
  defaultFocusPoint: { ...DEFAULT_FOCUS_POINT },
  landmarks: [
    { id: 'foreground', label: '前景 · 草叶', position: { x: -1.11949, y: 1.29160, z: 1.21407 } },
    { id: 'books', label: '中景 · 书册', position: { x: -.57451, y: .85469, z: .20571 } },
    { id: 'subject', label: '主体 · 陶瓶', position: DEFAULT_FOCUS_POINT },
    { id: 'background', label: '背景 · 花器', position: { x: 1.12385, y: .51592, z: -1.54766 } },
    { id: 'backdrop', label: '远景 · 画框', position: { x: .77938, y: 1.6996, z: -2.554 } },
  ],
  create(context) {
    const detail = context?.print ? 2 : 1.5;
    const scene = new THREE.Scene();
    const sky = applyAfternoonSky(scene, 'indoor');

    const plaster = createPlasterSurface();
    const wood = createWoodSurface(detail);
    const linen = createLinenSurface(2);
    const stoneware = createStonewareSurface(317, [0.85, 0.59, 0.38], detail);
    const tealWare = createStonewareSurface(613, [0.28, 0.52, 0.49], detail);
    const ashWare = createStonewareSurface(827, [0.52, 0.5, 0.45], detail);
    const paper = createPaperSurface();
    const artworkTexture = createArtworkTexture();
    const contactTexture = createContactShadowTexture();

    const material = (parameters: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(parameters);

    const plasterMaterial = material({
      map: plaster.map,
      normalMap: plaster.normalMap,
      roughnessMap: plaster.roughnessMap,
      color: '#ffffff',
      roughness: 1,
      metalness: 0,
      normalScale: new THREE.Vector2(0.35, 0.35),
    });
    const woodMaterial = material({
      map: wood.map,
      normalMap: wood.normalMap,
      roughnessMap: wood.roughnessMap,
      color: '#ffffff',
      roughness: 0.68,
      metalness: 0,
      clearcoat: 0.16,
      clearcoatRoughness: 0.35,
      normalScale: new THREE.Vector2(0.24, 0.24),
    });
    const darkWoodMaterial = material({
      map: wood.map,
      normalMap: wood.normalMap,
      roughnessMap: wood.roughnessMap,
      color: '#f1d9b5',
      roughness: 1,
      normalScale: new THREE.Vector2(0.25, 0.25),
    });
    const linenMaterial = material({
      map: linen.map,
      normalMap: linen.normalMap,
      roughnessMap: linen.roughnessMap,
      color: '#e4d5ba',
      sheen: 0.24, sheenColor: new THREE.Color('#dfd1b2'), sheenRoughness: .85,
      roughness: 1,
      normalScale: new THREE.Vector2(0.25, 0.25),
      side: THREE.DoubleSide,
    });
    const stonewareMaterial = material({
      map: stoneware.map,
      normalMap: stoneware.normalMap,
      roughnessMap: stoneware.roughnessMap,
      color: '#ffffff',
      roughness: 0.52,
      metalness: 0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
      sheen: 0.25,
      sheenColor: new THREE.Color('#d4a882'),
      normalScale: new THREE.Vector2(0.20, 0.20),
      side: THREE.DoubleSide,
    });
    const tealMaterial = material({
      map: tealWare.map,
      normalMap: tealWare.normalMap,
      roughnessMap: tealWare.roughnessMap,
      color: '#ffffff',
      roughness: 0.24,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      sheen: 0.2,
      sheenColor: new THREE.Color('#86c2b5'),
      normalScale: new THREE.Vector2(0.16, 0.16),
      side: THREE.DoubleSide,
    });
    const ashMaterial = material({
      map: ashWare.map,
      normalMap: ashWare.normalMap,
      roughnessMap: ashWare.roughnessMap,
      color: '#ffffff',
      roughness: 1,
      normalScale: new THREE.Vector2(0.45, 0.45),
      side: THREE.DoubleSide,
    });
    const paperMaterial = material({
      map: paper.map,
      normalMap: paper.normalMap,
      color: '#ffffff',
      roughness: 1,
      side: THREE.DoubleSide,
    });
    const brassMaterial = material({
      color: '#d4af6d',
      metalness: 0.95,
      roughness: 0.22,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.3,
    });
    const stemMaterial = material({ color: '#5f4c37', roughness: 0.85 });
    const huskMaterial = material({
      color: '#ffffff',
      roughness: 0.7,
      side: THREE.DoubleSide,
    });
    const artworkMaterial = material({
      map: artworkTexture,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });

    const add = (
      geometry: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      parent: THREE.Object3D = scene,
      castShadow = true,
    ) => {
      const item = new THREE.Mesh(geometry, mat);
      item.position.set(x, y, z);
      item.castShadow = castShadow;
      item.receiveShadow = true;
      parent.add(item);
      return item;
    };

    // ---------------------------------------------------------------- room ---
    // Solid room walls leave a real opening for the window and sunlight.
    const room = createModeling(scene);
    // Staggered oak boards share a single mesh. Different grain windows and
    // shallow bevels keep joints visible at low camera angles.
    const floor = woodMaterial.clone();
    floor.color.setRGB(3.3, 4.2, 5.3);
    floor.roughness = .86;
    floor.normalScale.setScalar(.07);
    floor.clearcoat = .05;
    floor.vertexColors = true;
    const boards = [], rng = seededRandom(231);
    for (let row=0;row<50;row++) {
      const offset = (row*.618 % 1)*2.4;
      for (let j=0;j<5;j++) {
        const start = Math.max(-4.5,-4.5-offset+j*2.4);
        const end = Math.min(4.5,-4.5-offset+(j+1)*2.4);
        if (end-start < .01) continue;
        const board = new RoundedBoxGeometry(end-start-.001,.022,.179,1,.002);
        const {position:p,uv} = board.attributes;
        const tint = new Float32Array(p.count*3);
        const u = rng(), v = rng(), tone = .84+.28*rng();
        for (let k=0;k<p.count;k++) {
          uv.setXY(k,u+p.getX(k)/2.5,v+p.getZ(k)/1.45);
          tint[3*k]=tone; tint[3*k+1]=tone; tint[3*k+2]=tone;
        }
        board.setAttribute('color',new THREE.BufferAttribute(tint,3));
        boards.push(board.translate((start+end)/2,-.011,-2.61+row*.18));
      }
    }
    room.mesh(mergeGeometries(boards,false)!,floor).name='oak-floor';
    boards.forEach(board=>board.dispose());
    room.mesh(new THREE.PlaneGeometry(10,13).rotateX(-Math.PI/2),darkWoodMaterial,[0,-.023,0]);
    room.box(plasterMaterial, [-3.235, 1.8, -2.64], [2.53, 3.6, 0.08], 0.002);
    room.box(plasterMaterial, [1.83, 1.8, -2.64], [5.33, 3.6, 0.08], 0.002);
    room.box(plasterMaterial, [-1.40, 0.455, -2.64], [1.13, 0.91, 0.08], 0.002);
    room.box(plasterMaterial, [-1.40, 3.125, -2.64], [1.13, 1.0, 0.08], 0.002);
    // Enclose the studio so traced sky light enters through the actual window.
    room.box(plasterMaterial, [-4.5, 1.8, 1.8], [0.08, 3.6, 8.8], 0.002);
    room.box(plasterMaterial, [4.5, 1.8, 1.8], [0.08, 3.6, 8.8], 0.002);
    room.box(plasterMaterial, [0, 3.64, 1.8], [9.08, 0.08, 8.8], 0.002);
    room.box(plasterMaterial, [0, 1.8, 6.2], [9.08, 3.6, 0.08], 0.002);
    const exteriorLeaf = foliageMaterial();
    for (let i = 0; i < 3; i++) {
      const tree = makeBroadleafTree(3.8 + i * 0.4, 740 + i, stemMaterial, exteriorLeaf);
      tree.position.set(-1.8 + i * 0.8, -0.7, -4.7 - i * 1.3);
      scene.add(tree);
    }

    // ----------------------------------------------------------------- table ---
    const tableGroup = new THREE.Group();
    scene.add(tableGroup);
    const topGeometry = new THREE.CylinderGeometry(0.84, 0.84, 0.062, 160, 1);
    const tableTop = new THREE.Mesh(topGeometry, woodMaterial);
    tableTop.name = 'tabletop';
    tableTop.position.set(0, TABLE_TOP - 0.031, 0);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    tableGroup.add(tableTop);
    // A small rounded rim keeps the tabletop silhouette from looking extruded.
    const rimGeometry = new THREE.TorusGeometry(0.83, 0.014, 16, 160);
    const tableRim = new THREE.Mesh(rimGeometry, woodMaterial);
    tableRim.rotation.x = Math.PI / 2;
    tableRim.position.set(0, TABLE_TOP - 0.014, 0);
    tableRim.castShadow = true;
    tableRim.receiveShadow = true;
    tableGroup.add(tableRim);
    const pedestalProfile: Array<[number, number]> = [
      [0, 0],
      [0.36, 0],
      [.372,.008],[.374,.019],[.366,.026],[.344,.03],[.341,.037],[.33,.041],
      [0.3, 0.055],
      [.17,.104],[.149,.121],[.15,.135],[.159,.142],[.159,.154],[.147,.162],
      [0.125, 0.28],
      [0.135, 0.42],
      [.178,.553],[.184,.562],[.179,.576],[.17,.583],
      [0.205, 0.66],
      [.255,.688],[.363,.702],[.37,.716],[.36,.719],
      [0, 0.72],
    ];
    const pedestal = ceramicGeometry(pedestalProfile);
    // Lathe UVs circle around the leg. Rotate the grain along the turned stock.
    const puv = pedestal.attributes.uv;
    for (let i=0;i<puv.count;i++) puv.setXY(i,puv.getY(i)*.85,puv.getX(i));
    const pedestalMesh = new THREE.Mesh(pedestal, darkWoodMaterial);
    pedestalMesh.position.y = 0;
    pedestalMesh.castShadow = true;
    pedestalMesh.receiveShadow = true;
    tableGroup.add(pedestalMesh);
    const apron = ceramicGeometry([[.733,0],[.76,0],[.765,.006],[.765,.047],[.759,.053],
      [.731,.053],[.731,.004],[.733,0]],160);
    add(apron,darkWoodMaterial,0,.666,0,tableGroup);
    add(new THREE.TorusGeometry(.766,.002,8,164).rotateX(Math.PI/2),brassMaterial,0,.679,0,tableGroup);
    addContactShadow(tableGroup,contactTexture,0,.0006,0,1.23,1.23,.7);
    addContactShadow(tableGroup, contactTexture, 0, TABLE_TOP + 0.003, 0, 0.9, 0.9, 0.22);

    // Wrap the runner around the circular table edge before letting the hem hang.
    const clothGeometry = new THREE.PlaneGeometry(.43, 1.65, 64, 124);
    const clothPosition = clothGeometry.attributes.position;
    for (let i = 0; i < clothPosition.count; i++) {
      const across = clothPosition.getX(i);
      const x = across - .155;
      const along = 0.31 - clothPosition.getY(i) - 0.54 * across;
      const edge = Math.sqrt(0.825 ** 2 - x ** 2);
      const hanging = Math.max(0, along - edge);
      const bendRadius = 0.032;
      const bend = Math.min(hanging / bendRadius, Math.PI / 2);
      const drop = bendRadius * (1 - Math.cos(bend)) + Math.max(0, hanging - bendRadius * Math.PI / 2);
      const ripple = Math.sin(x * 58 + along * 2.2) + 0.42 * Math.sin(x * 94 - along * 4.4)
        + 0.18 * Math.sin(x * 31 + drop * 11);
      const folds = 0.005 + 0.012 * THREE.MathUtils.smoothstep(drop, 0, 0.25);
      const surfaceFolds = 0.002 + 0.022 * THREE.MathUtils.smoothstep(drop, 0, 0.30);
      const z = Math.min(along, edge) + (bendRadius + ripple * folds) * Math.sin(bend);
      const freedom = THREE.MathUtils.smoothstep(Math.min(
        Math.hypot(x+.18,z+.05)-.114, Math.hypot(x+.08,z-.47)-.067),0,.085);
      clothPosition.setXYZ(i, x, LINEN_TOP + freedom*(.004 + ripple * surfaceFolds * Math.cos(bend)) - drop, z);
    }
    clothGeometry.computeVertexNormals();
    const cloth = new THREE.Mesh(clothGeometry, linenMaterial);
    cloth.name = 'linen-runner';
    cloth.castShadow = true;
    cloth.receiveShadow = true;
    scene.add(cloth);
    // Short linen tassels follow the deformed front hem, including its folds.
    const fringe = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.00065, 0.00125, 1, 5),
      linenMaterial, 224);
    const thread = new THREE.Object3D(), yarn = seededRandom(6128);
    const hemStart = clothPosition.count - clothGeometry.parameters.widthSegments - 1;
    const next = new THREE.Vector3();
    for (let i = 0; i < fringe.count; i++) {
      const u = i / fringe.count * clothGeometry.parameters.widthSegments;
      const j = hemStart + Math.floor(u);
      thread.position.fromBufferAttribute(clothPosition, j)
        .lerp(next.fromBufferAttribute(clothPosition, j + 1), u % 1);
      const length = 0.013 + yarn() * 0.015;
      thread.rotation.set((yarn() - 0.5) * 0.32, 0, Math.sin(u * 1.7) * 0.19);
      thread.translateY(-length / 2);
      thread.scale.y = length;
      thread.updateMatrix();
      fringe.setMatrixAt(i, thread.matrix);
    }
    fringe.receiveShadow = true;
    scene.add(fringe);

    // -------------------------------------------------------------- vase -----
    const vaseProfile: Array<[number, number]> = [
      [0,.009], [.076,.009], [.083,.002], [.087,0], [.103,0], [.107,.004],
      [.107,.011],[.116,.014],[.127,.018],[.15,.03],
      [0.188, 0.1],
      [0.198, 0.18],
      [0.19, 0.27],
      [0.163, 0.35],
      [0.126, 0.41],
      [0.1, 0.45],
      [0.094, 0.5],
      [.097,.534],[.102,.541],[.103,.546],[.102,.55],
      [.107,.557],[.106,.564],[.1,.568],[.083,.57],
      [0.068, 0.55],
      [0.078, 0.50], [0.085, 0.45], [0.15, 0.34], [0.18, 0.19],
      [0.166, 0.093], [0.124, 0.04], [0, 0.03],
    ];
    // Keep fine wheel marks in the glaze normal map, independent of tessellation.
    const vaseGeometry = ceramicGeometry(vaseProfile, 192, .000075);
    const wall = vaseGeometry.attributes.position;
    const glaze = new Float32Array(wall.count * 3);
    const clay = new THREE.Color('#a36847'), ivory = new THREE.Color('#fff2de');
    const tint = new THREE.Color();
    for (let i = 0; i < wall.count; i++) {
      const y = wall.getY(i);
      const phase = Math.atan2(wall.getX(i),wall.getZ(i));
      const foot = .091+.005*Math.sin(phase*3)+.002*Math.sin(phase*9);
      const dip = THREE.MathUtils.smoothstep(y,foot,foot+.018);
      const line = 1-THREE.MathUtils.smoothstep(Math.abs(y-.536),.001,.004);
      tint.copy(clay).lerp(ivory,dip).multiplyScalar(1-.49*line).toArray(glaze,i*3);
      const flutes = 1+.011*Math.cos(phase*40)*THREE.MathUtils.smoothstep(y,.023,.081)*
        (1-THREE.MathUtils.smoothstep(y,.29,.43));
      wall.setXYZ(i,wall.getX(i)*flutes,y,wall.getZ(i)*flutes);
    }
    vaseGeometry.computeVertexNormals();
    vaseGeometry.setAttribute('color', new THREE.BufferAttribute(glaze, 3));
    const vaseGlaze = stonewareMaterial.clone();
    vaseGlaze.vertexColors = true;
    const vase = add(vaseGeometry, vaseGlaze, -.18, LINEN_TOP, VASE_Z);
    vase.name = 'fluted-vase';
    vase.scale.set(.694,.76,.694);
    addContactShadow(scene,contactTexture,-.18,LINEN_TOP+.0006,VASE_Z,.34,.34,.53);
    addBouquet(scene,new THREE.Vector3(-.18,LINEN_TOP+.57*vase.scale.y,VASE_Z),stemMaterial,exteriorLeaf);

    // ------------------------------------------------------------- pitcher ---
    const pitcherProfile: Array<[number, number]> = [
      [0,.009],[.08,.009],[.086,.001],[.09,0],[.101,0],[.106,.007],[.117,.01],[.135,.02],
      [0.152, 0.09],
      [0.15, 0.18],
      [0.132, 0.25],
      [0.1, 0.29],
      [0.094, 0.33],
      [0.082, 0.345],
      [0.075, 0.33],
      [0.076, 0.297],
      [0.110, 0.253],
      [0.138, 0.178],
      [0.130, 0.065],
      [0.08, 0.024],
      [0, 0.024],
    ];
    const pitcherGeometry = ceramicGeometry(pitcherProfile, 176, .000085);
    // Pull both walls of the lip opposite the handle into a pouring spout.
    const rim = pitcherGeometry.attributes.position;
    for (let i = 0; i < rim.count; i++) {
      const x = rim.getX(i), y = rim.getY(i), z = rim.getZ(i);
      const lip = Math.max(0, -x / (Math.hypot(x, z) || 1)) ** 9
        * THREE.MathUtils.smoothstep(y, 0.25, 0.34);
      rim.setXYZ(i, x - 0.058 * lip, y + 0.018 * lip, z);
    }
    // Only the lip moved. Keep analytic normals on the body and UV seam.
    const original = pitcherGeometry.attributes.normal.clone();
    pitcherGeometry.computeVertexNormals();
    for (let i = 0; i < rim.count; i++) {
      if (rim.getX(i) >= 0 || rim.getY(i) < .24) {
        pitcherGeometry.attributes.normal.setXYZ(i, original.getX(i), original.getY(i), original.getZ(i));
      }
    }
    const pitcher = new THREE.Group();
    pitcher.name = 'pouring-jug';
    pitcher.position.set(.282,TABLE_TOP,-.067);
    pitcher.scale.set(.624,.722,.624);
    scene.add(pitcher);
    add(pitcherGeometry,tealMaterial,0,0,0,pitcher);
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.1, 0.27, 0),
      new THREE.Vector3(0.19, 0.245, 0),
      new THREE.Vector3(0.21, 0.13, 0),
      new THREE.Vector3(0.125, 0.055, 0),
    ]);
    const handleGeometry = new THREE.TubeGeometry(handleCurve, 60, 0.011, 24, false);
    add(handleGeometry,tealMaterial,0,0,0,pitcher);
    addContactShadow(scene,contactTexture,.282,TABLE_TOP+.0006,-.067,.26,.26,.54);

    const bowlGeometry = addFruitBowl(scene,TABLE_TOP,brassMaterial,stemMaterial,exteriorLeaf);
    addContactShadow(scene,contactTexture,.448,TABLE_TOP+.0006,.353,.31,.31,.56);
    addTeaService(scene,LINEN_TOP,TABLE_TOP,ashMaterial,tealMaterial,brassMaterial);
    addContactShadow(scene,contactTexture,-.08,LINEN_TOP+.0006,.47,.17,.17,.57);

    // --------------------------------------------------------------- books ---
    const bookGroup = new THREE.Group();
    bookGroup.position.set(-.574, TABLE_TOP, .107);
    bookGroup.name = 'clothbound-books';
    bookGroup.rotation.y = -0.22;
    scene.add(bookGroup);
    const bookMaterials = [
      material({ color: '#4c5a4b', roughness: 0.86 }),
      material({ color: '#a8734a', roughness: 0.82 }),
      material({ color: '#d8cbb2', roughness: 0.9 }),
    ];
    const pageMaterial = material({ color: '#efe7d3', roughness: 0.95 });
    const bookSpecs: Array<[number, number, number, number]> = [
      [0.34, 0.036, 0.24, 0],
      [0.31, 0.03, 0.22, 0.013],
      [0.29, 0.026, 0.2, -0.02],
    ];
    let stackY = 0;
    bookSpecs.forEach(([width, height, depth, rotation], index) => {
      const group = new THREE.Group();
      group.position.set(0, stackY, 0);
      group.rotation.y = rotation;
      bookGroup.add(group);
      const pages = new THREE.Mesh(
        new RoundedBoxGeometry(width * 0.96, height * 0.72, depth * 0.96, 2, 0.004),
        pageMaterial,
      );
      pages.position.y = height * 0.5;
      pages.castShadow = true;
      pages.receiveShadow = true;
      group.add(pages);
      const coverMaterial = bookMaterials[index % bookMaterials.length];
      const topCover = new THREE.Mesh(
        new RoundedBoxGeometry(width, height * 0.16, depth, 2, 0.005),
        coverMaterial,
      );
      topCover.position.y = height * 0.92;
      topCover.castShadow = true;
      topCover.receiveShadow = true;
      group.add(topCover);
      const bottomCover = new THREE.Mesh(
        new RoundedBoxGeometry(width, height * 0.16, depth, 2, 0.005),
        coverMaterial,
      );
      bottomCover.position.y = height * 0.08;
      bottomCover.castShadow = true;
      bottomCover.receiveShadow = true;
      group.add(bottomCover);
      const spine = new THREE.Mesh(
        new RoundedBoxGeometry(height * 0.9, height * 0.86, depth * 0.98, 2, 0.004),
        coverMaterial,
      );
      spine.rotation.z = Math.PI / 2;
      spine.position.set(-width * 0.5, height * 0.5, 0);
      spine.castShadow = true;
      group.add(spine);
      stackY += height;
    });
    addContactShadow(scene,contactTexture,-.574,TABLE_TOP+.0006,.107,.54,.4,.48);

    // ----------------------------------------------------------- floor vase ---
    const floorVaseProfile: Array<[number, number]> = [
      [0, 0],
      [0.17, 0],
      [0.22, 0.04],
      [0.245, 0.16],
      [0.235, 0.32],
      [0.2, 0.44],
      [0.16, 0.5],
      [0.15, 0.56],
      [0.17, 0.6],
      [.16,.62],[.137,.618],[.13,.6],[.133,.543],[.216,.318],[.222,.157],[.196,.069],[.17,.037],[0,.037],
    ];
    const floorVaseGeometry = ceramicGeometry(floorVaseProfile);
    add(floorVaseGeometry, ashMaterial, 1.15, 0, -1.7);
    addContactShadow(scene, contactTexture, 1.15, 0.006, -1.7, 0.9, 0.9, 0.3);
    const branchGeometries: THREE.BufferGeometry[] = [];
    const random = seededRandom(6617);
    const foliage = new THREE.InstancedMesh(leafGeometry(9), exteriorLeaf, 5*18);
    const sprig = new THREE.Object3D(), silvery = new THREE.Color();
    for (let i = 0; i < 5; i++) {
      const a = i*2.4;
      const reach = .21 + random()*.16;
      const dx = Math.sin(a)*reach, dz = Math.cos(a)*reach;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(1.15-.26*dx, .037, -1.7-.26*dz),
        new THREE.Vector3(1.15+.13*dx, .59, -1.7+.13*dz),
        new THREE.Vector3(1.15+.48*dx, .92, -1.7+.48*dz),
        new THREE.Vector3(1.15+dx, 1.16+random()*.39, -1.7+dz),
      ]);
      branchGeometries.push(new THREE.TubeGeometry(curve, 32, .0037, 7));
      for (let j=0;j<18;j++) {
        const t = .62 + .38*j/17;
        curve.getPointAt(t, sprig.position);
        sprig.rotation.set(.35*random(), a + j*2.4, .75+random()*.97,'YXZ');
        const size = .051 + .047*random();
        sprig.scale.set(.67*size, size, size);
        sprig.updateMatrix();
        foliage.setMatrixAt(18*i+j, sprig.matrix);
        foliage.setColorAt(18*i+j, silvery.setHSL(.37+.06*random(),.22,.49+.22*random()));
      }
    }
    foliage.castShadow = foliage.receiveShadow = true;
    scene.add(foliage);
    const mergedBranches = mergeGeometries(branchGeometries, false);
    branchGeometries.forEach((item) => item.dispose());
    if (mergedBranches) {
      const branchMesh = new THREE.Mesh(mergedBranches, stemMaterial);
      branchMesh.castShadow = true;
      scene.add(branchMesh);
    }

    // ------------------------------------------------ bokeh light strand ---
    // Small warm bulbs far behind the subject: defocused highlights reveal the
    // aperture blade shape, which is one of the clearest depth-of-field cues.
    const bulbMaterial = new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: new THREE.Color(50, 28, 12),
      toneMapped: false,
    });
    const bulbGeometry = new THREE.SphereGeometry(0.016, 16, 10);
    // End hooks carry the strand. Interpolate the sockets along the
    // catenary so the cable enters the cap, away from the luminous glass.
    const cable: THREE.Vector3[] = [];
    for (let i=0;i<=48;i++) {
      const x = 1.16+1.26*i/48;
      const y = 1.134+.64*(Math.cosh((x-1.79)/.64)-1);
      cable.push(new THREE.Vector3(x,y,-2.523));
      if (i===0 || i===48) {
        room.tube(brassMaterial,[[x,y,-2.60],[x,y,-2.52],[x,y+.016,-2.51]],.005,8);
      } else if (i%6===0) {
        room.mesh(new THREE.CylinderGeometry(.009,.012,.028,12),brassMaterial,[x,y-.012,-2.523]);
        room.mesh(bulbGeometry,bulbMaterial,[x,y-.036,-2.523]).castShadow = false;
      }
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cable),72,.0026,6),
      stemMaterial,0,0,0,scene,false);

    // ---------------------------------------------------------------- plinth ---
    const plinthGeometry = new RoundedBoxGeometry(0.4, 0.52, 0.4, 3, 0.012);
    const plinth = add(plinthGeometry, plasterMaterial, -1.2, 0.26, -1.25);
    plinth.castShadow = true;
    addContactShadow(scene, contactTexture, -1.2, 0.005, -1.25, 0.85, 0.85, 0.3);
    const smallVaseProfile: Array<[number, number]> = [
      [0, 0],
      [0.06, 0],
      [0.085, 0.02],
      [0.09, 0.07],
      [0.07, 0.12],
      [0.055, 0.15],
      [0.06, 0.19],
      [.052,.20],[.044,.194],[.042,.15],[.074,.07],[.058,.018],[0,.018],
    ];
    const smallVaseGeometry = ceramicGeometry(smallVaseProfile);
    add(smallVaseGeometry, stonewareMaterial, -1.2, 0.52, -1.25);

    // ---------------------------------------------------------------- frame ---
    const frameGroup = new THREE.Group();
    frameGroup.position.set(0.78, 1.72, -2.582);
    scene.add(frameGroup);
    const frameOuter = new THREE.Mesh(
      new RoundedBoxGeometry(0.62, 0.82, 0.035, 3, 0.008),
      darkWoodMaterial,
    );
    frameOuter.castShadow = true;
    frameOuter.receiveShadow = true;
    frameGroup.add(frameOuter);
    const matBoard = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.74, 0.02, 2, 0.004), paperMaterial);
    matBoard.position.z = 0.014;
    frameGroup.add(matBoard);
    const print = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.56), artworkMaterial);
    print.position.z = 0.028;
    print.receiveShadow = true;
    frameGroup.add(print);

    // -------------------------------------------------------- foreground set ---
    // Dried seed heads emerge from a real neck and curve under their own weight.
    const pot = ceramicGeometry([[0,0],[.095,0],[.14,.08],[.118,.26],[.055,.36],
      [.055,.39],[.047,.392],[.044,.353],[.09,.19],[.07,.035],[0,.035]],80);
    const reedStems: THREE.BufferGeometry[] = [];
    const grains = new THREE.InstancedMesh(new THREE.SphereGeometry(1,6,4),huskMaterial,19*36);
    const husk = new THREE.Object3D(), huskTint = new THREE.Color();
    const axis = new THREE.Vector3(), up = new THREE.Vector3(0,1,0);
    let slot=0;
    for(const [x,z,count,height] of [[-1.155,1.28,11,1.47],[1.37,1.16,8,1.05]]) {
      room.mesh(pot,ashMaterial,[x,0,z]);
      const random = seededRandom(x<0 ? 5521 : 8837);
      for(let i=0;i<count;i++) {
        const angle=i*2.4, dx=Math.cos(angle), dz=Math.sin(angle);
        const rise=height*(.68+.35*random()), reach=.075+.25*random();
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(x,.30,z),
          new THREE.Vector3(x+.025*dx,rise*.78,z+.025*dz),
          new THREE.Vector3(x+reach*dx,rise,z+reach*dz));
        reedStems.push(new THREE.TubeGeometry(curve,18,.0022,5,false));
        for(let j=0;j<36;j++) {
          const t=j/36, a=j*2.4;
          const spread=.22+.49*Math.sin(Math.PI*t);
          curve.getPointAt(.78+.22*t,husk.position);
          curve.getTangentAt(.78+.22*t,axis);
          axis.x+=Math.cos(a)*spread;
          axis.z+=Math.sin(a)*spread;
          husk.quaternion.setFromUnitVectors(up,axis.normalize());
          husk.scale.set(.003,.016+random()*.014,.0026);
          husk.position.addScaledVector(axis,husk.scale.y);
          husk.updateMatrix();
          grains.setMatrixAt(slot,husk.matrix);
          grains.setColorAt(slot++,huskTint.setHSL(.09+.025*random(),.34,.3+.27*random()));
        }
      }
    }
    room.mesh(mergeGeometries(reedStems,false)!,stemMaterial);
    reedStems.forEach(stem=>stem.dispose());
    grains.castShadow=grains.receiveShadow=true;
    grains.name = 'dried-seed-heads';
    scene.add(grains);

    // Architectural setting: a recessed timber window and a gathered linen curtain.
    const model = createModeling(scene);
    const windowGroup = new THREE.Group();
    windowGroup.name = 'atelier-window';
    windowGroup.position.set(-1.40, 1.78, -2.53);
    scene.add(windowGroup);
    const window = createModeling(windowGroup);
    const daylight = new THREE.MeshPhysicalMaterial({ color: '#f5fbff', transmission: 1, thickness: 0.004, ior: 1.5, roughness: 0.04, depthWrite: false, side: THREE.DoubleSide });
    for (const x of [-0.55, 0.55]) window.box(darkWoodMaterial, [x, 0, 0], [0.06, 1.70, 0.07], 0.008);
    for (const y of [-0.82, 0.82]) window.box(darkWoodMaterial, [0, y, 0], [1.13, 0.06, 0.07], 0.008);
    const glazing = window.mesh(new THREE.PlaneGeometry(1.04, 1.61), daylight, [0, 0, 0.043]);
    glazing.name = 'atelier-window-glass';
    glazing.userData.pathTracingShadowTransparent = true;
    glazing.castShadow = false;
    glazing.raycast = () => {};
    for (const x of [-0.49, 0, 0.49]) window.box(darkWoodMaterial, [x, 0, 0.065], [0.025, 1.55, 0.03], 0.003);
    for (const y of [-0.76, 0, 0.76]) window.box(darkWoodMaterial, [0, y, 0.065], [1, 0.025, 0.03], 0.003);
    window.box(woodMaterial, [0, -0.86, 0.08], [1.23, 0.055, 0.25], 0.012);
    window.tube(brassMaterial,[[-1.05,.82,.20],[-.3,.82,.20],[.72,.82,.20]],.013,8);
    const curtainGeometry = new THREE.PlaneGeometry(0.54, 2.55, 48, 60);
    const curtainPositions = curtainGeometry.attributes.position;
    for (let i = 0; i < curtainPositions.count; i++) {
      const x = curtainPositions.getX(i), y = curtainPositions.getY(i);
      curtainPositions.setZ(i, Math.sin(x*58+.35*Math.sin(y*3+x*4))*(.026+(1.3-y)*.008)+.006*Math.cos(x*116+y));
      curtainPositions.setX(i, x*(1-.13*y) + Math.sin(y * 1.5) * 0.06);
    }
    curtainGeometry.computeVertexNormals();
    model.mesh(curtainGeometry, linenMaterial, [-2.05, 1.29, -2.34]);
    windowTrim(windowGroup,darkWoodMaterial,brassMaterial);
    addPanelling(scene);

    // A low cabinet at the side wall anchors wide compositions.
    for (const x of [2.44,3.72]) for (const z of [-2.34,-2.01]) {
      model.box(darkWoodMaterial,[x,.10,z],[.058,.2,.058],.006);
    }
    model.box(woodMaterial,[3.08,.43,-2.18],[1.50,.50,.47],.009);
    model.box(woodMaterial,[3.08,.70,-2.18],[1.56,.04,.51],.009);
    for (const x of [2.71,3.45]) {
      model.box(darkWoodMaterial,[x,.43,-1.93],[.723,.47,.033],.005);
      model.ellipsoid(brassMaterial,[x,.55,-1.902],[.018,.018,.014],16);
    }
    model.mesh(pot,tealMaterial,[3.49,.72,-2.16]).scale.set(.93,1.25,.93);
    model.mesh(bowlGeometry,ashMaterial,[2.85,.72,-2.14]);
    // Page signatures and spine bands give the books readable edge detail at close focus.
    const pages = new THREE.InstancedMesh(new RoundedBoxGeometry(1, .0008, .001, 1, .0002),
      paperMaterial, bookSpecs.length * 6);
    const bands = new THREE.InstancedMesh(new RoundedBoxGeometry(.0015, 1, .006, 1, .0005),
      brassMaterial, bookSpecs.length * 2);
    const detailTransform = new THREE.Matrix4();
    bookGroup.children.forEach((book, index) => {
      const [width, height, depth] = bookSpecs[index];
      book.updateMatrix();
      for (let i = 0; i < 6; i++) {
        detailTransform.makeScale(width * .92, 1, 1).setPosition(0, height * (.26 + i * .1), depth * .485);
        pages.setMatrixAt(index * 6 + i, detailTransform.premultiply(book.matrix));
      }
      for (let i = 0; i < 2; i++) {
        detailTransform.makeScale(1, height * .68, 1).setPosition(-width * .505, height * .5, depth * (i ? .3 : -.3));
        bands.setMatrixAt(index * 2 + i, detailTransform.premultiply(book.matrix));
      }
    });
    for (const detail of [pages, bands]) {
      detail.castShadow = detail.receiveShadow = true;
      bookGroup.add(detail);
    }

    // -------------------------------------------------------------- lights ---
    scene.add(new THREE.HemisphereLight('#eef4ff', '#deb88e', .91));

    const key = new THREE.DirectionalLight('#fff0d7', 5.35);
    key.name = 'atelier-afternoon-sunlight';
    key.position.set(-3.4, 4.4, -7);
    key.target.position.set(-0.15, 0.95, -0.1);
    positionAfternoonSun(key, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.6;
    key.shadow.camera.far = 32;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.003;
    key.shadow.radius = 1.5;
    scene.add(key, key.target);

    const solarModel = addVisibleSun(scene, key, 48);
    // The canopy touches the ceiling's underside at y = 3.60 m.
    const beam = addPendantLamp(scene, [-0.8, 3.6, -1.0], 0.88, 32);
    // LTC area integration in the real-time pass and the tracer share
    // a single light, including its physical dimensions and orientation.
    if (!areaTablesReady) {
      RectAreaLightUniformsLib.init();
      areaTablesReady = true;
    }
    const studioFill = new THREE.RectAreaLight('#fff2de', 3.6, 2.48, 1.9);
    studioFill.name = 'atelier-softbox';
    studioFill.position.set(-2.25, 2.22, 2.55);
    studioFill.lookAt(0, 0.95, 0);
    scene.add(studioFill);
    return {
      scene, sky, studioFill, enclosed: true,
      sunlight: { sun: key, model: solarModel, beam, density: 0.018, distance: 15, groundHeight: 0, heightFalloff: 0.16 },
      dispose() {
        studioFill.dispose();
        disposeScene(scene);
        sky.dispose();
      },
    };
  },
};
