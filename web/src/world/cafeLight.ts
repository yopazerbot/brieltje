/** The café's light from its file: see tools/keet_light.py for how it is laid out. */
export function readLight(all: Uint8Array): { head: { size: number[]; cell: number; passed: number; direct: number; day: number }; a: Uint8Array; b: Uint8Array } {
  const end = all.indexOf(10);
  const head = JSON.parse(new TextDecoder().decode(all.subarray(0, end)));
  const n = head.size[0] * head.size[1] * head.size[2];
  if (all.length !== end + 1 + n * 8) throw new Error('cafe light: wrong size');
  const a = new Uint8Array(n * 4);
  const b = new Uint8Array(n * 4);
  let from = end + 1;
  for (const [out, k] of [[a, 0], [a, 1], [a, 2], [a, 3], [b, 0], [b, 1], [b, 2], [b, 3]] as const) {
    let v = 0;
    for (let i = 0; i < n; i++) out[i * 4 + k] = v = (v + all[from++]) & 255;
  }
  return { head, a, b };
}
