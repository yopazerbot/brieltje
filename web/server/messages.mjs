/**
 * Every message a page may send, by its type (`t`): the one list. Game.handle takes nothing that is not on it, the numbers for
 * Prometheus count by it (server/metrics.mjs), and the tests that sort every message (refused from a seat, server/helis.mjs
 * and carSeats.mjs, or let through) go through it. A new message: here first, or the server never hears it.
 */
export const MESSAGE_TYPES = Object.freeze([
  'asup', 'bauble', 'bell', 'bike', 'boom', 'candle', 'car', 'cat', 'chat', 'chute', 'claymore', 'clown', 'clownhit', 'coin', 'crack', 'dent',
  'door', 'furn', 'gl', 'glass', 'heli', 'hit', 'horse', 'jumps', 'kick', 'kickball', 'look', 'mode', 'mood', 'moodskip', 'moodspeed',
  'nade', 'newround', 'pickup', 'placement', 'pong', 'rally', 'ram', 'repair', 'revive', 'rocket', 'rope', 'rules', 'shot', 'smash',
  'spawn', 'sphit', 'stakes', 'state', 'tag', 'team', 'teamstart', 'tesla', 'toy', 'travel', 'treat', 'turret', 'unstuck', 'vhit', 'vil', 'whistle', 'zbuy',
  'zhit', 'zitem', 'zpop', 'zwave',
]);
