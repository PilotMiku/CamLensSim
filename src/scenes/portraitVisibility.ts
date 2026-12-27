import { Vector3 } from 'three';

export interface Buffers { xyz: Float32Array; normals: Float32Array; triangles: Uint32Array }

// Project the posed surface from a Fibonacci sphere of directions. Integrate
// near-field visibility with cosine weights. Unlike a screen-space pass this
// remains fixed as the photographer moves or changes the lens.
export function visibility({ xyz, normals, triangles }: Buffers) {
  const count = xyz.length / 3;
  const size = 512, samples = 20;
  // Preserve the usual texel size, but fit wide dresses and flying ribbons.
  // An off-grid projection used to wrap x into the next row or read an
  // undefined depth, spreading NaN through the connected colour field.
  const centerY = .9;
  let radiusSq = 0;
  for (let i = 0; i < xyz.length; i += 3) {
    const x = xyz[i], y = xyz[i+1] - centerY, z = xyz[i+2];
    radiusSq = Math.max(radiusSq, x*x + y*y + z*z);
  }
  const scale = Math.min(size / 2.8, (size / 2 - 1) / Math.sqrt(radiusSq));
  const screen = new Int32Array(count), depths = new Float32Array(count);
  const z = new Float32Array(size * size), occluded = new Float32Array(count);
  const direction = new Vector3(), right = new Vector3(), up = new Vector3();
  const point = new Vector3(), normal = new Vector3();
  for (let s = 0; s < samples; s++) {
    direction.setFromSphericalCoords(1, Math.acos(1 - 2 * (s + 0.5) / samples), s * 2.399963);
    right.set(direction.z, 0, -direction.x).normalize();
    up.crossVectors(direction, right);
    z.fill(-Infinity);
    for (let i = 0; i < count; i++) {
      point.fromArray(xyz, i * 3);
      point.y -= centerY;
      const x = Math.round(point.dot(right) * scale + size / 2);
      const y = Math.round(point.dot(up) * scale + size / 2);
      const pixel = screen[i] = y * size + x;
      depths[i] = point.dot(direction);
      z[pixel] = Math.max(z[pixel], depths[i]);
    }
    // Cover interiors of coarse polygons too, e.g. collars under the chin.
    for (let k = 0; k < triangles.length; k += 3) {
      const a = triangles[k], b = triangles[k+1], c = triangles[k+2];
      const x = screen[a] % size, y = Math.floor(screen[a] / size);
      const bx = screen[b] % size - x, by = Math.floor(screen[b] / size) - y;
      const cx = screen[c] % size - x, cy = Math.floor(screen[c] / size) - y;
      const det = bx * cy - by * cx;
      if (!det) continue;
      const maxX = Math.max(0,bx,cx), maxY = Math.max(0,by,cy);
      for (let v = Math.min(0,by,cy); v <= maxY; v++) {
        for (let u = Math.min(0,bx,cx); u <= maxX; u++) {
          const f = (u * cy - v * cx) / det, g = (v * bx - u * by) / det;
          if (f < 0 || g < 0 || f + g > 1) continue;
          const pixel = screen[a] + v * size + u;
          z[pixel] = Math.max(z[pixel], depths[a] * (1-f-g) + depths[b] * f + depths[c] * g);
        }
      }
    }
    for (let i = 0; i < count; i++) {
      const delta = z[screen[i]] - depths[i];
      if (delta < 0.004 || delta > 0.12) continue;
      const weight = normal.fromArray(normals, i * 3).dot(direction);
      if (weight > 0) occluded[i] += weight * (1 - delta / 0.12);
    }
  }
  const sum = new Float32Array(count), adjacent = new Uint32Array(count);
  // Diffuse only visibility along connected triangles. This softens the
  // projection grid on cheeks without filtering painted details or crossing
  // from a fringe to the skin underneath it.
  const passes = 4;
  let source = occluded, target = sum;
  for (let pass = 0; pass < passes; pass++) {
    target.fill(0);
    for (let k = 0; k < triangles.length; k += 3) {
      const total = source[triangles[k]] + source[triangles[k+1]] + source[triangles[k+2]];
      for (let j = 0; j < 3; j++) {
        const i = triangles[k+j];
        target[i] += total;
        if (!pass) adjacent[i] += 3;
      }
    }
    for (let i = 0; i < count; i++) target[i] /= adjacent[i] || 1;
    [source, target] = [target, source];
  }
  for (let i = 0; i < count; i++) {
    source[i] = 1 - Math.min(.42, 1.72 * source[i] / samples);
  }
  return source;
}
