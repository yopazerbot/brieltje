// A value kept `ms` after it was loaded (server.mjs: /api/leaderboard, as /api/scores keeps its boards 15 s). Requests
// at the same moment share one load: a burst of them costs the database one query, not one each. A load that fails is
// not kept (the next request tries again).

/** `get()`: the kept value, or a new load once it is `ms` old; `clear()`: the next get loads anew. `now`: the clock. */
export function ttlCache(ms, load, now = () => Date.now()) {
  let kept = null; // { at, value }
  let loading = null; // the load on its way
  let gen = 0; // raised by clear: a load from before it is not kept
  return {
    async get() {
      if (kept && now() - kept.at < ms) return kept.value;
      if (!loading) {
        const mine = gen;
        loading = (async () => {
          try {
            const value = await load();
            if (mine === gen) kept = { at: now(), value };
            return value;
          } finally {
            loading = null;
          }
        })();
      }
      return loading;
    },
    clear() {
      kept = null;
      loading = null;
      gen++;
    },
  };
}
