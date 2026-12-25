// Where a film jumps: a picture that differs far more from the one before it than the pictures round it do. Within one shot
// that is a fault (a room that is gone for one picture, a light that goes out at once); in a film that is cut it is every cut.
// film.mjs looks at each shot it has finished.
//
//   node tools/dev/film/jumps.mjs film.mp4 [--ffmpeg path]
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Of `steps` ([when, how much this picture differs from the one before]) the ones that stand out from the three on either side. */
export function leaps(steps) {
  return steps.filter(([, by], i) => {
    const round = [...steps.slice(Math.max(0, i - 3), i), ...steps.slice(i + 1, i + 4)].map(([, v]) => v).sort((a, b) => a - b);
    return round.length > 3 && by > 3 * round[Math.floor(round.length / 2)] + 1.2;
  });
}

/** The leaps in a film: [[seconds, by how much (of 255)], …]. */
export async function jumps(file, ffmpeg = 'ffmpeg') {
  const p = spawn(ffmpeg, ['-v', 'error', '-i', file, '-an', '-vf', 'scale=360:-2,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let said = '';
  p.stdout.on('data', (d) => (said += d));
  const code = await new Promise((ok, no) => p.on('error', no).on('close', ok));
  if (code) throw new Error(`ffmpeg ended with ${code} on ${file}`);
  return leaps([...said.matchAll(/pts_time:([\d.]+)\s+lavfi\.signalstats\.YAVG=([\d.]+)/g)].map(([, t, v]) => [Number(t), Number(v)]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [file, , ffmpeg] = process.argv.slice(2), found = await jumps(file, ffmpeg);
  console.log(found.map(([t, by]) => `${t.toFixed(2)} s: ${by.toFixed(1)}`).join('\n') || 'no jumps');
}
