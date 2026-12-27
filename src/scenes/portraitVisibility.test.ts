import { expect, it } from 'vitest';
import { visibility } from './portraitVisibility';

it('keeps shading finite on an extended ribbon beyond the usual portrait bounds', () => {
  const light = visibility({
    xyz: new Float32Array([0, .9, 0, 1.65, .2, -.88, 1.72, .15, -.91]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    triangles: new Uint32Array([0, 1, 2]),
  });
  for (const value of light) {
    expect(value).toBeGreaterThanOrEqual(.58 - 1e-6);
    expect(value).toBeLessThanOrEqual(1);
  }
});
