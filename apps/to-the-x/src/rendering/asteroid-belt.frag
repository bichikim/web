in vec2 vPoint;
in float vShadow;
in float vFeather;
out vec4 finalColor;
uniform vec4 uColor;
uniform vec3 uTint;
uniform mediump float uShadowLength;

void main() {
  float distanceFromCenter = length(vPoint);
  float coverage = 1.0 - smoothstep(1.0 - vFeather, 1.0 + vFeather, distanceFromCenter);
  float body = 0.55 * coverage;
  float sides = 1.0 - smoothstep(0.82, 1.0, abs(vPoint.y));
  float fade = 1.0 - clamp(vPoint.x / uShadowLength, 0.0, 1.0);
  float shadow = vShadow * step(0.0, vPoint.x) * sides * fade * 0.48;
  finalColor = vec4(uTint * body, body + (1.0 - coverage) * shadow) * uColor;
}
