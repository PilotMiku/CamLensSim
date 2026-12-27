// Interpolate reciprocal distance. Subtracting two values near the 7.1 km
// far plane can otherwise lose metres of depth on a single-precision GPU.
export const depthGLSL = /* glsl */ `
  float depthMetres(float d, float zNear, float zFar) {
    return zNear / ((1.0 - d) + d * (zNear / zFar));
  }
`;
