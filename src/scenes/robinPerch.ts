import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { branchGeometry, leafSpray } from './botanical';
import { seededRandom } from './helpers';
import { createModeling, type Point } from './modeling';
import { fbm2D } from './textures';

const tau = 2*Math.PI;
const { lerp, smoothstep } = THREE.MathUtils;

// Put the short edges where the focus plane meets the branch. Keep arc length
// as the coordinate for all attachments, regardless of the local mesh density.
const rows = 416, sides = 64;
function rowAt(t: number) {
  if (t < .45) return 80*t/.45;
  if (t > .68) return 352 + 64*(t-.68)/.32;
  return 80 + 272*(t-.45)/.23;
}
function arcAt(row: number) {
  if (row < 80) return .45*row/80;
  if (row > 352) return .68 + .32*(row-352)/64;
  return .45 + .23*(row-80)/272;
}

export function robinPerch(scene: THREE.Scene, bird: THREE.Group, material: THREE.MeshStandardMaterial,
  random: () => number) {
  const { mesh } = createModeling(scene);
  const [left,right] = bird.userData.feet as THREE.Vector3[];
  const across = right.clone().sub(left).normalize();
  const radius: number = bird.userData.perchRadius ?? .012;
  const seat = left.clone().lerp(right,.5);
  seat.y -= radius;
  const lift = seat.y - 1.87;
  const along = (distance: number) => seat.clone().addScaledVector(across,distance);
  // Collinear control points either side of the feet keep the middle span
  // cylindrical. The outer sections curve back into the supporting bough.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.5,1.77+lift,-.12),new THREE.Vector3(-.46,1.827+lift,.016),
    along(-.075),along(-.034),seat,along(.034),along(.075),
    new THREE.Vector3(.41,1.926+lift,-.024),new THREE.Vector3(1.2,2.03+lift,-.08),
  ]);
  curve.arcLengthDivisions = 800;
  const length = curve.getLength();
  const vertices = (rows+1)*(sides+1);
  const position = new THREE.BufferAttribute(new Float32Array(3*vertices),3);
  const color = new THREE.BufferAttribute(new Float32Array(3*vertices),3);
  const uv = new THREE.BufferAttribute(new Float32Array(2*vertices),2);
  const indices = new Uint16Array(6*rows*sides);
  const center = new THREE.Vector3(), tangent = new THREE.Vector3();
  const front = new THREE.Vector3(), top = new THREE.Vector3(), point = new THREE.Vector3();
  const up = new THREE.Vector3(0,1,0);
  for (let i=0;i<=rows;i++) {
    const t = arcAt(i);
    curve.getPointAt(t,center);
    curve.getTangentAt(t,tangent);
    front.crossVectors(tangent,up).normalize();
    top.crossVectors(front,tangent);
    const outside = smoothstep(center.distanceTo(seat),.027,.045);
    for (let j=0;j<=sides;j++) {
      const index = i*(sides+1)+j;
      const u = j/sides, angle = tau*(u-.5);
      // Broad changes in section, broken longitudinal ridges, then fine
      // grain in the shared bark normal map. Darken the recessed edges.
      const twist = u + .045*(fbm2D(u,t,7,62,175,2)-.5);
      const rind = fbm2D(twist,t,22,144,872,3);
      const fissure = 1-smoothstep(Math.abs(rind-.43),.015,.113);
      const ridge = .042*Math.cos(angle*7+t*35) + .025*Math.sin(t*215+angle*3);
      const relief = Math.max(outside,smoothstep(Math.abs(angle),.87,1.48));
      const scale = 1 + relief*(.68*(.56-t) + ridge) + (.15+.85*relief)*(.098*(rind-.42)-.046*fissure);
      const r = radius*scale;
      point.copy(center).addScaledVector(top,r*Math.cos(angle)).addScaledVector(front,r*Math.sin(angle));
      position.setXYZ(index,point.x,point.y,point.z);
      const light = (.84+.48*rind)*(1-.54*fissure);
      color.setXYZ(index,light*1.04,light,light*.92);
      uv.setXY(index,u,t*12);
      if (i<rows && j<sides) {
        const next = index+sides+1;
        indices.set([index,index+1,next,next,index+1,next+1],(i*sides+j)*6);
      }
    }
  }
  const bark = new THREE.BufferGeometry();
  bark.setAttribute('position',position);
  bark.setAttribute('color',color);
  bark.setAttribute('uv',uv);
  bark.setIndex(new THREE.BufferAttribute(indices,1));
  bark.computeVertexNormals();
  const normal = bark.attributes.normal;
  // Average the duplicated normals on the UV seam underneath the branch.
  for (let i=0;i<vertices;i+=sides+1) {
    point.fromBufferAttribute(normal,i).add(top.fromBufferAttribute(normal,i+sides)).normalize();
    normal.setXYZ(i,point.x,point.y,point.z);
    normal.setXYZ(i+sides,point.x,point.y,point.z);
  }
  const surface = material.clone();
  surface.vertexColors = true;
  mesh(bark,surface).name = 'robin-perch';

  // Sample the same triangle and interpolated normal as the renderer.
  const sample = (t: number, angle: number, p: THREE.Vector3, n: THREE.Vector3) => {
    const row = rowAt(t), side = sides*(angle/tau+.5);
    const a = Math.floor(row)*(sides+1)+Math.floor(side), b = a+sides+1;
    const x = row%1, y = side%1;
    const first = x+y<1;
    const f = first ? a : b+1;
    const fw = Math.abs(1-x-y), bw = first ? x : 1-y, cw = first ? y : 1-x;
    p.fromBufferAttribute(position,f).multiplyScalar(fw)
      .addScaledVector(point.fromBufferAttribute(position,b),bw)
      .addScaledVector(point.fromBufferAttribute(position,a+1),cw);
    n.fromBufferAttribute(normal,f).multiplyScalar(fw)
      .addScaledVector(point.fromBufferAttribute(normal,b),bw)
      .addScaledVector(point.fromBufferAttribute(normal,a+1),cw).normalize();
  };
  const growth = lichenGeometry(sample,radius,length,[left,right],random);
  mesh(growth,new THREE.MeshStandardMaterial({
    roughness: .94, vertexColors: true, side: THREE.DoubleSide,
  })).name = 'foliose-lichen';
  return { curve, lift, sample };
}

// Taper the two young shoots. Each leaf has a curved petiole and a smaller
// pointed axillary bud, plus a terminal bud to close the tip of each shoot.
export function perchShoots(scene: THREE.Scene, curve: THREE.Curve<THREE.Vector3>,
  bark: THREE.Material, green: THREE.Material) {
  const count = 13, rand = seededRandom(478);
  const bud = new THREE.SphereGeometry(1,12,7);
  const position = bud.attributes.position;
  const colors = new THREE.BufferAttribute(new Float32Array(position.count*3),3);
  const russet = new THREE.Color('#754229'), tip = new THREE.Color('#a4b648'), tint = new THREE.Color();
  for (let i=0;i<position.count;i++) {
    const x = position.getX(i), z = position.getZ(i), y = (1+position.getY(i))/2;
    const scale = .5+.5*Math.cos(3*Math.atan2(z,x)+5*y);
    const r = (.28-.16*y)*(1+.28*scale);
    position.setXYZ(i,x*r,y,z*r);
    tint.copy(russet).lerp(tip,smoothstep(y+.23*scale,.45,1)).multiplyScalar(.64+.36*scale);
    colors.setXYZ(i,tint.r,tint.g,tint.b);
  }
  bud.setAttribute('color',colors);
  bud.computeVertexNormals();
  const buds = new THREE.InstancedMesh(bud,new THREE.MeshStandardMaterial({
    roughness: .65, vertexColors: true,
  }),2*(count+1));
  const up = new THREE.Vector3(0,1,0), pose = new THREE.Object3D();
  const matrix = new THREE.Matrix4(), twig: THREE.BufferGeometry[] = [];
  let index = 0;
  for (const side of [-1,1]) {
    const base = curve.getPointAt(side<0 ? .484 : .628);
    const shoot: Point[] = [base.toArray(),[side*.252,base.y+.068,-.015],[side*.341,base.y+.126,-.05]];
    const stem = new THREE.CatmullRomCurve3(shoot.map(p => new THREE.Vector3(...p)));
    twig.push(branchGeometry(shoot,.0042,.00084));
    const leaves = leafSpray(shoot,700+side,green,count,.054);
    for (let i=0;i<=count;i++) {
      const terminal = i===count;
      const t = terminal ? 1 : .17+.8*(i+.6*rand())/count;
      const node = stem.getPointAt(t);
      const direction = stem.getTangentAt(t);
      if (!terminal) {
        leaves.getMatrixAt(i,matrix);
        const reach = up.clone().transformDirection(matrix);
        const joint = node.clone().addScaledVector(reach,.009+.006*rand());
        const elbow = node.clone().lerp(joint,.5).addScaledVector(direction,.0016);
        twig.push(branchGeometry([node.toArray(),elbow.toArray(),joint.toArray()],.00073,.00036,5));
        leaves.setMatrixAt(i,matrix.setPosition(joint));
        leaves.setColorAt(i,tint.setRGB(.65+.38*rand(),.73+.31*rand(),.68+.45*rand()));
        direction.lerp(reach,.47).normalize();
      }
      pose.position.copy(node);
      pose.quaternion.setFromUnitVectors(up,direction);
      pose.scale.setScalar(terminal ? .008 : .0053+.002*rand());
      pose.updateMatrix();
      buds.setMatrixAt(index++,pose.matrix);
    }
    scene.add(leaves);
  }
  createModeling(scene).mesh(mergeGeometries(twig),bark).name = 'robin-shoots';
  buds.castShadow = buds.receiveShadow = true;
  scene.add(buds);
}

type BarkSample = (arc: number, angle: number, position: THREE.Vector3, normal: THREE.Vector3) => void;

function lichenGeometry(sample: BarkSample, radius: number, length: number, feet: THREE.Vector3[],
  random: () => number) {
  const rand = seededRandom(1532);
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uvs: number[] = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), tint = new THREE.Color();
  const sage = new THREE.Color('#849785'), ochre = new THREE.Color('#a7a060');
  const disc = new THREE.Color('#654128');
  for (let i=0;i<26;i++) {
    const t = .415+random()*.28, size = .004+random()*.005;
    const angle = .65 + .98*Math.sin(74*t) + (rand()-.5)*.54;
    sample(t,angle,p,n);
    if (feet.some(foot => foot.distanceTo(p) < .014+size)) continue;
    tint.copy(sage).lerp(ochre,rand()**2).multiplyScalar(.68+.45*rand());
    // Each lobe follows the local bark rather than a tangent plane. Positive
    // lift is measured in metres from that triangle, including in fissures.
    const vertex = (x: number, y: number, lift: number, light: number, color = tint) => {
      sample(t+x/length,angle+y/radius,p,n);
      p.addScaledVector(n,lift);
      positions.push(p.x,p.y,p.z);
      colors.push(color.r*light,color.g*light,color.b*light);
      uvs.push(x/size,y/size);
    };
    function stitch(start: number, count: number, level: number, j: number) {
      const prev = start+(level-1)*count+1;
      const a = prev+j, b = prev+(j+1)%count;
      if (!level) indices.push(start,b,a);
      else indices.push(a-count,b,a,b-count,b,a-count);
    }
    const phase = rand()*tau, lobes = 7+Math.floor(6*rand()), count = 5*lobes;
    const base = positions.length/3;
    // Anchor the centre just inside the bark, then curl the lobes away.
    vertex(0,0,-.00007,.43);
    for (let j=0;j<count;j++) {
      const theta = tau*j/count, c = Math.cos(theta), s = Math.sin(theta);
      const lobe = .5+.5*Math.sin(lobes*theta+phase+1.4*Math.sin(3*theta));
      const rim = size*(.58+.38*lobe+.16*rand()+.092*Math.cos(5*theta+phase));
      for (let k=0;k<5;k++) {
        const f = (k+1)/5;
        const r = f*lerp(size*.74,rim,f);
        const h = .00009 + f*(.00012*rand()+.00034*lobe*f);
        vertex(r*c,r*s*.82,h,(.44+.68*f)*(.63+.46*lobe+.24*rand()));
      }
    }
    // Vertices lie on five radial levels; bridge successive spokes.
    for (let j=0;j<count;j++) {
      const a = base+1+5*j, b = base+1+5*((j+1)%count);
      indices.push(base,b,a);
      for (let k=0;k<4;k++) indices.push(a+k,b+k,a+k+1,a+k+1,b+k,b+k+1);
    }
    // Tiny cup-shaped fruiting bodies with a darker recessed centre.
    for (let j=0;j<3;j++) {
      const theta = phase+2.4*j;
      const x = Math.cos(theta)*size*.32, y = Math.sin(theta)*size*.28;
      const r = .00028+.00047*rand();
      const start = positions.length/3;
      vertex(x,y,.00039,1,disc);
      for (const [level,scale] of [.66,1,1.1].entries()) {
        for (let k=0;k<9;k++) {
          const a = tau*k/9;
          vertex(x+scale*r*Math.cos(a),y+scale*r*Math.sin(a),[.00048,.00064,.00002][level],
            [1.3,1.2,.52][level],level ? tint : disc);
          stitch(start,9,level,k);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
