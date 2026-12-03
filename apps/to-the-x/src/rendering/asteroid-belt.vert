in vec2 aPosition;
in vec4 aAsteroid;
out vec2 vPoint;
out float vShadow;
out float vFeather;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uMinimumRadius;
uniform mediump float uShadowLength;

void main() {
  vShadow = float(abs(aAsteroid.w) <= 3.142);
  float right = mix(1.35, uShadowLength, vShadow);
  vPoint = vec2(mix(-1.35, right, aPosition.x), mix(-1.35, 1.35, aPosition.y));
  float heading = aAsteroid.w * vShadow;
  float cosAngle = cos(heading);
  float sinAngle = sin(heading);
  mat2 rotation = mat2(cosAngle, sinAngle, -sinAngle, cosAngle);
  float radius = max(aAsteroid.z, uMinimumRadius);
  vFeather = min(0.35, uMinimumRadius * 0.83 / radius);
  vec2 point = aAsteroid.xy + rotation * vPoint * radius;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(point, 1.0)).xy, 0.0, 1.0);
}
