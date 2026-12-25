import * as THREE from 'three';
import { phone } from '../device';
import { starsOn } from './nightStars';
import { dayNow } from './season';

/**
 * The night's own stars and moon over the night photo (world/sky.ts), whose stars were smudges a finger wide (a photo a
 * thousand pixels round) and whose moon a white blot; both are taken out of it as it loads (world/environment.ts
 * `clearNight`). The stars are points of light a pixel or two across at their real places (world/nightStars.ts), the
 * bright ones bluish or orange as they are, twinkling, more so low down where they also fade in the haze; none close
 * round the moon. The moon is a disc with its seas, a few days before full, in a faint halo, where the photo's
 * stood, three times as wide as the real one or it would be a speck on a screen.
 *
 * Two small draws after the sky, only while the night's photo shows; on every preset. Drawn at the far end of
 * the depth range as the sky is, so houses and trees cover them.
 */

/** Radians: half the moon's width, and how far its halo reaches. */
const MOON = 0.0135;
const HALO = 0.17;

const common = {
  /** How much of the night's photo shows, 0 to 1, times what the fog leaves */
  amount: { value: 0 },
  moonDir: { value: new THREE.Vector3(0, 1, 0) },
};

function stars(): THREE.Points {
  const day = dayNow();
  const s = starsOn(day.y, day.m, day.d, phone ? 4.4 : undefined); // the faintest don't show on a phone's screen
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.at, 3));
  g.setAttribute('tone', new THREE.BufferAttribute(s.colour, 3));
  g.setAttribute('look', new THREE.BufferAttribute(s.look, 2));
  const time = { value: 0 };
  const pixel = { value: 1 };
  const m = new THREE.ShaderMaterial({
    uniforms: { ...common, time, pixel },
    vertexShader: /* glsl */ `
      attribute vec3 tone;
      attribute vec2 look;
      uniform float amount;
      uniform float time;
      uniform float pixel;
      uniform vec3 moonDir;
      varying vec3 vTone;
      void main() {
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w;
        // Every magnitude some two times as bright as the next (the eye's own scale lies between that and 2.5).
        float light = pow(1.95, 3.6 - look.x);
        // Twinkling: the air's, most of it low down.
        float low = 1.0 - smoothstep(0.1, 0.7, position.y);
        float beat = sin(time * (2.1 + 3.0 * look.y) + look.y * 71.0) * sin(time * (3.7 + 2.0 * fract(look.y * 7.3)) + look.y * 37.0);
        light *= 1.0 + (0.12 + 0.4 * low) * beat;
        light *= smoothstep(0.02, 0.34, position.y); // the haze
        light *= smoothstep(0.03, 0.42, acos(clamp(dot(position, moonDir), -1.0, 1.0))); // the moon's glare
        // A bright one is a larger point as well as a brighter one, as on a photo; a faint one no smaller than its own blur.
        // On a small canvas (a phone, Low) it covers more of the sky, so it is that much dimmer: no snowflakes.
        float size = clamp(1.5 + 0.55 * light, 1.9, 4.2);
        float drawn = max(size * pixel, 1.35);
        gl_PointSize = 2.0 * drawn;
        vTone = tone * amount * 0.42 * light / (0.35 * size * size) * pow(size * pixel / drawn, 1.6);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vTone;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float k = exp(-5.0 * dot(p, p)) - 0.0067;
        if (k <= 0.0) discard;
        gl_FragColor = vec4(vTone * k, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
  });
  const points = new THREE.Points(g, m);
  points.name = 'stars';
  points.onBeforeRender = (renderer) => {
    time.value = (performance.now() / 1000) % 3600;
    const target = renderer.getRenderTarget();
    pixel.value = (target ? target.height : renderer.domElement.height) / 1080;
  };
  return points;
}

/** The moon's face, 128 pixels square: its seas and its bright young craters, softly mottled (red: how bright). */
function face(): THREE.DataTexture {
  const S = 128;
  const out = new Uint8Array(S * S * 4);
  // Longitude, latitude (degrees), radius (of the disc's), how dark.
  const seas = [
    [-17, 34, 0.34, 1], [18, 27, 0.23, 1], [30, 9, 0.27, 1.05], [24, 17, 0.16, 0.8], [59, 17, 0.14, 1], [51, -7, 0.22, 0.95], [42, 2, 0.14, 0.7], [35, -15, 0.13, 0.95],
    [-57, 22, 0.32, 0.85], [-50, 3, 0.32, 0.9], [-42, 14, 0.25, 0.6], [-39, -24, 0.15, 1], [-16, -20, 0.23, 0.85], [-24, -8, 0.2, 0.85], [-33, -13, 0.15, 0.7],
    [-30, 57, 0.12, 0.55], [-5, 57, 0.12, 0.6], [22, 56, 0.1, 0.5], [3, 13, 0.11, 0.7], [10, 4, 0.08, 0.5],
  ];
  const rays = [[-11, -43, 0.055, 0.26, 1], [-20, 10, 0.04, 0.13, 0.7], [-38, 8, 0.025, 0.09, 0.55], [-47, 24, 0.022, 0.05, 0.9]];
  // Where on the disc: across, up; and how narrow a round spot looks there (seen from the side towards the edge).
  const flat = ([lon, lat]: number[]) => [Math.cos((lat * Math.PI) / 180) * Math.sin((lon * Math.PI) / 180), Math.sin((lat * Math.PI) / 180), Math.max(0.35, Math.cos((lon * Math.PI) / 180))];
  const seaAt = seas.map(flat);
  const rayAt = rays.map(flat);
  const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const [x, y] = [((i + 0.5) / S) * 2 - 1, ((j + 0.5) / S) * 2 - 1];
      if (x * x + y * y > 1.1) continue;
      const rough = (noise(x * 4 + 20, y * 4 + 20) - 0.5) * 0.3 + (noise(x * 11 + 50, y * 11 + 9) - 0.5) * 0.12 + (noise(x * 26 + 5, y * 26 + 70) - 0.5) * 0.06;
      let sea = 0; // the seas run into each other: their soft edges add up
      for (let n = 0; n < seas.length; n++) {
        const [u, v] = [(x - seaAt[n][0]) / seaAt[n][2] / seas[n][2], (y - seaAt[n][1]) / seas[n][2]];
        const d = u * u + v * v;
        if (d < 4) sea += seas[n][3] * Math.exp(-1.1 * d * Math.sqrt(d));
      }
      const t = Math.max(0, Math.min(1, (sea + rough * 1.7 - 0.2) / 0.75));
      let v = 0.9 + rough * 0.4 - 0.33 * t * t * (3 - 2 * t);
      for (let n = 0; n < rays.length; n++) {
        const [[sx, sy], [, , r, reach, k]] = [rayAt[n], rays[n]];
        const d = Math.hypot(x - sx, y - sy);
        const spoke = Math.pow(Math.abs(Math.sin(Math.atan2(y - sy, x - sx) * 5.5 + r * 90)), 5);
        v += k * (0.16 * Math.exp(-((d / r) ** 2)) + 0.12 * spoke * Math.exp(-((d / reach) ** 2)));
      }
      out[(j * S + i) * 4] = Math.round(255 * Math.max(0, Math.min(1, v)));
      out[(j * S + i) * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function moon(): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...common, face: { value: face() } },
    vertexShader: /* glsl */ `
      uniform vec3 moonDir;
      varying vec2 vAt;
      void main() {
        vec3 side = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0)));
        vec3 up = cross(side, moonDir);
        vAt = position.xy * ${HALO.toFixed(4)};
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (moonDir + side * vAt.x + up * vAt.y), 1.0);
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D face;
      uniform float amount;
      varying vec2 vAt;
      void main() {
        float r = length(vAt);
        // The halo: a tight glow round the disc and a wide faint one, gone at the square's edge.
        float edge = 1.0 - smoothstep(${(HALO * 0.6).toFixed(4)}, ${(HALO * 0.98).toFixed(4)}, r);
        vec3 c = vec3(0.62, 0.74, 1.0) * (0.10 * exp(-r / 0.018) + 0.022 * exp(-r / 0.07)) * edge;
        vec2 q = vAt / ${MOON.toFixed(4)};
        float d = dot(q, q);
        float soft = fwidth(r) / ${MOON.toFixed(4)} + 0.01;
        float disc = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, sqrt(d));
        if (disc > 0.0) {
          vec3 n = vec3(q, sqrt(max(0.0, 1.0 - d)));
          // Lit from the west, a little below: a few days before full. A rough ball, so hardly darker to its edge.
          float lit = smoothstep(-0.02, 0.3, dot(n, normalize(vec3(0.52, -0.14, 0.84))));
          float v = texture2D(face, q * 0.5 + 0.5).r;
          c += vec3(1.0, 0.965, 0.9) * (0.75 * v * v * lit + 0.004) * disc;
        }
        gl_FragColor = vec4(c * amount, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.name = 'moon';
  return mesh;
}

/** The stars and the moon, made the first time a night comes; hang them in the sky's mesh. */
export class NightSky {
  readonly group = new THREE.Group();

  constructor() {
    this.group.visible = false; // until show
    for (const o of [stars(), moon()]) {
      o.frustumCulled = false; // round the eye, wherever it is
      o.renderOrder = 101; // after the sky
      o.raycast = () => {};
      this.group.add(o);
    }
  }

  /** `amount`: how much of the night shows (0: nothing drawn); `moonDir`: where the moon stands. */
  show(amount: number, moonDir: THREE.Vector3): void {
    this.group.visible = amount > 0.002;
    common.amount.value = amount;
    common.moonDir.value.copy(moonDir);
  }
}
