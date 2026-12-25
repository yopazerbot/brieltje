/**
 * Your figure on a stage of its own: a small renderer that draws it standing there, turned a little to both sides (drag
 * to turn it all the way round). The start screen's character step (ui/lookStep.ts) has it before the village begins to
 * load, large beside the panel; the menu's Character panel (ui/character.ts) has it in the game.
 *
 * Nothing it does holds the page up: the figure's files come in beside, its shaders are made by the driver on its own
 * time, its pictures go up one a frame, and only then does it take the place of the one before. The newest choice wins.
 * Loaded only when one of the two needs it (three and the figure's code come with it; the game needs both anyway).
 */
import * as THREE from 'three';
import type { Look } from '../../shared/look.mjs';
import { previewFigure } from '../net/figurePreview';
import { previewDetail, type Body } from '../net/swat';
import { softAlways } from '../world/softCut';

/** How far it turns to each side by itself (rad), and how long there and back takes (s). */
const SWAY = 0.42;
const SWAY_S = 13;
/** The turn at which you see its face, a little from its left (it stands with its back to the picture at 0). */
const FRONT = Math.PI - 0.32;
/** A drag of a pixel turns it this much (rad). */
const DRAG = 0.012;
/** The kept picture's size (px): portrait(). */
const PORTRAIT = [560, 900] as const;

/** Standing, no gun in hand; drawn in the finest mesh there is (`far` 5 m). */
const STANDING: Parameters<Body['animate']>[1] = {
  speed: 0, forward: 0, side: 0, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: 0, air: 0, vy: 0, seat: null, far: 5,
};
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));

export class FigureStage {
  readonly canvas = document.createElement('canvas');
  /** A figure stands there (again): its first picture is drawn. */
  onDrawn: () => void = () => {};
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 3 / 4, 0.1, 20);
  /** The camera and its lamps go round the figure, which stands where it is: turned itself, its feet held their place on
   * the floor (as in the game) and it shuffled a foot every three seconds to keep up. */
  private rig = new THREE.Group();
  private figure: Body | null = null;
  /** Counts the wishes: a figure that comes in after a newer one was asked for isn't shown. */
  private wish = 0;
  private turn = FRONT;
  private base = FRONT;
  private swayed = 0;
  private drag: number | null = null;
  private last = 0;
  private tick = 0;
  private fresh = false;

  constructor() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.drag = e.clientX;
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (this.drag === null) return;
      this.base += (e.clientX - this.drag) * DRAG;
      this.drag = e.clientX;
    });
    for (const type of ['pointerup', 'pointercancel'] as const) c.addEventListener(type, () => (this.drag = null));
    // A warm lamp from the front, low enough to light the eyes, the sky all round, and two behind that draw its edge: cool on one side, the evening's sun on the other.
    this.scene.add(new THREE.HemisphereLight(0xe8eefc, 0x6a5a50, 2));
    const lamp = (colour: number, strength: number, x: number, y: number, z: number) => {
      const l = new THREE.DirectionalLight(colour, strength);
      l.position.set(x, y, z);
      return l;
    };
    this.rig.add(this.camera, lamp(0xfff1e0, 2.1, 1.2, 1.5, 3.6), lamp(0x9fb8ff, 1.2, -2.2, 1.9, -2.2), lamp(0xffb36b, 0.8, 2.4, 1.4, -2));
    this.scene.add(this.rig, shadowUnder(), solid());
    this.camera.position.set(0, 1.12, 4.9);
    this.camera.lookAt(0, 0.915, 0);
  }

  /** The stage is lit: a renderer of its own, until stop(). False without WebGL for a second one: there is no figure then. */
  start(): boolean {
    if (this.renderer) return true;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    } catch {
      return false;
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.renderer) return;
      this.tick = requestAnimationFrame(tick);
      const dt = Math.min(0.12, (now - this.last) / 1000);
      this.last = now;
      if (!this.figure || !this.canvas.isConnected) return;
      if (this.drag === null) this.swayed += dt;
      this.turn = this.base + SWAY * Math.sin((this.swayed / SWAY_S) * 2 * Math.PI);
      this.fit();
      this.draw(dt);
    };
    this.tick = requestAnimationFrame(tick);
    return true;
  }

  /** The lamps out: the renderer and what it held on the graphics chip are let go, the canvas can't be used again. */
  stop(): void {
    this.wish++;
    cancelAnimationFrame(this.tick);
    this.drop();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
  }

  /**
   * Dress it in `look`; true once it stands there, false when a newer wish came or it can't be had. `casual`: for a walk,
   * for a look that goes by the game; `light`: Low, or a phone: the plain figure (the game says so itself once it is there).
   */
  async wear(look: Look, colour: string, casual: boolean, light: boolean): Promise<boolean> {
    previewDetail(light);
    const mine = ++this.wish;
    const by = this.renderer;
    if (!by) return false;
    const gone = () => mine !== this.wish || this.renderer !== by;
    const got = await previewFigure(look, colour, by, casual).catch(() => null);
    if (!got) return false;
    const { figure, pictures } = got;
    softAlways(figure.root); // the ends of its hair: this renderer has several samples a pixel on every preset
    if (!gone()) await by.compileAsync(figure.root, this.camera, this.scene).catch(() => undefined);
    for (const t of pictures) {
      if (gone()) break;
      by.initTexture(t);
      await frame();
    }
    if (gone()) return figure.dispose?.(), false;
    this.drop();
    this.figure = figure;
    this.fresh = true;
    this.scene.add(figure.root);
    return true;
  }

  /** Turn its face to you: its skin or hair changed. */
  face(): void {
    const round = 2 * Math.PI;
    this.base = FRONT + Math.round((this.base - FRONT) / round) * round;
  }

  /** What it shows now, as a picture that stays when the stage goes dark; null while nobody stands there. */
  still(): HTMLCanvasElement | null {
    if (!this.renderer || !this.figure) return null;
    this.draw(0);
    return copy(this.canvas);
  }

  /** The figure as it stands before you, in one size whatever the screen's (for the next visit); null while nobody stands there. */
  portrait(): HTMLCanvasElement | null {
    if (!this.renderer || !this.figure) return null;
    const { width, height } = this.canvas;
    const turn = this.turn;
    this.turn = FRONT;
    this.size(PORTRAIT[0], PORTRAIT[1], 1);
    this.draw(0);
    const picture = copy(this.canvas);
    this.turn = turn;
    this.size(width, height, 1);
    this.draw(0); // before the browser shows the canvas again
    return picture;
  }

  private draw(dt: number): void {
    this.rig.rotation.y = -this.turn;
    this.figure!.animate(dt, STANDING);
    this.renderer!.render(this.scene, this.camera);
    if (!this.fresh) return;
    this.fresh = false;
    this.onDrawn();
  }

  /**
   * The renderer's size follows the canvas's box (at most 2 pixels a point, rounded down: compared with the screen's own
   * ratio, a phone at 3 never matched and the picture was made again every frame).
   */
  private fit(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const ratio = Math.min(2, devicePixelRatio);
    if (w && h && (this.canvas.width !== Math.floor(w * ratio) || this.canvas.height !== Math.floor(h * ratio))) this.size(w, h, ratio);
  }

  private size(w: number, h: number, ratio: number): void {
    this.renderer!.setPixelRatio(ratio);
    this.renderer!.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private drop(): void {
    if (!this.figure) return;
    this.scene.remove(this.figure.root);
    this.figure.dispose?.();
    this.figure = null;
  }
}

function copy(from: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = from.width;
  c.height = from.height;
  c.getContext('2d')!.drawImage(from, 0, 0);
  return c;
}

/**
 * Makes the picture solid wherever the figure is, and only there (it lies behind everything, and is drawn where something
 * stands before it). The soft ends of its hair leave less than that in the picture, and the page behind shone through.
 */
function solid(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
    transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor,
  }));
  m.frustumCulled = false;
  m.renderOrder = 1;
  return m;
}

/** The soft shade under its feet: without it the figure hangs before the picture behind it. */
function shadowUnder(): THREE.Mesh {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const fade = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, dark] of [[0, 0.85], [0.35, 0.6], [0.7, 0.18], [1, 0]]) fade.addColorStop(at, `rgba(0,0,0,${dark})`);
  g.fillStyle = fade;
  g.fillRect(0, 0, size, size);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.95), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  m.renderOrder = -1;
  return m;
}
