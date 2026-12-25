import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drawFarApart } from './farMap.ts';

/** A scene with a road, a wall and a bike's wheel (and `more`); a renderer that notes which map takes what, as three.js does it. */
function setUp(...more) {
  const scene = new THREE.Scene();
  const add = (name) => {
    const m = new THREE.Mesh();
    Object.assign(m, { name, castShadow: true });
    scene.add(m);
    return m;
  };
  const [road, , wheel] = ['road-3', 'brick', 'bike-Wheel', ...more].map(add);
  const [sun, far] = [new THREE.DirectionalLight(), new THREE.DirectionalLight()];
  far.shadow.autoUpdate = false;
  const drawn = [];
  const map = {
    autoUpdate: false,
    needsUpdate: false,
    render(lights) {
      if (!map.autoUpdate && !map.needsUpdate) return;
      for (const l of lights) {
        if (!l.shadow.autoUpdate && !l.shadow.needsUpdate) continue;
        drawn.push([l === far ? 'far' : 'sun', scene.children.filter((m) => m.visible).map((m) => m.name).join(' ')]);
        l.shadow.needsUpdate = false;
      }
      map.needsUpdate = false;
    },
  };
  drawFarApart({ shadowMap: map }, far);
  const picture = (asks) => {
    drawn.length = 0;
    if (asks) map.needsUpdate = true;
    map.render([sun, far], scene, null);
    return drawn.map((d) => d.join(': '));
  };
  return { far, road, wheel, picture };
}

test('the far map goes last, without flat ground and spokes, which are there again after it', () => {
  const { far, road, wheel, picture } = setUp();
  far.shadow.needsUpdate = true;
  assert.deepEqual(picture(true), ['sun: road-3 brick bike-Wheel', 'far: brick']);
  assert.ok(road.visible && wheel.visible);
  assert.deepEqual(picture(true), ['sun: road-3 brick bike-Wheel'], 'not due: only the near one');
});

test('what stands in a home stays out of it, its walls do not', () => {
  const { far, picture } = setUp('home things for the sun', 'home walls for the sun');
  far.shadow.needsUpdate = true;
  assert.equal(picture(true)[1], 'far: brick,home walls for the sun'.replace(',', ' '));
});

test('a reflection asks for no maps: the far one waits for the picture that does', () => {
  const { far, picture } = setUp();
  far.shadow.needsUpdate = true;
  assert.deepEqual(picture(false), []);
  assert.equal(far.shadow.needsUpdate, true);
  assert.deepEqual(picture(true), ['sun: road-3 brick bike-Wheel', 'far: brick']);
});
