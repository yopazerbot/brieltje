import type * as THREE from 'three';

/**
 * Left out of the far map: the flat ground's own covers (paving, roads, gravel, kerbs: their shadow is a kerb's, a few
 * centimetres, under a texel that far out) and the parked bikes' spoked wheels. A third of what the map would draw. And what
 * stands in a home's rooms (world/homeRooms.ts): it throws a shadow only while you are in there, and the near map holds all of it.
 */
const NOT_FAR = /^(pave_|rd_|road|gravel|field_soil|paving|kerb)|^bike-Wheel| things for the sun$/;
/** Milliseconds between two searches for those: tiles and things come and go. */
const SEARCH = 3000;

/**
 * The sun's far map (world/sunShadow.ts, the light `far`) drawn in a pass of its own, without what NOT_FAR names: three
 * draws every light's map in one call with the same things in each, so the sun's maps go first and the far one after,
 * those things hidden meanwhile.
 *
 * Only in a picture that asks for the maps. A reflection doesn't (world/glassLook.ts, world/wetGround.ts) and leaves out
 * what it can, the trees outside its own view among them (world/tiles.ts): drawn there, every other map had no trees in
 * it, and their shadows on the walls further off came and went (25 Dec 2026).
 */
export function drawFarApart(renderer: THREE.WebGLRenderer, far: THREE.DirectionalLight): void {
  const map = renderer.shadowMap;
  const render = map.render.bind(map);
  const others: THREE.Light[] = [];
  const farOnly: THREE.Light[] = [far];
  const left: THREE.Object3D[] = [];
  let searched = -Infinity;
  map.render = (lights, scene, camera) => {
    const asked = map.autoUpdate || map.needsUpdate;
    if (!asked || !far.shadow.needsUpdate || !lights.includes(far)) {
      render(lights, scene, camera);
      return;
    }
    others.length = 0;
    for (const l of lights) if (l !== far) others.push(l);
    if (others.length) render(others, scene, camera);
    const now = performance.now();
    if (now - searched > SEARCH) {
      searched = now;
      left.length = 0;
      scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.castShadow && NOT_FAR.test(o.name)) left.push(o);
      });
    }
    const shown = left.map((o) => o.visible);
    for (const o of left) o.visible = false;
    map.needsUpdate = true; // the first call has cleared it
    try {
      render(farOnly, scene, camera);
    } finally {
      left.forEach((o, i) => (o.visible = shown[i]));
    }
  };
}
