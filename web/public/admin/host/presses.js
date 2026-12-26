// The host page's presses, one at a time in the order they were made (host.js act, part2.js ask). While one was on its
// way to the server every other press was dropped without a word, and a game added right after another one overwrote
// it: on a busy PC a programme of eleven games kept seven, and of three children moved to a team in a row one or two.
//
//   const press = hostPresses(run);   press(body, done)
//
// `run(body, done)` asks the server and brings the page up to date; the next press waits for both. A `body` that is a
// function is worked out only when its turn comes, so it starts from what the server has then (null: nothing to ask).
// The same press again while the first is still waiting or on its way is a double click: once is enough. When the
// server gives no answer (`run` gives false) what still waits is let go: old presses never go off all at once later.
//
// What takes longer than a moment shows in a line at the bottom (#presses): that the server is at it, how many presses
// wait their turn, and how many were not sent after all.
(() => {
  const SHOW_MS = 400;
  const TOLD_MS = 8000;
  let open = 0; // presses made and not answered yet, of the whole page
  let late = null;
  let told = null;

  const line = () => (typeof document === 'undefined' ? null : document.getElementById('presses'));
  function say(text, bad = false) {
    const e = line();
    if (!e) return;
    e.textContent = text;
    e.classList.toggle('bad', bad);
    e.hidden = !text;
  }
  function draw() {
    if (told) return;
    if (!open) {
      clearTimeout(late);
      late = null;
      return say('');
    }
    if (late === null) late = setTimeout(() => ((late = 0), draw()), SHOW_MS);
    if (late === 0) say(open > 1 ? `Working on it. ${open - 1} more ${open === 2 ? 'press waits its' : 'presses wait their'} turn.` : 'Working on it.');
  }
  function lost(n) {
    clearTimeout(told);
    told = setTimeout(() => ((told = null), draw()), TOLD_MS);
    say(`${n} more ${n === 1 ? 'press was' : 'presses were'} not sent. Press again once the server answers.`, true);
  }

  window.hostPresses = (run) => {
    const waiting = [];
    let on = null;
    const go = async () => {
      while ((on = waiting.shift() ?? null)) {
        const body = typeof on.body === 'function' ? on.body() : on.body;
        const answered = !body || (await run(body, on.done)) !== false;
        open--;
        if (!answered && waiting.length) {
          open -= waiting.length;
          lost(waiting.splice(0).length);
        }
        draw();
      }
    };
    return (body, done) => {
      const key = typeof body === 'function' ? body : JSON.stringify(body);
      if (on?.key === key || waiting.some((q) => q.key === key)) return;
      waiting.push({ key, body, done });
      open++;
      draw();
      if (!on) go();
    };
  };
})();
