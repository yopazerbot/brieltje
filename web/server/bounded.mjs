// A Map kept to at most `max` entries, the least recently set going first (Map keeps the order things were put in). For
// the maps by name that only ever grew (server/game.mjs roles and lastPos, server/auth.mjs epoch): every new name, a guest
// name made up on each join included, took memory until the server restarted.

/** Sets `key` to `value` as the newest entry of `map`; the oldest go while there are more than `max`. Returns `map`. */
export function setBounded(map, key, value, max) {
  map.delete(key);
  map.set(key, value);
  while (map.size > max) map.delete(map.keys().next().value);
  return map;
}
