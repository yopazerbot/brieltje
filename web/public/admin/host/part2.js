// Part 2 of the evening (16+) on the host's screen (server/part2.mjs): one switch, and while it is on a tick for each thing
// it opens. The server holds all of it and starts with everything off: this page only shows the view's `part2` and asks,
// one POST /api/host { op: 'part2', on } or { op: 'part2', tick, value } at a time (the admin's session, same-origin JSON).
// While it is on: the row is outlined, a chip stands at the top, and "Now" names what the game being played has of it.
// Reads the host page's view from its `hostview` event (host.js). Text goes in with textContent only.
(() => {
  const $ = (id) => document.getElementById(id);
  const row = $('part2');
  if (!row) return;
  // Each tick: its name, and what it does (its title, and the line under the row while it is pointed at).
  const TICKS = {
    horror: ['Horror night', 'Zombies: night and fog. The street lamps fail wave after wave. The church bell tolls before a big wave.'],
    hardcore: ['Hardcore rules', 'Team games: hits on your own team count. 60 health. No names above heads. No opponents on the map.'],
    awards: ['Dry awards', 'Teasing awards on the screens when a game ends.'],
    blood: ['Blood', 'A dark red splash where a hit lands. It dries and fades. A game with the look Paint has none. Every player can switch it off in the settings.'],
  };
  const ON = 'Everything here counts from the next game you start on this page. A game with the look Paint switches Part 2 off.';
  const OFF = 'For the evening\'s second half. Everything under it is off.';
  let view = null;
  const wanted = {}; // ticks pressed and not answered yet: shown as pressed meanwhile
  let told = null; // the server's answer when it refused: { text, until }
  let over = ''; // the tick pointed at

  const boxes = {};
  for (const [id, [name, what]] of Object.entries(TICKS)) {
    const label = document.createElement('label');
    label.className = 'switch';
    label.title = what;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = false;
    box.addEventListener('change', () => {
      wanted[id] = box.checked;
      ask({ tick: id, value: box.checked });
    });
    label.append(box, ` ${name}`);
    for (const [ev, on] of [['pointerenter', id], ['pointerleave', '']]) label.addEventListener(ev, () => ((over = on), draw()));
    boxes[id] = box;
    $('part2-ticks').append(label);
  }

  /** The switch or a tick, asked in its turn (presses.js): five ticks in a row are five. */
  const ask = window.hostPresses(async (change) => {
    let answered = true;
    try {
      const r = await fetch('/api/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'part2', ...change }), signal: AbortSignal.timeout(10_000) });
      const data = await r.json().catch(() => ({}));
      told = r.ok ? null : { text: data.error || `Refused (${r.status})`, until: Date.now() + 6000 };
      if (r.ok && view?.part2) { // shown at once; the next view (a second at most) has the server's own
        if ('on' in change) view.part2 = { on: change.on };
        else view.part2[change.tick] = change.value;
      }
    } catch {
      answered = false;
      for (const id of Object.keys(wanted)) delete wanted[id]; // what still waited is let go too
      told = { text: 'No answer from the server. Press again.', until: Date.now() + 6000 };
    }
    if (wanted[change.tick] === change.value) delete wanted[change.tick];
    draw();
    return answered;
  });

  function draw() {
    const p = view?.part2;
    row.hidden = !p;
    if (!p) return;
    const on = p.on === true;
    row.classList.toggle('on', on);
    $('part2-switch').textContent = on ? 'Part 2 (16+) is on' : 'Part 2 (16+) is off';
    $('part2-switch').classList.toggle('on', on);
    $('part2-switch').setAttribute('aria-pressed', String(on));
    $('part2-ticks').hidden = !on;
    for (const [id, box] of Object.entries(boxes)) box.checked = on && (wanted[id] ?? p[id]) === true;
    $('part2-line').textContent = told && Date.now() < told.until ? told.text : on ? (TICKS[over]?.[1] ?? ON) : OFF;
    $('chip-part2').hidden = !on;
    // What the game being played has of it (it keeps that to its end, whatever is ticked meanwhile).
    const now = (Array.isArray(p.now) ? p.now : []).filter((id) => Object.hasOwn(TICKS, id)).map((id) => TICKS[id][0]);
    $('part2-now').hidden = !now.length;
    $('part2-now').textContent = now.length ? `16+ in this game: ${now.join(', ')}.` : '';
  }

  document.addEventListener('hostview', (e) => {
    view = e.detail;
    draw();
  });
  $('part2-switch').addEventListener('click', () => ask({ on: view?.part2?.on !== true }));
})();
