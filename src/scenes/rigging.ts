import * as T from 'three';
import type { Point } from './modeling';

/** Static line under its own weight. Curvature is horizontal span divided
 * by the catenary parameter a. The shift satisfies both end heights. */
export function hangingLine(from: Point, to: Point, curvature: number, radius: number) {
  const start = new T.Vector3(...from), end = new T.Vector3(...to);
  const span = Math.hypot(end.x-start.x,end.z-start.z);
  const a = span/curvature, k = curvature/2;
  const shift = Math.asinh((end.y-start.y)/(2*a*Math.sinh(k)));
  const path = new T.CatmullRomCurve3(Array.from({length:25},(_,i)=>{
    const t = i/24;
    const p = start.clone().lerp(end,t);
    p.y = start.y + a*(Math.cosh(shift-k+curvature*t)-Math.cosh(shift-k));
    return p;
  }));
  // Twist all three strands within one tube to avoid intersecting cylinders.
  const turns = path.getLength()/(radius*9);
  const segments = Math.ceil(turns*10);
  const g = new T.TubeGeometry(path,segments,radius,15);
  const {position,normal,uv} = g.attributes;
  for (let i=0;i<position.count;i++) {
    const phase = 6*Math.PI*(uv.getY(i)-turns*uv.getX(i));
    const offset = radius*(.085*Math.cos(phase)-.025*Math.cos(2*phase));
    position.setXYZ(i,position.getX(i)+offset*normal.getX(i),
      position.getY(i)+offset*normal.getY(i),position.getZ(i)+offset*normal.getZ(i));
  }
  g.computeVertexNormals();
  return g;
}
