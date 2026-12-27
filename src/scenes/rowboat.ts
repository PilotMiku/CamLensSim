import * as T from 'three';
import { hangingLine } from './rigging';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createModeling, type Point } from './modeling';

// Landing coordinates. The hull is lofted about its design waterline.
export const berth = { x: -1.86, z: -10.52, halfLength: 1.86, beam: 1.48, massKg: 155 };
const L = berth.halfLength;
const mix = T.MathUtils.lerp;
const stations = 56;

// t = -1 transom to +1 stem. q is proportional to the square root of
// height above the keel, so the bottom turns smoothly into the bilges.
const keel = (t: number) => -.104 + .072*t*t;
const sheer = (t: number) => .364 + (.115 + .04*t)*t*t;
const breadth = (t: number) => .732*(1 - t*(.105 + t*(.697 + .183*t)));
const width = (t: number, q: number) => breadth(t)*q*(1.76 - .76*q);
const atHeight = (t: number,y: number) => Math.sqrt((y-keel(t))/(sheer(t)-keel(t)));
const sole = .038;
const waterline=keel(0)+draftForMass(berth.massKg);

// A point on the top of the near gunwale, ahead of the oarlock.
export const boatFocus = new T.Vector3(berth.x-breadth(.25),sheer(.25)+.017-waterline,berth.z-.25*L);

// Static equilibrium in fresh water, assuming even trim. Integrate the
// parabolic half-breadths analytically over depth, then along the keel.
export function displacedKg(draft: number) {
  let area = 0;
  for (let i=0;i<stations;i++) {
    const t=(2*i+1)/stations-1;
    const depth=Math.max(0,draft+keel(0)-keel(t));
    const q=Math.sqrt(depth/(sheer(t)-keel(t)));
    area+=breadth(t)*depth*q*(4*1.76/3-.76*q);
  }
  return 1000*area*2*L/stations;
}

export function draftForMass(massKg: number) {
  let lo=0, hi=sole-keel(0);
  if (!(massKg>0 && massKg<displacedKg(hi))) throw new RangeError('Load outside dry-sole range');
  for (let i=0;i<18;i++) {
    const mid=(lo+hi)/2;
    if (displacedKg(mid)<massKg) lo=mid;
    else hi=mid;
  }
  return (lo+hi)/2;
}

/** Separate strips keep a sharp normal break at the lap of each plank.
 * Batch strips per finish. The U direction follows the timber grain. */
function surface() {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [], colors: number[] = [];
  function strip(n: number,m: number,point: (u:number,v:number)=>Point,
    color: T.Color, reverse=false, length=2, rise=.18) {
    const start = positions.length/3;
    for (let i=0;i<=n;i++) {
      for (let j=0;j<=m;j++) {
        const p = point(i/n,j/m);
        positions.push(...p);
        uv.push(i*length/n,j*rise/m+start*.0031);
        colors.push(color.r,color.g,color.b);
        if (i===n || j===m) continue;
        const a = start+i*(m+1)+j, b=a+m+1;
        if (reverse) indices.push(a,a+1,b,b,a+1,b+1);
        else indices.push(a,b,a+1,b,b+1,a+1);
      }
    }
  }
  function finish() {
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  return {strip,finish};
}

function hull(model: ReturnType<typeof createModeling>, wood: T.MeshStandardMaterial) {
  const skin=surface(), lining=surface(), rail=surface(), floor=surface();
  const green=new T.Color('#17625c'), cream=new T.Color('#f5e4bd'), gold=new T.Color('#ddab52');
  const oak = new T.Color('#ffffff'), cedar = new T.Color('#dabb92');
  const lands = [0,.15,.316,.48,.63,.77,.895,1];
  for (const s of [-1,1]) {
    for (let i=1;i<lands.length;i++) {
      const low=lands[i-1], high=lands[i];
      const plank = (u:number,v:number):Point => {
        const t=u*2-1, q=mix(low,high,v);
        const lap = i===1 ? 0 : .009*(1-v);
        return [s*(width(t,q)+lap),mix(keel(t),sheer(t),q*q),-t*L];
      };
      const paint = i<3 ? new T.Color('#473836') : green.clone().multiplyScalar(1+(i%3)*.055);
      if (i===lands.length-1) {
        // Two narrow painted bands follow the sheer, including the rising bow.
        for (const [a,b,c] of [[0,.09,green],[.09,.145,gold],[.145,.32,green],
          [.32,.74,cream],[.74,1,green]] as const) {
          skin.strip(stations,1,(u,v)=>plank(u,mix(a,b,v)),c,s<0);
        }
      } else skin.strip(stations,4,plank,paint,s<0);
      if (i>1) skin.strip(stations,1,(u,v)=>{
        const [x,y,z]=plank(u,0);
        return [x-s*.009*(1-v),y,z];
      },paint,s<0);
    }
    lining.strip(stations,15,(u,v)=>{
      const t=2*u-1, q=mix(atHeight(t,sole-.016),1,v);
      return [s*Math.max(.003,width(t,q)-.018),mix(keel(t),sheer(t),q*q),-L*t];
    },cedar,s>0,2,.8);
    // Bent frames follow the inner skin. Their feet meet the sole.
    for (let i=-7;i<=7;i++) {
      const frame = (u:number,v:number,offset:number):Point => {
        const t=(i*.225+(u-.5)*.034)/L;
        const q=mix(atHeight(t,sole),.984,v);
        return [s*(width(t,q)-offset),mix(keel(t),sheer(t),q*q),-L*t];
      };
      lining.strip(1,10,(u,v)=>frame(u,v,.04),oak,s>0,.05,1);
      for (const edge of [0,1]) lining.strip(1,10,(u,v)=>frame(edge,v,mix(.04,.016,u)),oak,(edge===1)===(s>0),.03,.8);
    }
    // Rail with eased outer corners and a return under the inwale.
    const section = [[-.052,-.022],[.021,-.022],[.027,-.016],[.027,.011],
      [.021,.017],[-.046,.017],[-.052,.011],[-.052,-.022]];
    for (let i=1;i<section.length;i++) rail.strip(stations,1,(u,v)=>{
      const t=2*u-1, [x,y]=section[i-1+v];
      return [s*(breadth(t)+x),sheer(t)+y,-L*t];
    },oak,s<0);
  }
  // A continuous raised sole keeps the planar lake below the dry interior.
  floor.strip(stations,1,(u,v)=>{
    const t=2*u-1;
    return [(1-2*v)*Math.max(.005,width(t,atHeight(t,sole))-.014),sole,-t*L];
  },cedar,false,2,1.2);
  for (const end of [-1,1]) {
    // Outer and inner faces of the transom and stem.
    for (const inset of [0,.022]) {
      const t=end*(1-inset/L);
      lining.strip(2,22,(u,v)=>{
        const q=mix(inset ? atHeight(t,sole) : .002,1,v);
        return [(2*u-1)*Math.max(.002,width(t,q)-(inset ? .016 : 0)),mix(keel(t),sheer(t),q*q),-t*L];
      },oak,(end>0)!==(inset>0),.65,.67);
    }
  }
  const enamel = new T.MeshStandardMaterial({vertexColors:true,roughness:.36});
  const varnish = wood.clone();
  varnish.vertexColors=true;
  model.mesh(skin.finish(),enamel).name='rowboat-planking';
  model.mesh(lining.finish(),varnish).name='rowboat-frames';
  model.mesh(rail.finish(),varnish).name='rowboat-gunwales';
  model.mesh(floor.finish(),varnish).name='rowboat-sole';
}

// Top and bottom of the spoon share a curved centreline. Taper the loom
// into the blade, keeping both supports on the cylindrical section.
function oar() {
  const shape=surface();
  const profile = new T.CatmullRomCurve3([
    [-1.32,.012,.012],[-1.313,.016,.016],[-1.19,.016,.016],[-1.14,.022,.022],[-1.04,.022,.022],
    [-.60,.022,.022],[-.43,.022,.022],[.29,.022,.022],[.46,.022,.022],[.53,.022,.022],[.63,.027,.018],[.8,.063,.011],[1.08,.076,.006],[1.22,.071,.0045],
    [1.25,.058,.004],[1.263,.028,.0035],[1.265,.003,.002],
  ].map(v=>new T.Vector3(...v)));
  const color=new T.Color('#ffffff');
  shape.strip(136,20,(u,v)=>{
    const p=profile.getPoint(u), angle=v*2*Math.PI;
    const f=T.MathUtils.smoothstep(p.x,.56,1.27);
    return [p.y*Math.cos(angle),p.z*Math.sin(angle)+f*(.048*f-.012*Math.sin(angle)**2),p.x];
  },color,true,1.5,.24);
  return shape.finish();
}

function fittings(boat:T.Group, wood:T.MeshStandardMaterial, metal:T.Material) {
  const model=createModeling(boat);
  const boards:T.BufferGeometry[]=[];
  function timber(x:number,y:number,z:number,w:number,h:number,d:number) {
    const g=new RoundedBoxGeometry(w,h,d,1,.004);
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      const u=uv.getX(i),v=uv.getY(i);
      uv.setXY(i,(w>d ? u*w : v*d)*.63,(w>d ? v*d : u*w)*1.7+boards.length*.176);
    }
    boards.push(g.translate(x,y,z));
  }
  // Grating boards end before the sides turn in at the bow.
  for (let i=-4;i<=4;i++) {
    const x=i*.098, extent=Math.abs(x)+.065;
    const stop=(sign:number)=>{
      let t=0;
      while(t<.96 && width(sign*t,atHeight(sign*t,sole))>extent) t+=.01;
      return t*sign*L;
    };
    const front=stop(1), aft=stop(-1);
    timber(x,sole+.009,-(front+aft)/2,.091,.018,front-aft);
  }
  const seat=.265;
  for (const z of [-.51,.375,1.48]) {
    // Scribe the board ends to the hull. Straight rectangular thwarts
    // would protrude through the inclined planking near the stern.
    const g=new RoundedBoxGeometry(2,.034,.254,2,.006);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const t=-(z+p.getZ(i))/L, y=seat-.017+p.getY(i);
      const half=width(t,atHeight(t,y))-.016;
      p.setX(i,Math.sign(p.getX(i))*(half-1+Math.abs(p.getX(i))));
    }
    g.computeVertexNormals();
    model.mesh(g,wood,[0,seat-.017,z]).name='rowboat-thwart';
    for (const s of [-1,1]) {
      timber(s*.174,(seat-.034+sole+.018)/2,z,.04,seat-.034-sole-.018,.073);
      const x=width(-z/L,atHeight(-z/L,seat))-.086;
      for (const dz of [-.066,.066]) {
        model.mesh(new T.CylinderGeometry(.006,.006,.003,10),metal,[s*x,seat,z+dz]);
      }
    }
  }
  timber(0,sheer(-1),L-.008,.901,.034,.066);
  timber(0,(sheer(1)+keel(1))/2,-L,.059,sheer(1)-keel(1)+.05,.048);
  const breasthook = surface();
  breasthook.strip(12,1,(u,v)=>{
    const t=.81+.18*u;
    return [(1-2*v)*breadth(t),sheer(t),-t*L];
  },new T.Color('#ffffff'));
  model.mesh(breasthook.finish(),wood);
  model.mesh(mergeGeometries(boards,false)!,wood).name='rowboat-grating';
  boards.forEach(g=>g.dispose());
  const ash=wood.clone();
  ash.color.setRGB(6.8,6.1,4.7);
  const paddle=oar();
  const leather=new T.MeshStandardMaterial({color:'#6a3722',roughness:.61});
  for (const s of [-1,1]) {
    const x=s*.181;
    model.mesh(paddle,ash,[x,seat+.022,0]).name='rowboat-oar';
    model.mesh(new T.CylinderGeometry(.024,.024,.21,20).rotateX(Math.PI/2),leather,[x,seat+.022,-.855]);
    for(const z of [-.96,-.75]) {
      model.mesh(new T.CylinderGeometry(.026,.026,.012,20).rotateX(Math.PI/2),metal,[x,seat+.022,z]);
    }
    const lock=s*(breadth(0)-.01),y=sheer(0)+.068;
    model.mesh(new T.CylinderGeometry(.017,.017,.048,16),metal,[lock,y-.032,0]);
    model.tube(metal,[[lock,y+.047,-.044],[lock,y,-.039],[lock,y-.015,0],
      [lock,y,.039],[lock,y+.047,.044]],.007,20);
  }
}

/** Bow and stern warps lead to separate piles. Points on deck and on the
 * boat use the same coordinates as the timber and the curved gunwales. */
export function addRowboat(group:T.Group, water:number, piles:Point[],
  timber:T.MeshStandardMaterial, rope:T.Material) {
  const boat = new T.Group();
  boat.name='moored-rowboat';
  boat.position.set(berth.x,water-waterline,berth.z);
  group.add(boat);
  const wood = timber.clone();
  wood.color.setRGB(4.4,3.45,2.63);
  wood.roughness=.53;
  const brass=new T.MeshStandardMaterial({color:'#cc9254',metalness:.68,roughness:.36});
  const model=createModeling(boat);
  hull(model,wood);
  fittings(boat,wood,brass);
  // Pivot plates and a lifting eye on the transom.
  for(const h of [.12,.33]) {
    model.box(brass,[0,h,L+.004],[.117,.029,.009],.002);
    model.mesh(new T.CylinderGeometry(.014,.014,.046,16),brass,[0,h,L+.019]);
    for(const s of [-1,1]) model.mesh(new T.CylinderGeometry(.006,.006,.005,8).rotateX(Math.PI/2),
      brass,[s*.044,h,L+.009]);
  }
  model.mesh(new T.TorusGeometry(.03,.006,8,24).rotateY(Math.PI/2),brass,[0,sheer(1)-.084,-L-.045]);
  for(const [i,t] of [-.81,.625].entries()) {
    const x=breadth(t)-.006,y=sheer(t)+.017,z=-L*t;
    const cleat = new T.Group();
    cleat.position.set(x,y,z);
    // Tangent of the narrowing gunwale, also at the stern.
    const slope=(breadth(t-.001)-breadth(t+.001))/(.002*L);
    const incline=(sheer(t-.001)-sheer(t+.001))/(.002*L);
    cleat.rotation.set(-Math.atan(incline/Math.hypot(1,slope)),Math.atan(slope),0,'YXZ');
    boat.add(cleat);
    const block=createModeling(cleat);
    block.box(brass,[0,.004,0],[.046,.012,.148],.003);
    for(const side of [-1,1]) block.mesh(new T.CylinderGeometry(.011,.012,.035,12),brass,[0,.026,.03*side]);
    block.tube(brass,[[0,.055,-.087],[0,.045,-.05],[0,.045,.05],[0,.055,.087]],.01,12);
    block.mesh(new T.TorusGeometry(.044,.008,8,24).rotateX(Math.PI/2),rope,[0,.026,0]).scale.x=.55;
    const start=new T.Vector3(.024,.026,0).applyEuler(cleat.rotation).add(cleat.position);
    const [px,py,pz]=piles[i];
    const end:Point=[px-berth.x,py-boat.position.y,pz-berth.z];
    for(const rise of [0,.017]) {
      model.mesh(new T.TorusGeometry(.094,.008,8,32).rotateX(Math.PI/2),rope,[end[0],end[1]+rise,end[2]]);
    }
    end[0]-=.094;
    model.mesh(hangingLine(start.toArray(),end,.34,.008),rope).name='mooring-line';
  }
}
