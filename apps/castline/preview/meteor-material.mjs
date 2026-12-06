import {ShaderMaterial} from 'three'

export const meteorMaterial = new ShaderMaterial({
  fragmentShader: `
    varying vec3 rock;
    varying vec3 facing;

    vec3 seed(vec3 cell) {
      vec3 key = vec3(dot(cell, vec3(113.3, 61.7, 197.1)),
        dot(cell, vec3(139.5, 251.2, 79.4)), dot(cell, vec3(57.2, 117.4, 227.8)));
      return fract(sin(key) * 43758.5453);
    }

    void main() {
      vec3 p = rock * 4.6 + sin(rock.yzx * 31.) * .085;
      vec3 cell = floor(p);
      float first = 8.;
      float second = 8.;
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          for (int z = -1; z <= 1; z++) {
            vec3 offset = vec3(float(x), float(y), float(z));
            vec3 feature = offset + .16 + .68 * seed(cell + offset) - fract(p);
            float distance = dot(feature, feature);
            second = min(second, max(first, distance));
            first = min(first, distance);
          }
        }
      }
      float seam = second - first;
      float fissure = 1. - smoothstep(.018, .15, seam);
      float core = 1. - smoothstep(.005, .053, seam);
      float grain = .5 + .5 * sin(dot(rock, vec3(84., 61., 43.))) * sin(rock.y * 131.);
      vec3 normal = normalize(facing);
      float lit = max(0., dot(normal, normalize(vec3(-.62, .71, .38))));
      float rim = pow(1. - max(0., normal.z), 3.2);
      vec3 crust = mix(vec3(.008, .006, .013), vec3(.115, .053, .03), lit * (.73 + .27 * grain));
      crust += vec3(.22, .053, .012) * (rim * .5 + fissure * .42);
      vec3 magma = vec3(.98, .16, .009) * fissure + vec3(.46, .68, .23) * core;
      gl_FragColor = vec4(crust + magma, 1.);
      #include <colorspace_fragment>
    }
  `,
  toneMapped: false,
  vertexShader: `
    varying vec3 rock;
    varying vec3 facing;
    void main() {
      rock = position;
      facing = normalMatrix * normal;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }
  `,
})
