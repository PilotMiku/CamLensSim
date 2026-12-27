import * as T from 'three';
import { ceramicGeometry, createModeling, leafGeometry } from './modeling';
import { createSurface, fbm2D } from './textures';

/** Press shallow ribs into both sides of the wall. Transform the lathe normals
 * with the radial displacement so the UV seam stays smooth in reflections. */
function flutedWall(wall: T.BufferGeometry, low: number, high: number, depth: number, ribs: number) {
  const { position, normal, uv } = wall.attributes;
  const n = new T.Vector3();
  for (let i=0;i<position.count;i++) {
    const t = (position.getY(i)-low)/(high-low);
    if (t <= 0 || t >= 1) continue;
    const x = position.getX(i), z = position.getZ(i), r = Math.hypot(x,z);
    if (r < 1e-6) continue;
    const phase = ribs*2*Math.PI*uv.getX(i);
    const amplitude = depth*Math.sin(Math.PI*t)**2;
    const radius = r+amplitude*Math.cos(phase);
    const slope = depth*Math.PI*Math.sin(2*Math.PI*t)*Math.cos(phase)/(high-low);
    const radial = (normal.getX(i)*x + normal.getZ(i)*z)/r;
    const tangential = radial*ribs*amplitude*Math.sin(phase)/radius;
    n.set((radial*x+tangential*z)/r,normal.getY(i)-radial*slope,(radial*z-tangential*x)/r).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
    position.setXYZ(i,radius*x/r,position.getY(i),radius*z/r);
  }
  return wall;
}

/** Blend the duplicate UV seam after reshaping a tube or sphere. */
function smoothSeam(geometry: T.BufferGeometry, segments: number) {
  geometry.computeVertexNormals();
  const { normal } = geometry.attributes, a = new T.Vector3(), b = new T.Vector3();
  for (let i=0;i<normal.count;i+=segments+1) {
    a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,i+segments)).normalize();
    normal.setXYZ(i,a.x,a.y,a.z);
    normal.setXYZ(i+segments,a.x,a.y,a.z);
  }
}

function cupHandle() {
  // Oval pulled strap. Both end rings terminate within the porcelain wall.
  const path = new T.CatmullRomCurve3([
    [.0408,.059],[.047,.059],[.060,.061],[.068,.055],[.067,.042],
    [.059,.031],[.047,.021],[.040,.0175],[.0346,.0175],
  ].map(([x,y])=>new T.Vector3(x,y,0)));
  const sides = 20;
  const strap = new T.TubeGeometry(path,64,1,sides,false);
  const { position, uv } = strap.attributes;
  const center = new T.Vector3();
  for (let i=0;i<position.count;i+=sides+1) {
    const t = uv.getX(i);
    path.getPointAt(t,center);
    const flare = Math.exp(-((Math.min(t,1-t)/.102)**2));
    const thickness = .00265+.00145*flare, width = .00435+.002*flare;
    for (let j=i;j<=i+sides;j++) {
      position.setXYZ(j,center.x+thickness*(position.getX(j)-center.x),
        center.y+thickness*(position.getY(j)-center.y),width*position.getZ(j));
    }
  }
  smoothSeam(strap,sides);
  return strap;
}

/** One closed shell from the tip to the heel. The spline stores half-width,
 * underside height and longitudinal position, all in metres. */
function teaspoonGeometry() {
  const profile = new T.CatmullRomCurve3([
    [0,.0065,.022],[.004,.00595,.0213],[.010,.00325,.016],[.014,.0008,.008],
    [.015,0,0],[.014,.0007,-.008],[.009,.0038,-.017],[.005,.00595,-.022],
    [.0032,.0068,-.028],[.0029,.0068,-.038],[.0033,.0047,-.068],
    [.0047,.0015,-.099],[.006,.0001,-.116],[.0062,0,-.122],[.006,0,-.128],
    [.0044,.0002,-.132],[.002,.0007,-.1337],[0,.001,-.134],
  ].map(([x,y,z])=>new T.Vector3(x,y,z)));
  const sides = 40, rows = (profile.points.length-1)*5;
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let row=0;row<=rows;row++) {
    const {x: width, y, z} = profile.getPoint(row/rows);
    const base = Math.max(0,y);
    // Lift the edges to form the dish, blending into a solid oval grip.
    const lift = z > -.03 ? Math.max(0,.0065-base) : 0;
    const thickness = (.00052+.00048*T.MathUtils.smoothstep(-z,.015,.047))
      *Math.sin(Math.PI/2*Math.min(1,row/5,(rows-row)/5));
    const offset = positions.length/3;
    for (let j=0;j<sides;j++) {
      const phi = 2*Math.PI*j/sides, u = Math.cos(phi);
      if (j === 0 || (row > 0 && row < rows)) {
        positions.push(width*u,base+lift*u*u+thickness*(1+Math.sin(phi)),z);
        uv.push(.5+width*u/.030,(.022-z)/.156);
      }
      const next = (j+1)%sides;
      if (row === 0) indices.push(0,1+j,1+next);
      else if (row === rows-1) indices.push(offset+j,offset+sides,offset+next);
      else if (row < rows) {
        indices.push(offset+j,offset+sides+j,offset+next,offset+sides+j,offset+sides+next,offset+next);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** All dimensions are metres. The local origin is the saucer's foot. */
export function addTeaService(scene: T.Scene, surfaceY: number, tableY: number, porcelain: T.Material,
  glaze: T.Material, brass: T.Material) {
  const service = new T.Group();
  service.position.set(-.08,surfaceY,.47);
  scene.add(service);
  const {mesh} = createModeling(service);
  const saucer = ceramicGeometry([[0,.002],[.027,.002],[.029,.0016],[.030,0],[.035,0],
    [.036,.0025],[.041,.004],[.062,.010],[.073,.0155],[.076,.018],[.076,.0195],
    [.0745,.0205],[.072,.020],[.067,.017],[.048,.0106],[.036,.009],[.033,.008],[0,.008]]);
  mesh(saucer,porcelain).name = 'tea-saucer';
  const cup = ceramicGeometry([[0,.003],[.020,.003],[.022,.0025],[.023,0],[.028,0],
    [.029,.003],[.029,.005],[.032,.008],[.0365,.016],[.0398,.028],[.041,.041],
    [.0418,.052],[.0426,.064],[.043,.067],[.0438,.0705],[.0435,.0718],[.0422,.0725],
    [.041,.072],[.040,.067],[.039,.052],[.037,.041],[.0355,.028],[.032,.016],
    [.029,.0125],[.024,.010],[0,.010]],144,.00007);
  mesh(flutedWall(cup,.012,.052,.00036,18),glaze,[0,.008,0]).name = 'tea-cup';
  mesh(cupHandle(),glaze,[0,.008,0]).name = 'tea-handle';
  for (const [r,y] of [[.043,.075],[.0745,.0205],[.0426,.072]]) {
    mesh(new T.TorusGeometry(r,.00033,8,144).rotateX(Math.PI/2),brass,[0,y,0]);
  }
  // Continue the same ribs through the wetted wall. A short capillary rise
  // joins the wall to the still, level free surface below the lip.
  const liquid = ceramicGeometry([[0,.0101],[.0239,.0101],[.0289,.0126],[.0319,.0161],
    [.0354,.028],[.0369,.041],[.0389,.052],[.03925,.058],[.03948,.0615],
    [.03946,.062],[.0389,.0608],[.037,.0603],[0,.0603]],144,.000055);
  mesh(flutedWall(liquid,.012,.052,.00036,18),new T.MeshPhysicalMaterial({
    color: '#81471d', roughness: .065, transmission: .78, thickness: .048,
    ior: 1.34, attenuationColor: new T.Color('#bc5c1c'), attenuationDistance:.028,
  }),[0,.008,0]).name = 'tea-infusion';
  const spoon = createModeling(scene).mesh(teaspoonGeometry(),brass,[.222,tableY,.52]);
  spoon.name = 'tea-spoon';
  spoon.rotation.y = .98;
  return service;
}

const stemOffset = .068, appleBase = .857;

/** Shared orchard apple with a recessed stem socket and a five-lobed base. */
function appleGeometry() {
  const sides = 64, rows = 48;
  const geometry = new T.SphereGeometry(1,sides,rows);
  const { position: p, normal } = geometry.attributes;
  const tint = new Float32Array(3*p.count);
  for (let i=0;i<p.count;i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x,z), phase = Math.atan2(z,x);
    const lobe = Math.cos(5*phase+.36*y);
    const width = 1+.105*y+.031*lobe*(1-r*.62)+.019*z;
    const dimple = Math.exp(-((r/(y>0 ? .34 : .28))**2));
    const height = .945-(y>0 ? .324 : .246)*dimple + (y>0 ? .021 : .039)*lobe*(1-dimple);
    // Let the fruit lean as it grows, with five small, coplanar pads below.
    const lean = stemOffset*(2*T.MathUtils.smoothstep(y,-.76,.6)-1);
    p.setXYZ(i,x*width+lean,Math.max(-appleBase,y*height),z*width);
    const blush = T.MathUtils.smoothstep(x-.45*y,-.75,.96);
    tint.set([1-.38*dimple, .58+.79*blush+.2*dimple, .71+.19*blush-.34*dimple],3*i);
  }
  geometry.setAttribute('color',new T.BufferAttribute(tint,3));
  smoothSeam(geometry,sides);
  for (let j=0;j<=sides;j++) {
    normal.setXYZ(j,0,1,0);
    normal.setXYZ(p.count-1-j,0,-1,0);
  }
  return geometry;
}

/** A tapered apple stalk with a flared, cut end. Dimensions here are relative
 * to fruit radius because the stalk and leaf inherit the apple's scale. */
function appleStalk() {
  const stalk = ceramicGeometry([[0,.57],[.052,.57],[.047,.68],[.034,.82],
    [.031,1.05],[.038,1.125],[.034,1.14],[0,1.14]],12,.002);
  const { position: p, normal } = stalk.attributes;
  const n = new T.Vector3();
  for (let i=0;i<p.count;i++) {
    const t = (p.getY(i)-.57)/.57;
    p.setXYZ(i,p.getX(i)+.115*t*t,p.getY(i),p.getZ(i)+.04*t*t);
    n.fromBufferAttribute(normal,i);
    n.y -= (.23*n.x+.08*n.z)*t/.57;
    n.normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  return stalk;
}

/** Raster-only visibility. Integrate the projected solid angle of each fruit
 * over the dish in polar coordinates. The tracer computes its own occlusion. */
function orchardAO(bowl: T.BufferGeometry, fruit: T.BufferGeometry,
  apples: {radius:number; aspect:number; x:number; z:number}[]) {
  const width = 256, rows = 144, height = rows+1;
  const data = new Uint8Array(width*height);
  for (let i=0;i<width;i++) {
    const angle = 2*Math.PI*(i+.5)/width;
    for (let j=0;j<rows;j++) {
      const r = (j+.5)*.001, x = r*Math.sin(angle), z = r*Math.cos(angle);
      let light = 1;
      for (const apple of apples) {
        const h = appleBase*apple.aspect*apple.radius;
        const d2 = (apple.x-x)**2+(apple.z-z)**2;
        const blocked = h*apple.radius**2/(d2+h*h)**1.5;
        const fade = T.MathUtils.smoothstep(d2/apple.radius**2,1.2,3.24);
        light *= 1-Math.min(.98,blocked)*(1-fade);
      }
      data[j*width+i] = Math.round(255*light);
    }
    // Reserve one linear ramp for the fruit's downward-facing surfaces.
    data[rows*width+i] = i;
  }
  const {position:p,normal:n,uv} = bowl.attributes;
  const dishUV = uv.clone();
  for (let i=0;i<p.count;i++) {
    const r = Math.hypot(p.getX(i),p.getZ(i));
    dishUV.setY(i,(n.getY(i)>0 ? r*1000 : rows-.5)/height);
  }
  bowl.setAttribute('uv1',dishUV);
  const {position,normal} = fruit.attributes, appleUV = fruit.attributes.uv.clone();
  for (let i=0;i<position.count;i++) {
    const near = 1-T.MathUtils.smoothstep(position.getY(i),-appleBase,.05);
    const light = 1-.45*near*(1-normal.getY(i));
    appleUV.setXY(i,(.5+light*(width-1))/width,(rows+.5)/height);
  }
  fruit.setAttribute('uv1',appleUV);
  const map = new T.DataTexture(data,width,height,T.RedFormat);
  map.channel = 1;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.wrapS = T.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

export function addFruitBowl(scene: T.Scene, surfaceY: number, brass: T.Material,
  twig: T.Material, green: T.Material) {
  const group = new T.Group();
  group.name = 'orchard-bowl';
  group.position.set(.448,surfaceY,.353);
  scene.add(group);
  const {mesh} = createModeling(group);
  // A flat shelf under the apples, a turned foot and an integral rolled rim.
  const bowl = ceramicGeometry([[0,.004],[.052,.004],[.055,.003],[.056,0],[.062,0],
    [.063,.0035],[.067,.005],[.082,.007],[.093,.009],[.102,.012],[.111,.0165],
    [.12,.023],[.128,.030],[.134,.0375],[.136,.039],[.1385,.0395],[.1395,.0415],
    [.1385,.0435],[.1365,.044],[.1345,.043],[.132,.039],[.125,.0315],[.118,.026],
    [.11,.021],[.102,.017],[.094,.0145],[.084,.013],[0,.013]],192,.0001);
  flutedWall(bowl,.013,.039,.00125,24);
  const skin = createSurface({
    size:256,normalStrength:1.7,
    height:(u,v)=> .8*fbm2D(u,v,91,86,623,2)+.2*fbm2D(u,v,25,29,478,2),
    color:(u,v,h)=>{
      const streak = fbm2D(u+.011*Math.sin(2*Math.PI*v),v,54,5,37,3);
      const spot = T.MathUtils.smoothstep(h,.76,.87);
      return [.76+.22*streak+.1*spot,.48+.49*streak+.4*spot,.37+.43*streak+.5*spot];
    },
    roughness:(_u,_v,h)=>.56+.38*h,
  });
  const fruit = appleGeometry(), leaf = leafGeometry(15), stalk = appleStalk();
  fruit.computeBoundingBox();
  // Keep the footprints inside the shelf while varying size and orientation.
  const apples = [
    { colour:'#cc3616', radius:.037,  aspect:1,    x:.056,  z:.019,  yaw:.33 },
    { colour:'#fcb337', radius:.0385, aspect:.96,  x:-.021, z:.058,  yaw:1.44 },
    { colour:'#a12a16', radius:.039,  aspect:1.07, x:-.055, z:-.020, yaw:3.62 },
    { colour:'#e4681d', radius:.036,  aspect:1.02, x:.018,  z:-.054, yaw:5.32 },
  ];
  const aoMap = orchardAO(bowl,fruit,apples);
  const dish = brass.clone();
  if (dish instanceof T.MeshStandardMaterial) dish.aoMap = aoMap;
  mesh(bowl,dish).name = 'spun-brass-bowl';
  for (const [i,{colour,radius,aspect,x,z,yaw}] of apples.entries()) {
    const apple = mesh(fruit,new T.MeshPhysicalMaterial({
      ...skin,aoMap,color:colour,roughness:.54,clearcoat:.19,clearcoatRoughness:.34,
      normalScale:new T.Vector2(.13,.13),vertexColors:true,
    }));
    apple.name = 'orchard-apple';
    apple.scale.set(radius,radius*aspect,radius);
    apple.rotation.y = yaw;
    const bottom = fruit.boundingBox!.min.y*apple.scale.y;
    apple.position.set(x,.013-bottom,z);
    const detail = createModeling(apple);
    detail.mesh(stalk,twig,[stemOffset,0,0]).name = 'apple-stalk';
    if (i%2 === 0) {
      const blade = detail.mesh(leaf,green,[stemOffset+.072,1.02,.025]);
      blade.name = 'apple-leaf';
      blade.rotation.set(.45,i,-1.09);
      blade.scale.set(.78,1.13,.85);
    }
  }
  return bowl;
}
