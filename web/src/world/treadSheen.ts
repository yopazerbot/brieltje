import * as THREE from 'three';
import { terrain } from './terrain';
import { TREAD_GLSL, treadUniforms } from './tread';

/**
 * The trail somebody leaves in short grass, on the ground between its blades: trodden grass shows its sides, paler where it lies
 * away from you and darker where it lies towards you. The lawn's own shader reads as many pictures as a chip allows (16), so this
 * is a sheet of its own round the eye, on the ground's very triangles, that only multiplies what is under it by a little more or
 * less than one, and only where the map of who trod where (world/tread.ts) has something. Paving, fields and floors lie over the
 * ground and so over this. Medium and up.
 */
/** Squares of the relief each way */
const N = 11;

export class TreadSheen {
  readonly mesh: THREE.Mesh;
  private at = [NaN, NaN];

  constructor(private ground: number) {
    const g = new THREE.BufferGeometry();
    const w = N + 1;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(w * w * 3), 3));
    const index: number[] = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * w + i; // split along a-c, as the ground (world/terrain.ts groundPiece)
        index.push(a, a + w + 1, a + 1, a, a + w, a + w + 1);
      }
    }
    g.setIndex(index);
    const m = new THREE.ShaderMaterial({
      name: 'tread_sheen',
      uniforms: treadUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vAt;
        void main() {
          vAt = position.xz;
          gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        ${TREAD_GLSL}
        void main() {
          vec3 t = treadAt( vAt );
          if ( t.z < 0.02 ) discard;
          gl_FragColor = vec4( vec3( treadShine( t, normalize( vAt - cameraPosition.xz + 1e-4 ) ) ), 1.0 );
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.ZeroFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      // The ground is drawn two steps back, for what lies on it (main.ts grassMat): this one step, between the two.
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'tread sheen';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1; // before anything else you see through
    this.mesh.matrixAutoUpdate = false;
    this.mesh.raycast = () => {};
    this.follow(0, 0);
  }

  /** Every frame: over the squares round the eye. */
  follow(x: number, z: number): void {
    const { x0, z0, step, nx, nz } = terrain;
    const i0 = Math.min(nx - 1 - N, Math.max(0, Math.round((x - x0) / step - N / 2)));
    const j0 = Math.min(nz - 1 - N, Math.max(0, Math.round((z - z0) / step - N / 2)));
    if (i0 === this.at[0] && j0 === this.at[1]) return;
    this.at = [i0, j0];
    const p = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let j = 0, k = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++, k++) p.setXYZ(k, x0 + (i0 + i) * step, this.ground + terrain.at(i0 + i, j0 + j), z0 + (j0 + j) * step);
    }
    p.needsUpdate = true;
  }
}
