/**
 * Does everything that is drawn, in the picture, in a mirror and in the sun's shadow maps, stand where three.js's own walk
 * through the scene would have it? The game's walk (web/src/world/lessWalk.ts) leaves out what is hidden and what stands still.
 *
 * For a check's page, once play has begun: evaluate WATCH, let the check do what it does, and hand `told` what SAID gives at
 * the end. It holds everything drawn against a walk of its own over the whole scene, and names what stood elsewhere, how far
 * and how often. tools/dev/late_shaders.mjs --places does it on its tour of the game.
 */

/** Evaluated in the page: from here on everything drawn is looked at. Slow; for a check only. */
export const WATCH = `(() => {
  if (window.__places) return 'watching';
  const { renderer, scene } = briel.three, M = scene.matrixWorld.constructor;
  const said = window.__places = { walks: 0, drawn: 0, off: {} };
  const walk = scene.updateMatrixWorld, draw = renderer.renderBufferDirect;
  const place = new WeakMap(); // each thing's place as three.js has it, worked out right after the walk
  const own = new M();
  let wrong = new Map();
  const far = (a, b) => { let d = 0; for (let i = 0; i < 16; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };
  const name = (o) => { const l = []; for (let p = o; p && p !== scene; p = p.parent) l.unshift(p.name || p.type); const m = Array.isArray(o.material) ? o.material[0] : o.material; return l.slice(-5).join('/') + (m?.name ? ' [' + m.name + ']' : ''); };
  const all = (o, above) => {
    let at = place.get(o);
    if (!at) place.set(o, (at = new M()));
    if (!o.matrixWorldAutoUpdate) at.copy(o.matrixWorld); // placed by hand
    else {
      if (o.matrixAutoUpdate) {
        own.compose(o.position, o.quaternion, o.scale);
        if (o.pivot) { const { x, y, z } = o.pivot, e = own.elements; e[12] += x - e[0] * x - e[4] * y - e[8] * z; e[13] += y - e[1] * x - e[5] * y - e[9] * z; e[14] += z - e[2] * x - e[6] * y - e[10] * z; }
      } else own.copy(o.matrix);
      if (above) at.multiplyMatrices(above, own); else at.copy(own);
      const d = far(at.elements, o.matrixWorld.elements);
      if (d > 1e-4) wrong.set(o, d);
    }
    for (const c of o.children) all(c, at);
  };
  const tell = (o, d, what) => { const k = what + name(o), e = (said.off[k] ??= { times: 0, most: 0 }); e.times++; e.most = Math.max(e.most, d); };
  scene.updateMatrixWorld = function (force) {
    walk.call(this, force);
    said.walks++;
    wrong = new Map();
    all(scene, null);
    if (wrong.size) scene.traverseVisible((o) => { if (o.isLight && o.target && wrong.has(o.target)) tell(o.target, wrong.get(o.target), 'a light\\'s mark: '); });
  };
  const still = (o) => { const at = place.get(o); return at && far(at.elements, o.matrixWorld.elements) > 1e-4; }; // not put right since the walk
  renderer.renderBufferDirect = function (camera, inScene, geometry, material, o, group) {
    said.drawn++;
    if (wrong.size) {
      if (wrong.has(o) && still(o)) tell(o, wrong.get(o), inScene ? '' : 'in a shadow map: ');
      if (o.isSkinnedMesh) for (const bone of o.skeleton.bones) if (wrong.has(bone) && still(bone)) { tell(o, wrong.get(bone), 'its joints: '); break; }
    }
    return draw.call(this, camera, inScene, geometry, material, o, group);
  };
  return 'watching';
})()`;
/** Evaluated in the page at the end: how much was looked at, and what stood elsewhere. */
export const SAID = 'window.__places ? JSON.stringify(window.__places) : null';

/** One line for a check's report; false when something stood elsewhere. */
export function told(text, page = '') {
  if (!text) return true;
  const { walks, drawn, off } = JSON.parse(text), list = Object.entries(off).sort((a, b) => b[1].times - a[1].times);
  console.log(`${list.length ? 'FAIL' : 'ok  '} ${page}everything drawn stood where three.js has it: ${drawn} draws in ${walks} walks`);
  for (const [k, v] of list.slice(0, 30)) console.log(`       ${v.times} times, at most ${v.most.toFixed(3)} off: ${k}`);
  return !list.length;
}
