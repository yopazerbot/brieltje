// A file's bytes onto an HTTP answer (server.mjs, the static files). With `pipeline`, not `pipe`: a download broken off
// by the browser closes the file at once, and a read error ends the answer (its socket destroyed, so the browser sees
// the download fail instead of waiting on a body that never comes). With `pipe`, an answer closed early left the file
// open until it was read to the end, and a read error left the answer hanging (a slow leak of file handles).

import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream';

/** Streams `file` into `res`; `done(err)` once both are closed (err: null, or why it stopped). */
export function sendFile(file, res, done = () => {}) {
  pipeline(createReadStream(file), res, (err) => {
    if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(JSON.stringify({ event: 'file_send_failed', code: err.code ?? null }));
    done(err ?? null);
  });
}
