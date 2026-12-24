import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, openSync, readdirSync, readSync, closeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { reliefOf, roughFromPicture } from './texturePictures.ts';

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url));

/** A model's materials, from the JSON at its head (the rest, megabytes of corners, is left unread). */
function materials(file) {
  const f = openSync(file, 'r');
  const head = Buffer.alloc(20);
  readSync(f, head, 0, 20, 0);
  const json = Buffer.alloc(head.readUInt32LE(12));
  readSync(f, json, 0, json.length, 20);
  closeSync(f);
  return JSON.parse(json.toString('utf8')).materials ?? [];
}

test('every texture a model names has its pictures, for a computer and for a phone', () => {
  const named = new Map();
  for (const f of readdirSync(`${PUBLIC}models`)) {
    if (!f.endsWith('.glb')) continue;
    for (const m of materials(`${PUBLIC}models/${f}`)) if (m.extras?.texture) named.set(m.extras.texture, f);
  }
  assert.ok(named.size > 5, `${named.size} textures named`);
  for (const [name, model] of named) {
    if (name === 'hedge' || name.startsWith('hs_')) continue; // painted in code (hedgeLeaves.ts); named in homeStreet.ts itself
    const wanted = [`${name}_color`, `${reliefOf(name)}_normal`, ...(roughFromPicture(name) ? [`${reliefOf(name)}_rough`] : [])];
    for (const w of wanted) {
      for (const form of [`${w}.webp`, `half/${w}.webp`, `ktx2/${w}.ktx2`, `ktx2/half/${w}.ktx2`]) assert.ok(existsSync(`${PUBLIC}textures/${form}`), `${model} asks for ${name}: no textures/${form}`);
    }
  }
});
