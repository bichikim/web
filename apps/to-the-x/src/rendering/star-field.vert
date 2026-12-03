in vec2 aPosition;
in vec3 aStar;
out vec2 vPoint;
out float vBrightness;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uInverseScale;
uniform float uPointSize;
uniform float uDirect;
uniform vec2 uPixelToClip;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec2 point = aStar.xy + aPosition * uPointSize * uInverseScale;
  if (uDirect > 0.5) {
    gl_Position = vec4(aStar.xy + aPosition * uPointSize * uPixelToClip, 0.0, 1.0);
  } else {
    gl_Position = vec4((mvp * vec3(point, 1.0)).xy, 0.0, 1.0);
  }
  vPoint = aPosition;
  vBrightness = aStar.z;
}
