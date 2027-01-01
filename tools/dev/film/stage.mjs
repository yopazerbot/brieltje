// The part of tools/dev/film/film.mjs that runs in the game's page (the dev or test build, for window.briel): it holds the
// camera on a shot's way (path.mjs), sets the weather, the people and what happens, moves the page's own clock (clock.mjs)
// and builds every picture of the film up from the game drawn several times. film.mjs loads it from its own server.
import { me } from './me.mjs';
import { aim, cameraWay, fovOf, moments, onLens, strewn, track } from './path.mjs';
import { props } from './props.mjs';

const B = window.briel, clock = window.filmClock, { three } = B, { composer, renderer, scene } = three;
const gl = renderer.getContext();
const eye = composer.passes.find((p) => p.camera?.isPerspectiveCamera).camera;
const EYE = 1.65; // the player's eyes over the feet (src/player.ts)

/** What only a player needs to see: travel rings and their signs, things to pick up, a game's marks. */
const MARKS = ['portals', 'pickups', 'rewards', 'goals', 'games', 'flagWorld'];

// ---------------------------------------------------------------------------------------------------------------------
// The picture. Every moment is drawn at its own size by the game, added up in linear light (as light falls on film), and
// at the end brought down to the film's size and turned back into the screen's colours, with a grain too fine to see that
// keeps a dark sky from breaking into bands. Plain WebGL beside three.js, which is told afterwards (resetState).
// ---------------------------------------------------------------------------------------------------------------------
const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
const ADD = `#version 300 es
precision highp float;
uniform sampler2D from;
out vec4 light;
void main() {
  vec3 c = clamp(texelFetch(from, ivec2(gl_FragCoord.xy), 0).rgb, 0.0, 1.0);
  light = vec4(mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)), 1.0);
}`;
const PRINT = `#version 300 es
precision highp float;
uniform sampler2D sum;
uniform vec2 scale;   // drawn pixels to one of the film
uniform ivec2 size;   // of what was drawn
uniform float grain, seed;
out vec4 colour;
vec3 screen(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float part(float x) { // Mitchell and Netravali
  x = abs(x);
  if (x >= 2.0) return 0.0;
  return (x < 1.0 ? (7.0 * x * x * x - 12.0 * x * x + 16.0 / 3.0) : (-7.0 / 3.0 * x * x * x + 12.0 * x * x - 20.0 * x + 32.0 / 3.0)) / 6.0;
}
float speck(vec2 p, float k) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + k);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  vec2 at = vec2(gl_FragCoord.x * scale.x, float(size.y) - gl_FragCoord.y * scale.y); // the film's first row is its top
  vec3 c = vec3(0.0);
  if (scale.x < 1.001) {
    vec4 t = texelFetch(sum, ivec2(at), 0);
    c = screen(t.rgb / t.a);
  } else {
    int reach = int(ceil(2.0 * scale.x));
    ivec2 mid = ivec2(floor(at));
    float all = 0.0;
    for (int y = -reach; y <= reach; y++)
      for (int x = -reach; x <= reach; x++) {
        ivec2 p = mid + ivec2(x, y);
        vec2 d = (vec2(p) + 0.5 - at) / scale;
        float w = part(d.x) * part(d.y);
        if (w == 0.0) continue;
        vec4 t = texelFetch(sum, clamp(p, ivec2(0), size - 1), 0);
        c += w * screen(t.rgb / t.a);
        all += w;
      }
    c /= all;
  }
  float n = speck(gl_FragCoord.xy, fract(seed * 0.618)) + speck(gl_FragCoord.xy + 71.7, fract(seed * 0.382)) - 1.0;
  float mid = dot(c, vec3(0.2126, 0.7152, 0.0722));
  colour = vec4(clamp(c + n * grain * (1.0 - 0.6 * mid) / 255.0, 0.0, 1.0), 1.0);
}`;
/** How near the nearest thing in the picture is: 1 over its metres, the most of each part of the picture. */
const NEAR = `#version 300 es
precision highp float;
uniform highp sampler2D depth;
uniform ivec2 size;
uniform vec2 range;
out vec4 near;
void main() {
  ivec2 a = ivec2(gl_FragCoord.xy - 0.5) * size / ivec2(32, 32), b = ivec2(gl_FragCoord.xy + 0.5) * size / ivec2(32, 32);
  float least = 1.0;
  ivec2 leap = max(ivec2(1), (b - a) / 12);
  for (int y = a.y; y < b.y; y += leap.y) for (int x = a.x; x < b.x; x += leap.x) least = min(least, texelFetch(depth, ivec2(x, y), 0).r);
  float z = range.x * range.y / (range.y - least * (range.y - range.x));
  near = vec4(clamp(z / 8.0, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

function program(fragment) {
  const p = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`the film's shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`the film's shader: ${gl.getProgramInfoLog(p)}`);
  return { p, at: (name) => gl.getUniformLocation(p, name) };
}

const film = {
  add: null, print: null, near: null, vao: null, w: 0, h: 0, W: 0, H: 0,
  /** Drawn at w by h, printed at W by H. */
  size(w, h, W, H) {
    this.add ??= (gl.getExtension('EXT_color_buffer_float'), gl.getExtension('EXT_float_blend'), program(ADD));
    this.print ??= program(PRINT);
    this.near ??= program(NEAR);
    this.vao ??= gl.createVertexArray();
    if (w === this.w && h === this.h && W === this.W && H === this.H) return;
    const target = (had, format, a, b) => {
      if (had) gl.deleteFramebuffer(had.frame), gl.deleteTexture(had.tex);
      const tex = gl.createTexture(), frame = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, a, b);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      return ok ? { tex, frame } : null;
    };
    this.sum = target(this.sum, gl.RGBA32F, w, h) ?? target(null, gl.RGBA16F, w, h);
    this.paper = target(this.paper, gl.RGBA8, W, H);
    this.small ??= target(null, gl.RGBA8, 32, 32);
    Object.assign(this, { w, h, W, H, pixels: new Uint8Array(W * H * 4) });
    renderer.resetState();
  },
  /** One full-screen drawing of ours. */
  draw(prog, frame, w, h, tex, set, blend = false) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, w, h);
    for (const k of [gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.BLEND, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(k);
    gl.colorMask(true, true, true, true);
    if (blend) {
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    gl.useProgram(prog.p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindSampler(0, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    set();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  },
  begin() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sum.frame);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    renderer.resetState();
  },
  /** What the game has just drawn (the composer's last target), added. */
  expose() {
    const tex = renderer.properties.get(composer.readBuffer.texture).__webglTexture;
    this.draw(this.add, this.sum.frame, this.w, this.h, tex, () => gl.uniform1i(this.add.at('from'), 0), true);
    renderer.resetState();
  },
  /** The picture: W * H * 4 bytes, from the top. */
  develop(grain, seed) {
    const p = this.print;
    this.draw(p, this.paper.frame, this.W, this.H, this.sum.tex, () => {
      gl.uniform1i(p.at('sum'), 0);
      gl.uniform2f(p.at('scale'), this.w / this.W, this.h / this.H);
      gl.uniform2i(p.at('size'), this.w, this.h);
      gl.uniform1f(p.at('grain'), grain);
      gl.uniform1f(p.at('seed'), seed);
    });
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    gl.readPixels(0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, this.pixels);
    renderer.resetState();
    return this.pixels;
  },
  /** Metres to the nearest thing in what was just drawn (8: that far or further). */
  nearest() {
    const p = this.near, tex = renderer.properties.get(composer.scene.depthTexture).__webglTexture;
    if (!tex) return 8;
    this.draw(p, this.small.frame, 32, 32, tex, () => {
      gl.uniform1i(p.at('depth'), 0);
      gl.uniform2i(p.at('size'), composer.scene.width, composer.scene.height);
      gl.uniform2f(p.at('range'), eye.near, eye.far);
    });
    const px = new Uint8Array(32 * 32 * 4);
    gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, px);
    renderer.resetState();
    let least = 255;
    for (let i = 0; i < px.length; i += 4) least = Math.min(least, px[i]);
    return (least / 255) * 8;
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// The stage: where the camera is, what is seen and what happens.
// ---------------------------------------------------------------------------------------------------------------------
const S = {
  /** Where the camera stands, { x, y, z, yaw, pitch, roll, lens, focus }; null: the game's own. */
  pose: null,
  /**
   * You go your own way in this shot (me.mjs): the camera no longer takes you along. carried: where its places are from, [x, y, z], and with a
   * fourth number how far they are turned round that (a yaw); along: that, for who rides along a road. eyes: { lens, tip, side }, it is your own eyes.
   */
  free: false, carried: null, along: null, eyes: null,
  /** Of this picture: which moment of how many (for the places within a pixel and on the lens). */
  k: 0, of: 1,
  /** The lens's opening (its f-number; 0: everything sharp) */
  stop: 0,
  /** Nothing is drawn (time only passes); what is drawn goes into the picture */
  blind: false, adding: false,
  keep: [], empty: false, still: false, exposure: 1, each: [], late: [], undo: [], t: 0, shot: null, state: { shot: '', done: 0, of: 0 }, errors: [],
};
window.film = S;
addEventListener('error', (e) => S.errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => S.errors.push(String(e.reason?.message ?? e.reason)));

const weather = three.weather, pickMood = weather.setSolo.bind(weather), ownCycle = weather.cycleNow.bind(weather);
weather.setSolo = () => {}; // from here only a shot picks the weather
/** A shot's evening as the game's own day goes: 0 the golden hour, 1 the blue hour with the lamps on, 2 the night; null: a mood that holds. */
S.evening = null;
weather.cycleNow = () => {
  if (S.evening === null) return ownCycle();
  const e = track(S.evening, S.t);
  return { ...ownCycle(), mood: 'dusk', next: 'night', progress: Math.min(1, e), blend: Math.max(0, e - 1), wet: S.shot?.wet ?? 0, snow: S.shot?.snow ?? 0 };
};
three.holdQuality(true);
three.motionBlur.enabled = false; // ours is real
three.motionBlur.wanted = false;
B.avatars.showNames = false;
Object.defineProperty(B.footCam, 'mirrored', { get: () => false, set() {} }); // nobody holds this camera: a mirror shows the room alone
Object.defineProperty(B.weapon, 'hiddenFlag', { get: () => true, set() {} }); // and no gun in front of it

/** A pose of the shot's camera in the world: from where it is carried along, turned as that is (me.mjs rides, follows). */
function taken(p) {
  const [x, y, z, turn = 0] = S.carried?.() ?? [0, 0, 0], c = Math.cos(turn), s = Math.sin(turn);
  return { x: p.x * c + p.z * s + x, y: p.y + y, z: p.z * c - p.x * s + z, yaw: p.yaw + turn };
}

/** The game's camera put where the shot has it, its picture shifted by the moment's place within a pixel and on the lens. */
function hold() {
  const p = S.eyes ?? S.pose;
  if (!p) return;
  const w = film.w, h = film.h, fov = fovOf(p.lens, film.W, film.H);
  if (S.eyes) {
    // Where the game has your eyes in this step; a picture that is higher than a screen looks a little further down (`tip`) or aside.
    if (S.fresh) eye.rotateX(p.tip ?? 0), eye.rotateY(p.side ?? 0);
    S.fresh = false;
  } else {
    const at = taken(p);
    eye.up.set(0, 1, 0);
    eye.position.set(at.x, at.y, at.z);
    eye.rotation.set(p.pitch, at.yaw, p.roll, 'YXZ');
  }
  eye.fov = fov;
  eye.aspect = w / h;
  eye.updateProjectionMatrix();
  const m = eye.projectionMatrix.elements;
  if (S.of > 1) {
    const [x, y] = strewn(S.k);
    m[8] -= (2 * x) / w;
    m[9] -= (2 * y) / h;
  }
  if (S.stop && !S.eyes) {
    // A thin lens: the camera looks from another place of its opening each time, turned so that what is in focus stays put.
    const wide = (p.lens / S.stop / 2000) * 1.0, [x, y] = onLens(S.k, S.of);
    eye.updateMatrix();
    const e = eye.matrix.elements, sx = x * wide, sy = y * wide;
    eye.position.x += e[0] * sx + e[4] * sy;
    eye.position.y += e[1] * sx + e[5] * sy;
    eye.position.z += e[2] * sx + e[6] * sy;
    m[8] -= (m[0] * sx) / p.focus;
    m[9] -= (m[5] * sy) / p.focus;
  }
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
  eye.updateMatrixWorld(true);
}

/** The clowns that walk about in a garden: gone too where a shot is to be empty (world/clowns.ts knows them by a mark on their inside). */
let clowns = [];
const findClowns = () => {
  clowns = [];
  scene.traverse((o) => o.userData.clown !== undefined && o.parent && clowns.push(o.parent));
};

const draw = composer.render.bind(composer);
let ownExposure = 1, setExposure = NaN;
composer.render = (dt) => {
  if (S.blind) return;
  for (const k of MARKS) if (B[k]?.group) B[k].group.visible = S.keep.includes(k);
  if (S.empty) for (const g of [B.villagers.group, ...clowns]) g.visible = false;
  if (S.still) for (const c of B.roadLife.traffic.movers) c.group.visible = false;
  // The game draws who is between its own camera and you as a thin screen (net/seeThrough.ts). This camera stands elsewhere: whole.
  if (!S.eyes) for (const a of B.avatars.avatars.values()) a.body.see?.(1);
  hold();
  for (const f of S.late) f(S.t);
  if (renderer.toneMappingExposure !== setExposure) ownExposure = renderer.toneMappingExposure;
  renderer.toneMappingExposure = setExposure = ownExposure * track(S.exposure, S.t);
  draw(dt);
  if (S.adding) film.expose();
};

/** Yourself where the camera is, unseen and in the air: what the game draws near you and in which room goes by you. */
function stand(p) {
  const you = B.player;
  if (S.free) return;
  const at = taken(p);
  you.place(at.x, at.z, at.y - EYE, at.yaw, p.pitch);
  you.flying = true;
}

/** The page's clock moved on by `dt` seconds with the shot at `t`: the game does one step, and draws unless `blind`. */
function step(t, dt) {
  if (t !== S.t) S.gone += dt; // the game's own seconds since the shot began: fewer than the shot's where it goes slowly (`rate`)
  S.t = t;
  if (S.way) {
    S.pose = S.way.at(t);
    if (S.shot.focus) S.pose.focus = track(S.shot.focus, t);
    stand(S.pose);
  }
  for (const f of S.each) f(t, dt);
  for (const e of S.cast) if (!e.stands) e.time += dt;
  S.fresh = true; // the game puts its camera again
  clock.to(clock.now() + dt * 1000);
}

/** The shortest step the game does (s). */
const LEAST = 9e-4;
/** Drawn once more from where the camera is at `t`, the game itself standing still. */
function again(t) {
  S.pose = S.way.at(t);
  if (S.shot.focus) S.pose.focus = track(S.shot.focus, t);
  composer.render(0);
}

/** Time only passes, with nothing drawn. */
async function pass(seconds, by = 0.05) {
  S.blind = true;
  for (let s = 0, i = 0; s < seconds; s += by, i++) {
    step(S.t, by);
    if (i % 12 === 11) await clock.wait(0);
  }
  S.blind = false;
}

/** Nothing new has come in for a while (models, pictures, shaders, files): real seconds since the last. */
let was = '', since = 0;
function calm() {
  const i = renderer.info, now = [i.memory.geometries, i.memory.textures, i.programs.length, performance.getEntriesByType('resource').length].join();
  if (now !== was) (was = now), (since = clock.real());
  return (clock.real() - since) / 1000;
}

/** Frames drawn and thrown away until nothing new comes in (`least` seconds of the game's time, at most `most` real ones). */
async function settle(t, least = 2, most = 25) {
  const from = clock.real();
  for (let s = 0; s < least || (calm() < 1.2 && (clock.real() - from) / 1000 < most); s += 1 / 30) {
    step(t, 1 / 30);
    gl.finish();
    await clock.wait(4);
  }
}

/** The café by the church gets its full look when the eye comes near (world/keet.ts); until then its walls are flat and its windows white. */
async function cafeIn(most = 90) {
  const K = B.keetLife, o = K?.frame?.o, from = clock.real();
  if (!o || K.look !== null || Math.hypot(S.pose.x - o[0], S.pose.z - o[1]) > 150) return;
  while (K.look === null && (clock.real() - from) / 1000 < most) {
    step(S.t, 1 / 30);
    gl.finish();
    await clock.wait(60);
  }
  if (K.look === null) S.errors.push('the café by the church has no full look yet');
}

// ---- What a shot can put on the stage (its `js` calls these as stage.x); all of it is put back after the shot. ----

const KIND = { man: 0, woman: 1, elder: 2, teen: 3, child: 4 };
S.cast = [];
B.villagers.addExtras(() => S.cast);
/**
 * People put into a shot, their clip running: [kind, x, z, facing, clip, seconds into it, { palette slot: colour }, height].
 * facing: [x, z] looked at, or a yaw (they face (sin yaw, cos yaw)). In a room, x and z are along and across, and the height
 * is over its floor; else it is over the ground there, or { y }. Gives them back, so that a shot's js can walk them about.
 */
S.people = (list) => {
  const made = [], room = !!S.shot?.room;
  for (const [kind, a, c, facing, clip, time = 0, cols = {}, up = 0] of list) {
    const row = B.villagers.dressRow(KIND[kind], cols);
    if (!row) continue;
    const [x, floor, z] = room ? S.place([a, 0, c]) : [a, 0, c];
    let yaw = facing;
    if (Array.isArray(facing)) {
      const at = room ? S.place([facing[0], 0, facing[1]]) : [facing[0], 0, facing[1]];
      yaw = Math.atan2(at[0] - x, at[2] - z);
    }
    const y = typeof up !== 'number' ? up.y : room ? floor + up : B.world.groundAt(x, z, 60, 0).y + up;
    made.push({ kind: KIND[kind], x, z, y, yaw, scale: 1, clip, time, pal: row.pal, flags: row.flags, fade: 1 });
  }
  S.cast.push(...made);
  return made;
};
/** Done before every step of the shot, with the shot's time and the step's (s), until it is over. */
S.on = (f) => {
  S.each.push(f);
  S.undo.push(() => (S.each = S.each.filter((k) => k !== f)));
};
/** Done after the camera is set and before each drawing. */
S.lately = (f) => {
  S.late = [...S.late, f];
  S.undo.push(() => (S.late = S.late.filter((k) => k !== f)));
};
S.back = (f) => S.undo.push(f);
S.pass = pass;
S.settle = (seconds) => settle(S.t, seconds, seconds + 2);
S.aim = aim;
S.clock = clock;
S.eye = eye;
/** The weather blended to `mood` (its lamps, its sky, its light): 16 s of the game's time, gone through unseen. */
S.mood = async (mood, over = 17) => {
  const fresh = weather.chosen !== mood;
  if (fresh) {
    pickMood(mood);
    for (let i = 0; i < 40 && weather.state().fade?.t0 === null; i++) {
      await pass(0.1);
      await clock.wait(100); // its sky is a file
    }
  }
  if (fresh && over) await pass(over);
  if (weather.chosen !== mood) throw new Error(`no weather called ${mood}`);
};
/** The weather changes from here on, in the picture. */
S.turn = (mood) => pickMood(mood);
props(S, B);
me(S, B);

/**
 * The buildings one goes into, each with ways of its own: a corner, the way along it and the way across, and its floor. In a
 * shot with `room`, places are [along, up from the floor, across].
 */
const ROOMS = {
  cafe: { o: [551.91, -759.56], u: [-0.1686, 0.9857], d: [0.9857, 0.1686], floor: () => B.cornerCafe()?.cafe.floor },
  sparrenhof: { o: [655.86, 948.38], u: [-0.0773, 0.997], d: [0.997, 0.0773], floor: () => B.sparrenhof()?.cafe.floor },
  hall: { o: [497.37, -803.02], u: [0.24301, -0.97002], d: [0.97002, 0.24301], floor: () => B.lanHall()?.cafe.floor },
  church: { o: [521.51, -744.15], u: [-0.81585, -0.57826], d: [-0.57826, 0.81585], floor: () => B.church()?.church.floor },
};
/** How a shot's places become the world's: its room's, `base: 'ground'` (heights over the ground at its first key), a number (over that height), or as they are. */
function placing({ room, base, keys }) {
  if (room) {
    const r = ROOMS[room], floor = r?.floor();
    if (floor === undefined) throw new Error(`no room called ${room} in this build`);
    return ([a, up, c]) => [r.o[0] + r.u[0] * a + r.d[0] * c, floor + up, r.o[1] + r.u[1] * a + r.d[1] * c];
  }
  const under = base === 'ground' ? B.world.groundAt(keys[0].at[0], keys[0].at[2], 60, 0).y : base ?? 0;
  return ([x, y, z]) => [x, y + under, z];
}
/** A shot with its camera's keys in the world's own places. */
function placed(shot) {
  const to = placing(shot);
  S.place = to;
  return { ...shot, keys: shot.keys.map((k) => ({ ...k, at: to(k.at), ...(k.look ? { look: to(k.look) } : {}) })) };
}

/** The page's size, the game drawn at `scale` of the film's. */
function setSize(W, H, scale, samples) {
  const w = Math.round((W * scale) / 2) * 2, h = Math.round((H * scale) / 2) * 2;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  three.ao.setSize(w, h);
  if (samples !== undefined && composer.samples !== samples) three.setSamples(samples);
  composer.renderToScreen = false; // the picture stays on the chip, in more steps of light than a screen has
  film.size(w, h, W, H);
}

/** Everything a shot asks for, up to its first picture. `how`: { W, H, scale, samples, draft }. */
async function dress(asked, how) {
  const shot = placed(asked);
  clock.hold();
  clock.seed(shot.seed ?? 7);
  setSize(how.W, how.H, how.scale, how.samples);
  Object.assign(S, { shot, t: 0, way: cameraWay(shot), keep: shot.keep ?? [], empty: !!shot.empty, still: shot.traffic === false, exposure: shot.expose ?? 1, stop: how.draft ? 0 : shot.stop ?? 0, k: 0, of: 1, errors: [] });
  if (B.footCam.third) B.footCam.press(false);
  if (shot.ride) S.carried = () => shot.ride; // until the shot's js says who takes the camera along (me.mjs rides)
  S.fired = new Set();
  S.evening = shot.evening ?? null;
  if (shot.names === false) S.nameless();
  if (shot.before) await run(shot.before);
  const mood = shot.evening === undefined ? shot.mood ?? 'sunny' : 'auto', rain = /rain/.test(mood);
  await S.mood(mood);
  Object.assign(weather, { ...(rain ? {} : { wet: shot.wet ?? 0 }), lying: shot.snow ?? (mood === 'snow' ? 1 : 0) });
  if (shot.clouds && weather.clouds) {
    weather.clouds.at.set(...shot.clouds);
    weather.clouds.drop(); // both its maps are painted again, a piece a step, and then they come up
    S.blind = true;
    for (let i = 0; i < 270; i++) step(S.t, 1 / 30), gl.flush();
    S.blind = false;
  }
  // Along the whole way once, for what comes in with it: tiles, models, shaders.
  const [from, until] = shot.part ?? [0, shot.seconds];
  for (let t = from; t <= until; t += how.draft ? 0.5 : 0.25) {
    step(t, 1 / 30);
    gl.finish();
    await clock.wait(10);
  }
  await cafeIn();
  for (const g of clowns) g.visible = true;
  findClowns();
  await settle(from, 0.5, how.draft ? 12 : 30);
  if (shot.cast) S.people(shot.cast);
  // What goes fast is on its way at the first picture: `runUp` seconds before it, gone through once all is in.
  const early = from - (shot.runUp ?? 0);
  S.gone = S.t = early;
  if (shot.js) await run(shot.js);
  if (shot.clock !== undefined) B.villagers.setClock(shot.clock * 1000);
  await settle(early, shot.settle ?? 2.5, how.draft ? 6 : 20);
  for (let t = early + 1 / 60; t < from - 1 / 60; t += 1 / 60) {
    S.blind = from - t > 0.4;
    step(t, 1 / 60);
    if (!S.blind) gl.finish(), await clock.wait(4);
  }
  S.blind = false;
  return S.way;
}

const AsyncFunction = (async () => {}).constructor;
const run = (js) => new AsyncFunction('stage', 'briel', js)(S, B);

/** Everything put back as it was before the shot. */
async function strike() {
  for (const f of S.undo.reverse()) await f();
  S.undo = [];
  for (const e of S.cast) B.villagers.freeRow(e.pal);
  Object.assign(S, { cast: [], each: [], late: [], way: null, shot: null, pose: null, free: false, carried: null, along: null, eyes: null });
}

/** What happens at a moment of the shot: cues: [{ t: 1.2, js: '…' }]. */
function cues(t) {
  (S.shot.cues ?? []).forEach((c, i) => {
    if (t < c.t || S.fired.has(i)) return;
    S.fired.add(i);
    void run(c.js).catch((e) => S.errors.push(`cue at ${c.t} s: ${e.message}`));
  });
}

async function send(to, pixels) {
  const r = await fetch(to, { method: 'POST', body: pixels.slice() });
  if (!r.ok) throw new Error(`the film was not taken: ${r.status}`);
}

/**
 * A shot filmed. `how`: { W, H, fps, moments, shutter, scale, samples, grain, draft, to (where the pictures go), only: [seconds] or null }.
 * With `only` just the pictures at those moments (to look the shot over), the time between them gone through unseen.
 */
S.roll = async (shot, how) => {
  const [first, n] = (shot.part ?? [0, shot.seconds]).map((s) => Math.round(s * how.fps)), slow = (t) => track(shot.rate ?? 1, t);
  const picks = how.only?.map((s) => Math.min(n - 1, Math.max(first, Math.round(s * how.fps))));
  S.state = { shot: shot.name, done: 0, of: picks?.length ?? n - first, stage: 'dressing' };
  const real = clock.real();
  try {
    await dress(shot, how);
    S.state.stage = 'rolling';
    S.state.dressed = Math.round(clock.real() - real);
    const begun = clock.real();
    const each = Math.max(1, S.stop ? Math.max(shot.moments ?? 0, how.moments) : shot.moments && !how.draft ? shot.moments : how.moments);
    let last = (first - 1) / how.fps, sent = Promise.resolve(); // last: the shot's time the game is at
    for (let i = first; i < n; i++) {
      const wanted = !picks || picks.includes(i);
      // Between two pictures asked for, the game goes on at 30 steps a second.
      if (!wanted) {
        const t = i / how.fps;
        if (t - last < 1 / 30 && !picks.includes(i + 1)) continue;
        S.blind = !picks.some((p) => p > i && p - i < how.fps * 0.7); // the last moments before one are drawn: its light settles
        cues(t);
        step(t, (t - last) * slow(t));
        S.blind = false;
        last = t;
        if (i % 8 === 0) await clock.wait(0);
        continue;
      }
      film.begin();
      const at = moments(i, how.fps, each, how.shutter);
      at.forEach((t, k) => {
        cues(t);
        Object.assign(S, { k, of: each, adding: true });
        if (t - last < LEAST) return again(t); // what moves does so by its speed: in too short a step that is lost
        step(t, (t - last) * slow(t));
        last = t;
      });
      Object.assign(S, { adding: false, k: 0, of: 1 });
      const px = film.develop(how.grain, i);
      await sent; // in order, one on its way while the next is drawn
      sent = send(`${how.to}&i=${i}`, px);
      S.state.done++;
      await clock.wait(0);
    }
    await sent;
    S.state.rolled = Math.round(clock.real() - begun);
    S.state.stage = 'done';
  } catch (e) {
    S.state.stage = 'failed';
    S.state.error = String(e?.stack ?? e).slice(0, 600);
  } finally {
    await strike().catch((e) => S.errors.push(`not all put back: ${e.message}`));
  }
  return S.state;
};

/** Does the camera go through a wall, or within `near` metres of one? Ten times a second, by the game's own walls: [[s, what], …]. */
S.clear = (shot) => {
  const least = shot.near ?? 0.22, trouble = [], way = cameraWay(placed(shot)), P = ({ x, y, z }) => ({ x, y, z });
  for (let t = 0; t <= shot.seconds + 1e-6; t += 0.1) {
    const p = way.at(t), q = way.at(Math.min(shot.seconds, t + 0.1));
    if (B.world.clearance(P(p), P(q), '*') < 1) trouble.push([+t.toFixed(1), 'through a wall']);
    else {
      const wall = B.world.touching(p.x, p.z, p.y - 0.1, p.y + 0.1, least);
      if (wall) trouble.push([+t.toFixed(1), `within ${least} m of ${wall.name || wall.mat || wall.key || 'a wall'}`]);
    }
  }
  return trouble;
};
/** The way looked over before it is filmed: S.clear, and how near the nearest thing in the picture is. */
S.look = async (shot, how) => {
  const least = shot.near ?? 0.22, near = [];
  let trouble = [];
  try {
    await dress(shot, { ...how, draft: true });
    trouble = S.clear(shot);
    for (let t = 0; t <= shot.seconds + 1e-6; t += 0.1) {
      step(t, 0.1);
      const d = film.nearest();
      near.push(+d.toFixed(2));
      if (d < least) trouble.push([+t.toFixed(1), `something at ${d.toFixed(2)} m`]);
      await clock.wait(0);
    }
  } finally {
    await strike();
  }
  return { trouble, nearest: Math.min(...near), errors: S.errors.slice(0, 5) };
};
S.ready = true;
