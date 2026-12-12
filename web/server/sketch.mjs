// A count of different names that keeps no name: a HyperLogLog sketch (Flajolet and others, 2007) of keyed hashes.
// The overview (server/stats.mjs) keeps one per day for its "different players", so a period longer than the login
// log's 90 days can still be counted: the days' sketches merge into the period's (the most of each register), and the
// sketch estimates how many different names went in.
//
// What is kept: 4096 registers of a number from 0 to 53. A name goes in as an HMAC-SHA256 with a key made from
// STATS_SECRET (which the database doesn't hold); its first 12 bits pick a register, and the register keeps the
// longest run of leading zeros seen in the rest. No name and no hash is kept, only those maxima, so a sketch can't be
// read back, and without the key nobody can even test whether a name went in. Error: about 1.6 % (1.04 / sqrt(4096));
// below about 10,000 names it counts with linear counting, which is close to exact for a village's players.
// Stored small: a day with few names keeps only its non-zero registers (3 bytes each), otherwise all 4096 bytes.

const P = 12;
const M = 1 << P;
const MAX_RANK = 64 - P + 1;
const ALPHA = 0.7213 / (1 + 1.079 / M);

export class Sketch {
  constructor(reg = new Uint8Array(M)) {
    this.reg = reg;
  }

  /** A hash (at least 8 bytes, from a keyed hash) into the sketch. */
  addHash(buf) {
    const v = buf.readBigUInt64BE(0);
    const i = Number(v >> BigInt(64 - P));
    const rest = v & ((1n << BigInt(64 - P)) - 1n);
    const rank = rest === 0n ? MAX_RANK : 64 - P - rest.toString(2).length + 1;
    if (rank > this.reg[i]) this.reg[i] = rank;
    return this;
  }

  /** Another sketch merged in: the union of both sets. */
  merge(other) {
    for (let i = 0; i < M; i++) if (other.reg[i] > this.reg[i]) this.reg[i] = other.reg[i];
    return this;
  }

  /** How many different names went in, estimated (whole). */
  count() {
    let sum = 0;
    let zeros = 0;
    for (let i = 0; i < M; i++) {
      sum += 2 ** -this.reg[i];
      if (!this.reg[i]) zeros++;
    }
    const e = (ALPHA * M * M) / sum;
    return Math.round(e <= 2.5 * M && zeros ? M * Math.log(M / zeros) : e);
  }

  /** As text for the store: 's' and the non-zero registers (index high, index low, rank), or 'd' and all of them. */
  encode() {
    const nz = [];
    for (let i = 0; i < M; i++) if (this.reg[i]) nz.push(i);
    if (nz.length * 3 < M) {
      const b = Buffer.alloc(nz.length * 3);
      nz.forEach((i, k) => {
        b[3 * k] = i >> 8;
        b[3 * k + 1] = i & 255;
        b[3 * k + 2] = this.reg[i];
      });
      return `s${b.toString('base64')}`;
    }
    return `d${Buffer.from(this.reg).toString('base64')}`;
  }

  /** A stored sketch read back, or null for anything that isn't one (it is then left out, never trusted). */
  static decode(s) {
    if (typeof s !== 'string' || s.length > 8000) return null;
    const b = Buffer.from(s.slice(1), 'base64');
    const reg = new Uint8Array(M);
    if (s[0] === 'd' && b.length === M) {
      for (let i = 0; i < M; i++) {
        if (b[i] > MAX_RANK) return null;
        reg[i] = b[i];
      }
      return new Sketch(reg);
    }
    if (s[0] === 's' && b.length % 3 === 0) {
      for (let k = 0; k < b.length; k += 3) {
        const i = (b[k] << 8) | b[k + 1];
        if (i >= M || b[k + 2] > MAX_RANK) return null;
        reg[i] = Math.max(reg[i], b[k + 2]);
      }
      return new Sketch(reg);
    }
    return null;
  }
}
