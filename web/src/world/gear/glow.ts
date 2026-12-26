import * as THREE from 'three';

/**
 * Soft light round the Zombies game's things, all of it in one drawing: a pool of light on the ground under a reward, a
 * slow glint on it, a thin warm thread of light over it that you find it by from afar at night, and the warm light of a
 * turret that fires on the ground before it. No lamp, no texture. The list is made anew each frame.
 */

export const enum Glow { pool, glint, thread }
const MOST = 256;

export class GlowSheet {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly size = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly color = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private n = 0;

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', this.at);
    g.setAttribute('aSize', this.size);
    g.setAttribute('aColor', this.color);
    for (const a of [this.at, this.size, this.color]) a.setUsage(THREE.DynamicDrawUsage);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec4 aAt; // where, and which kind
        attribute vec4 aSize; // its half width and height; a pool's ground: the normal's x and z
        attribute vec4 aColor; // its light, and how much of what is behind it hides: light alone doesn't show by day on a white wall
        varying vec2 vAt;
        varying vec4 vLight;
        varying float vKind;
        void main() {
          vAt = position.xy;
          vLight = aColor;
          vKind = aAt.w;
          vec4 mv;
          if ( aAt.w < 0.5 ) {
            vec3 n = vec3( aSize.z, sqrt( max( 0.0, 1.0 - aSize.z * aSize.z - aSize.w * aSize.w ) ), aSize.w );
            vec3 u = normalize( vec3( n.y, - n.x, 0.0 ) ), v = cross( u, n );
            mv = viewMatrix * vec4( aAt.xyz + u * position.x * aSize.x + v * position.y * aSize.y + n * 0.02, 1.0 );
            mv.xyz *= 0.996; // over the ground it lies on, however far off
          } else if ( aAt.w < 1.5 ) {
            mv = viewMatrix * vec4( aAt.xyz, 1.0 );
            float s = max( aSize.x, 0.0065 * - mv.z ); // a glint is seen from afar for what it is, not for its size
            mv.xyz += vec3( position.xy * s, 0.12 );
          } else {
            // Upright, turned to the eye; from afar no thinner than a line.
            vec4 foot = viewMatrix * vec4( aAt.xyz, 1.0 ), top = viewMatrix * vec4( aAt.xyz + vec3( 0.0, 2.0 * aSize.y, 0.0 ), 1.0 );
            vec3 way = top.xyz - foot.xyz, side = normalize( cross( way, foot.xyz ) );
            mv = vec4( foot.xyz + way * ( 0.5 + 0.5 * position.y ) + side * position.x * max( aSize.x, 0.0042 * - foot.z ), 1.0 );
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        varying vec4 vLight;
        varying float vKind;
        void main() {
          float k;
          if ( vKind < 0.5 ) {
            float r = 1.0 - min( 1.0, dot( vAt, vAt ) );
            k = r * r * sqrt( r );
          } else if ( vKind < 1.5 ) {
            vec2 a = abs( vAt );
            float core = exp( - 26.0 * dot( vAt, vAt ) );
            k = core + 0.55 * ( exp( - 26.0 * a.x ) * ( 1.0 - a.y ) + exp( - 26.0 * a.y ) * ( 1.0 - a.x ) ) * ( 1.0 - min( 1.0, dot( vAt, vAt ) ) );
          } else {
            float up = 0.5 + 0.5 * vAt.y;
            k = exp( - 5.0 * vAt.x * vAt.x ) * ( 1.0 - vAt.x * vAt.x ) * smoothstep( 0.0, 0.18, up ) * pow( max( 0.0, 1.0 - up ), 1.6 );
          }
          gl_FragColor = vec4( vLight.rgb * k, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.a = vLight.a * k;
        }`,
      side: THREE.DoubleSide, transparent: true, depthWrite: false, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.raycast = () => {};
    this.mesh.userData.ignoreRay = this.mesh.userData.noAO = true;
    this.mesh.name = 'gear light';
    this.mesh.visible = false;
  }

  begin(): void {
    this.n = 0;
  }

  /** `w`, `h`: half its width and height (m). `c` times `k` is its light; it hides `hides` (0 to 1) of what is behind it. */
  put(kind: Glow, x: number, y: number, z: number, w: number, h: number, c: THREE.Color, k: number, normal?: THREE.Vector3, hides = 0): void {
    if (this.n >= MOST || k <= 0.002) return;
    const i = this.n++;
    this.at.setXYZW(i, x, y, z, kind);
    this.size.setXYZW(i, w, h, normal?.x ?? 0, normal?.z ?? 0);
    this.color.setXYZW(i, c.r * k, c.g * k, c.b * k, hides);
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.at, this.size, this.color]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
