/**
 * The object the store holds under `key` (as JSON), or `none` when there is nothing. A damaged row counts as nothing too,
 * with a line in the log. An error of the store itself is not caught: at the start it stops the server, and the platform
 * starts it again (server.mjs lastNet). Taken for "nothing there", one failed read put the defaults in memory, and the next
 * change wrote them over the rules, the homes' codes or the evening that were in the store all along (data loss).
 */
export async function storedJson(store, key, none) {
  const text = await store.getMeta(key);
  if (!text) return none;
  try {
    const v = JSON.parse(text);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch {
    // damaged: below
  }
  console.error(JSON.stringify({ event: 'stored_damaged', key }));
  return none;
}
