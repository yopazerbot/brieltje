// Zombies in rooms, for a game night (Yoshi, 25 Dec 2026, on the review of the evening: "Do what u think us best for game
// night"). In one group of thirty a beginner beats 5 to 10 zombies in twenty minutes, in a room of eight three times as
// many. The host deals everyone who plays over 2 to 4 rooms with one button; the rooms themselves are the Zombies duel's
// (server/duel.mjs, its kind 'rooms'). This module holds what is a sum and needs no game: how many rooms, who goes where,
// and at which wave a room that was caught goes on.
//
// - At most ROOM_FULL in a room as long as four rooms carry everyone (32 people); past that a room gets a ninth rather
//   than somebody being left out. Never more than ROOM_SIDES.length rooms: the players' own rooms close first
//   (server/host.mjs gather, busy), so the server never runs more than its four (server/rooms.mjs MAX_ROOMS).
// - Evenly mixed: dealt out from the most points of the evening to the fewest, up and down the row of rooms. Level: by what
//   they did in tonight's team games (server/evenTeams.mjs rate; everyone of a winning team has the same points), else at
//   random. Which room gets the first card is random too.
// - A room that is caught whole goes on at once, BACK_WAVES waves back, with a rifle and the coins those waves give. Its
//   best wave counts. So nobody waits for the others' game to end, and a room that was caught can still pass its mark.

/** The rooms' ids, in order: room 1 to 4 (the page says "room 2"). */
export const ROOM_SIDES = ['r1', 'r2', 'r3', 'r4'];
/** The most in a room while there are rooms enough, and the fewest a room is opened for */
export const ROOM_FULL = 8;
export const ROOM_LEAST = 2;
/** The minutes when the host names none */
export const ROOMS_MINUTES = 20;
/** A caught room goes on this many waves back */
export const BACK_WAVES = 2;
/** From this wave on, somebody who comes in late has a rifle and the coins of the waves before it (server/zombies.mjs equip) */
export const LATE_WAVE = 4;

/**
 * The number of rooms for `n` people: `asked` (2 to 4, or null for as few as hold everyone), never so few that a room has
 * more than ROOM_FULL while another could be opened, never so many that one has fewer than ROOM_LEAST. 0: too few people.
 */
export function roomsFor(n, asked = null) {
  const most = Math.min(ROOM_SIDES.length, Math.floor(n / ROOM_LEAST));
  if (most < 2) return 0;
  const need = Math.ceil(n / ROOM_FULL);
  return Math.max(2, Math.min(most, Math.max(need, asked ?? need)));
}

/** How many go in each of `rooms` rooms for `n` people, the fullest first. */
export const sizesOf = (n, rooms) => Array.from({ length: rooms }, (_, i) => Math.floor(n / rooms) + (i < n % rooms ? 1 : 0));

/**
 * Everyone in `people` ([{ name, points, rate }]) dealt over the rooms `sides` (ids): name -> id. Most points first, up and down
 * the row (1 2 3 4, 4 3 2 1, ...), so the rooms' sums stay close and their sizes within one of each other.
 */
export function dealRooms(people, sides, rand = Math.random) {
  const shuffle = (list) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const row = shuffle(sides);
  const out = new Map();
  // Shuffled first: whoever is level lands anywhere (the sort keeps the order of equals).
  shuffle(people).sort((a, b) => b.points - a.points || (b.rate ?? 0) - (a.rate ?? 0)).forEach((p, i) => {
    const k = i % row.length;
    out.set(p.name, row[Math.floor(i / row.length) % 2 ? row.length - 1 - k : k]);
  });
  return out;
}

/** The wave a room goes on at after it was caught at `wave`. */
export const againAt = (wave) => Math.max(1, (Number.isInteger(wave) ? wave : 1) - BACK_WAVES);
