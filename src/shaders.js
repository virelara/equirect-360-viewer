export const VERT_SHADER = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const FRAG_SHADER = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform float uYaw;
uniform float uPitch;
uniform float uFov;
uniform float uAspect;

const float PI = 3.14159265359;

void main() {
  float tanHalf = tan(radians(uFov) * 0.5);
  vec3 dir = normalize(vec3(vUv.x * uAspect * tanHalf, vUv.y * tanHalf, -1.0));

  float cp = cos(uPitch);
  float sp = sin(uPitch);
  dir = vec3(
    dir.x,
    dir.y * cp - dir.z * sp,
    dir.y * sp + dir.z * cp
  );

  float cy = cos(uYaw);
  float sy = sin(uYaw);
  dir = vec3(
    dir.x * cy + dir.z * sy,
    dir.y,
    -dir.x * sy + dir.z * cy
  );

  float lon = atan(dir.x, -dir.z);
  float lat = asin(clamp(dir.y, -1.0, 1.0));
  vec2 eqUv = vec2(fract(lon / (2.0 * PI) + 0.5), clamp(0.5 - lat / PI, 0.0, 1.0));
  gl_FragColor = texture2D(uTex, eqUv);
}
`;
