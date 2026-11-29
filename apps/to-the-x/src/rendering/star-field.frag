in vec2 vPoint;
in float vBrightness;
out vec4 finalColor;
uniform vec4 uColor;
void main() {
  float alpha = (1.0 - smoothstep(0.2, 0.5, length(vPoint))) * vBrightness;
  finalColor = vec4(vec3(0.54, 0.67, 0.66) * alpha, alpha) * uColor;
}
