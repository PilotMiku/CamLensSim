import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createModeling, surfaceMaterial } from './modeling';
import { seededRandom } from './helpers';
import { createWoodSurface } from './textures';
import { addRowboat, berth, boatFocus } from './rowboat';
import { hangingLine } from './rigging';
import { LAKE } from './lake';

const length = 10.2, pitch = .17, boards = Math.round(length / pitch);
const start = new T.Vector3(5.92, LAKE.y + .49, -7.75);
const heading = .79;
const spacing = (length-.6)/5;
const pileZ = (i:number) => -.3-i*spacing;
const water = LAKE.y-start.y;
export const landingPoint = new T.Vector3(0,0,-length+pitch/2)
  .applyAxisAngle(new T.Vector3(0,1,0),heading).add(start);

export const boatPoint = boatFocus.clone().setY(water+boatFocus.y)
  .applyAxisAngle(new T.Vector3(0,1,0),heading).add(start);

// Signed clearance from the landing and berth in deck coordinates.
export function landingClearance(x: number, z: number) {
  const dx = x-start.x, dz = z-start.z;
  const across = dx*Math.cos(heading)-dz*Math.sin(heading);
  const along = -dx*Math.sin(heading)-dz*Math.cos(heading);
  const jetty = Math.max(Math.abs(across)-1,-along-.43,along-length-.2);
  const boat = Math.max(Math.abs(across-berth.x)-berth.beam/2-.05,Math.abs(along+berth.z)-berth.halfLength-.05);
  return Math.min(jetty,boat);
}

export function addLanding(scene: T.Scene, bed: (x: number, z: number) => number) {
  const group = new T.Group();
  group.name = 'lakeside-landing';
  group.position.copy(start);
  group.rotation.y = heading;
  group.updateMatrixWorld();
  scene.add(group);
  const model = createModeling(group);
  const wood = surfaceMaterial(createWoodSurface(), '#ffe1bf');
  wood.color.setRGB(1.65,2.18,2.55);
  const iron = new T.MeshStandardMaterial({color:'#716760',roughness:.47,metalness:.75});
  const rope = new T.MeshStandardMaterial({color:'#b0986a',roughness:.9});
  const pileWood=wood.clone();
  pileWood.vertexColors=true;
  const collar = new T.CylinderGeometry(.086,.086,.036,16);
  // Vary the cut across a log without allocating separate wood maps.
  const cuts = Array.from({length:5},(_,i)=>{
    const g=new RoundedBoxGeometry(1.65,.046,pitch-.006,1,.004);
    const uv=g.attributes.uv;
    for (let j=0;j<uv.count;j++) uv.setXY(j,uv.getX(j)+.19*i,uv.getY(j)*.285+.27*i);
    const deck=new T.InstancedMesh(g,wood,boards/5);
    deck.name='landing-deck';
    deck.receiveShadow=deck.castShadow=true;
    group.add(deck);
    return deck;
  });
  const nails = new T.InstancedMesh(new T.CylinderGeometry(.006,.006,.003,6),iron,2*boards);
  const rand = seededRandom(1086), matrix = new T.Matrix4(), tint = new T.Color();
  for (let i=0;i<boards;i++) {
    const z = -(i+.5)*pitch;
    const deck=cuts[i%cuts.length], index=Math.floor(i/cuts.length);
    deck.setMatrixAt(index,matrix.makeRotationY(rand()<.5 ? 0 : Math.PI).setPosition(.012*(rand()-.5),-.023,z));
    deck.setColorAt(index,tint.setScalar(.64+rand()*.42));
    for (const [j,x] of [-.64,.64].entries()) nails.setMatrixAt(i*2+j,matrix.makeTranslation(x,0,z));
  }
  nails.castShadow = nails.receiveShadow = true;
  group.add(nails);
  for (const x of [-.64,0,.64]) model.box(wood,[x,-.132,-length/2],[.095,.172,length],.004);
  // Cross members carry the joists. Each pile extends below the actual bed.
  for (let i=0;i<6;i++) {
    const z = pileZ(i);
    model.box(wood,[0,-.288,z],[1.68,.14,.112],.005);
    for (const side of [-1,1]) {
      const x = side*.903;
      const point = group.localToWorld(new T.Vector3(x,0,z));
      const foot = bed(point.x,point.z)-start.y-.68;
      const top = side===1 ? .91 : .24;
      const post = new T.CylinderGeometry(.083,.094,top-foot,24,24);
      const {position,uv} = post.attributes;
      const shade = new Float32Array(position.count*3);
      for (let j=0;j<position.count;j++) {
        const h = position.getY(j)+(top+foot)/2;
        const darken = .37+.63*T.MathUtils.smoothstep(h+.014*Math.sin(uv.getX(j)*17),water-.02,water+.14);
        tint.setScalar(darken).toArray(shade,j*3);
        if (j<25*25) uv.setXY(j,h*.77+i*.351+side*.18,uv.getX(j));
      }
      post.setAttribute('color',new T.BufferAttribute(shade,3));
      const pile = model.mesh(post,pileWood,[x,(top+foot)/2,z]);
      pile.name = 'landing-pile';
      model.mesh(collar,iron,[x,top-.046,z]);
      const bolt = new T.CylinderGeometry(.02,.02,.024,6).rotateZ(Math.PI/2);
      model.mesh(bolt,iron,[x+.092*side,-.288,z]);
      if (side===1) {
        model.mesh(new T.CylinderGeometry(.088,.088,.062,24),iron,[x,.79,z]);
        for (const d of [-1,1]) {
          if ((i===0 && d>0) || (i===5 && d<0)) continue;
          model.mesh(new T.TorusGeometry(.027,.006,8,24),iron,[x,.79,z+d*.084]);
        }
        if (i>0) {
          const cable = model.mesh(hangingLine([x,.79,z+.08],[x,.79,z+spacing-.08],.92,.017),rope);
          cable.name = 'landing-rope';
        }
      }
    }
  }
  addRowboat(group,water,[[-.903,.1,pileZ(4)],[-.903,.125,pileZ(5)]],wood,rope);
  // Tangent semicircles keep the lower rails vertical at every rung.
  const hoop = new T.CurvePath<T.Vector3>();
  const v=(y:number,z:number)=>new T.Vector3(0,y,z-length);
  hoop.add(new T.LineCurve3(v(0,.3),v(.30,.3)));
  for(let i=0;i<2;i++) {
    const s=i===0?1:-1;
    const side=v(.30,.11+.19*s), apex=v(.49,.11), a=v(.405,.11+.19*s), b=v(.49,.11+.105*s);
    hoop.add(i===0 ? new T.CubicBezierCurve3(side,a,b,apex) : new T.CubicBezierCurve3(apex,b,a,side));
  }
  hoop.add(new T.LineCurve3(v(.30,-.08),v(-1.22,-.08)));
  const rail = new T.TubeGeometry(hoop,72,.022,16);
  for (const x of [-.27,.27]) {
    model.mesh(rail,iron,[x,0,0]).name='landing-ladder';
    model.mesh(new T.CylinderGeometry(.052,.057,.014,24),iron,[x,.007,-length+.3]);
    for (let i=0;i<4;i++) {
      const y=-.18-.29*i;
      model.mesh(new T.CylinderGeometry(.027,.027,.058,16),iron,[x,y,-length-.08]);
    }
  }
  for (let i=0;i<4;i++) model.box(wood,[0,-.18-.29*i,-length-.08],[.50,.038,.096],.006);
}
