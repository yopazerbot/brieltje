/**
 * The portals round the map (Yoshi, 31 Oct 2026: the map got big): stand on a portal's pad, or
 * stop the car on it, and pick another to go there. The game draws them and the server checks
 * every trip. Positions are the model's (m); a yaw is the game's (0 looks along -z).
 *
 * Each portal: where it stands (x, z) and which way its face looks (yaw), where you come out on
 * foot (`out`, standing in front of it and looking at the place) and in a car (`car`, on the road
 * or a parking spot), its colour, and the words that find it in the chat (/church, /kerk ...).
 */

/** m from a portal's middle: standing on its pad */
export const REACH = 2.2;
/** m from a portal's middle to a car's middle, and the car must be nearly stopped: driving over it at speed does nothing */
export const CAR_REACH = 3.4;
export const CAR_SLOW = 3; // m/s

export const PORTALS = [
  {
    id: 'house', name: "Yoshi & Liesl's home", sub: 'Briel', color: '#4fc3f7', words: ['home', 'huis', 'thuis', 'main', 'briel', 'hoofdwoning', 'woning', 'yoshi', 'liesl'],
    x: -1.5, z: 24, yaw: -0.294, out: [-0.46, 20.5, -0.5], car: [12, 19.6, Math.PI / 2],
  },
  {
    id: 'bungalow', name: 'Bungalow', sub: 'Briel', color: '#ffb74d', words: ['bungalo', 'neighbours'],
    x: 100, z: 172.5, yaw: 2.448, out: [97.6, 175.4, 2.437], car: [90, 172.5, -2.256],
  },
  {
    id: 'church', name: 'Church', sub: 'Smetlede', color: '#b388ff', words: ['kerk', 'square', 'kerkplein', 'dorp', 'smetlede'], village: true,
    x: 538, z: -775, yaw: 2.634, out: [536.3, -771.6, 2.634], car: [528, -778, 1.75],
  },
  {
    id: 'school', name: 'School', sub: 'Smetlede', color: '#69f0ae', words: ['playground', 'speelplaats', 'basisschool'], village: true,
    x: 463.5, z: -809, yaw: -0.524, out: [465.2, -812, -0.524], car: [462, -786, 1.44],
  },
  {
    id: 'molenhoek', name: 'Molenhoek', sub: 'Smetlede', color: '#ff8a80', words: ['molen', 'mill'], village: true,
    x: 758, z: -709.5, yaw: -0.197, out: [758.9, -714.4, 1.373], car: [745, -720.5, 1.373],
  },
  // Molenhoek is nearly a kilometre long (Yoshi, 1 Nov 2026): its middle, halfway along the street,
  // and its end by the new terrace near Oordegemkouter, where you come out looking at the end house.
  // Pads on the edge of the pavement, never on the road.
  {
    id: 'molenhoek_mid', name: 'Middle of Molenhoek', sub: 'Smetlede', color: '#ffd54f', words: ['midden', 'mid', 'middle', 'middenmolenhoek', 'molenhoekmidden'], village: true,
    x: 1061.05, z: -565.54, yaw: -0.732, out: [1062.72, -567.4, -2.303], car: [1064.4, -569.26, -2.303],
  },
  {
    id: 'molenhoek_end', name: 'End of Molenhoek', sub: 'Smetlede', color: '#ff80ab', words: ['einde', 'eind', 'end', 'eindmolenhoek', 'molenhoekeinde'], village: true,
    x: 1513.23, z: -360.98, yaw: 0.932, out: [1508.01, -364.85, 2.898], car: [1509.09, -369.22, -1.814],
  },
  // The Sparrenhof, a café on Oud-Smetlede at the edge of a wood (Yoshi, 5 Nov 2026): the pad on its gravel forecourt
  // between the road and the café, facing its front; the car on the forecourt beside it.
  {
    id: 'sparrenhof', name: 'Sparrenhof', sub: 'Oud-Smetlede', color: '#d7a86e', words: ['cafe', 'café', 'sparren'], village: true,
    x: 638, z: 942, yaw: -2.196, out: [641.25, 944.35, -2.196], car: [646, 946, -1.477], // beside the forecourt, not in front of the café's door (Yoshi's photos)
  },
  // FC Smetlede's football ground by the Wellebeek, at the end of Schildekensstraat (Yoshi, 8 Nov 2026; shared/football.json):
  // the pad on the car park by the gate to the pitch; you come out at the gate, looking in along the touchline at the
  // canteen, the stand and the training; the car on the car park.
  {
    id: 'football', name: 'Football ground', sub: 'Smetlede', color: '#e53935', words: ['voetbal', 'voetbalveld', 'soccer', 'pitch', 'fc', 'fcsmetlede', 'terrein', 'wellebeek'], village: true,
    x: -288.54, z: -1195.52, yaw: 1.297, out: [-292.15, -1191.52, 1.297], car: [-282.5, -1222.0, Math.PI],
  },
  // The jumping course for horses (Yoshi, 28 Dec 2026: "also a portal teleport at horse jumping track"; shared/jumping.json):
  // the pad in the meadow before the ring, 7 m to the side of the way riders come in; you come out with the course's own
  // saddled horses (shared/horses.json, in their bays) on your left, the way in on your right and the fences between them;
  // the car on the field lane, the ring ahead of it. It is there from the start, not with the village.
  {
    id: 'jumping', name: 'Jumping course', sub: 'Briel', color: '#e040fb', words: ['jump', 'jumps', 'springen', 'springwei', 'paardenspringen', 'horse', 'horses', 'paard', 'paarden', 'piste'],
    x: -30.2, z: 327.69, yaw: 2.979, out: [-30.82, 331.56, 2.979], car: [-13.89, 331, 2.914],
  },
  // The track in the woods for mountain bikes and quads (Yoshi, 28 Dec 2026: "and wood bike/quad parcour"; shared/trail.mjs):
  // the pad on the open grass between the bikes' deck and the farm track, off the loop, off the farm track's ruts and
  // behind the rack; you come out with the bikes on your right, the quads on your left and the start gate behind them, the
  // sky free above you for a parachute; a car or a quad on the farm track, facing the start gate.
  {
    id: 'track', name: 'Track in the woods', sub: 'Briel', color: '#c6ff00', words: ['parcours', 'bosparcours', 'trail', 'woods', 'bos', 'mtb', 'mountainbike', 'mountainbikes', 'quad', 'quads', 'ramp', 'schans'], village: true,
    x: -328.6, z: -126.6, yaw: -2.559, out: [-325.6, -123.9, 2.897], car: [-313.5, -118.9, 2.19],
  },
  // The friends' house, on open ground by the country road west of Briel (Yoshi, 20 Dec 2026: a friend's house, not a
  // house of the village; tools/friends_house.py): the pad on the far verge of the country road, opposite the front
  // door, 21 m before the house's front (Yoshi, 20 Dec 2026: on the grass in front it stood in the view of the house);
  // you come out 2 m off the road, facing the house across it; the car on the drive, its nose to the carport. Its label
  // carries its residents' first names (Yoshi, 20 Dec 2026; AGENTS.md, Privacy).
  {
    id: 'friends_house', name: "Isa and Mike's house", sub: 'Briel', color: '#80cbc4', words: ['friends', 'friend', 'vrienden', 'vriend', 'vriendenhuis', 'isa', 'mike'], village: true,
    x: -440.89, z: -413.25, yaw: -2.772, out: [-439.95, -410.82, -2.772], car: [-430.08, -399.73, -2.772],
  },
  // A friends' home on Molenhoek's far stretch, a model of its own in place of the plain house there (Yoshi, 20 Dec 2026;
  // tools/molenhoek_home.py): the pad at the mouth of its drive, by the street and to the right of the house, so it
  // stands clear of the view of the front; you come out on the drive facing the house; the car on the drive's left half
  // by the street, its nose to the garage, clear of the car parked before it. Its label carries its residents' first names (AGENTS.md, Privacy).
  {
    id: 'molenhoek_home', name: "Maxim and Ilse's house", sub: 'Smetlede', color: '#aed581', words: ['maxim', 'ilse', 'molenhoekhuis'], village: true,
    x: 1271.91, z: -432.98, yaw: 3.018, out: [1273.65, -430.75, 3.018], car: [1276.84, -429.65, 3.018],
  },
];

/** The portal a word in the chat names: its id or one of its words, else the first whose name starts with it. */
export function findPortal(word) {
  const w = String(word).toLowerCase();
  if (!w) return null;
  return PORTALS.find((p) => p.id === w || p.words.includes(w))
    ?? (w.length >= 2 ? PORTALS.find((p) => [p.id, ...p.words].some((k) => k.startsWith(w))) : undefined)
    ?? null;
}

/** The portal whose middle is within `reach` of (x, z), the nearest if more, or null. */
export function portalNear(x, z, reach = REACH) {
  let best = null;
  let bestD = reach;
  for (const p of PORTALS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}
