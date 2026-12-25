// Zombies in rooms on the host's screen (server/nightRooms.mjs, server/duel.mjs kind 'rooms'): one button deals everyone
// who is here over two to four rooms, evenly mixed by tonight's points, and starts it. What it would deal now comes from
// the server (the view's `deal`), so this page does no sums of its own. The place, the rooms, the minutes and whether the
// host plays too are remembered in this browser (localStorage briel.host.rooms), a convenience only. It sends one
// POST /api/host { op: 'start', kind: 'rooms', ... } (the admin's session, same-origin JSON), which the server checks
// again. Reads the host page's view from its `hostview` event (host.js). Text goes in with textContent only.
(() => {
  const $ = (id) => document.getElementById(id);
  const box = $('rooms-box');
  if (!box) return;
  // The Sparrenhof first (server/host.mjs entry has it as its own first choice too).
  const PLACES = { sparrenhof: 'Sparrenhof', house: 'The house', bungalow: 'The bungalow', church: 'The church square', molenhoek: 'Molenhoek', molenhoek_mid: 'Molenhoek, middle', molenhoek_end: 'Molenhoek, end' };
  const COUNTS = { '': 'As few as hold everyone', 2: '2 rooms', 3: '3 rooms', 4: '4 rooms' };
  const LEAST = 4; // people (server/nightRooms.mjs roomsFor): the server refuses fewer
  const kept = (() => {
    try {
      return JSON.parse(localStorage.getItem('briel.host.rooms')) ?? {};
    } catch {
      return {};
    }
  })();
  let view = null;
  let busy = false;
  let note = null; // what the last press did: { text, until }

  const options = (sel, list, now) => sel.replaceChildren(...Object.entries(list).sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0)).map(([k, text]) => {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = text;
    o.selected = k === now;
    return o;
  }));
  options($('rooms-place'), PLACES, Object.hasOwn(PLACES, kept.place) ? kept.place : 'sparrenhof');
  options($('rooms-count'), COUNTS, Object.hasOwn(COUNTS, kept.rooms) ? kept.rooms : '');
  $('rooms-minutes').value = Number.isInteger(kept.minutes) ? kept.minutes : '';
  $('rooms-host').checked = kept.host !== false;
  box.open = kept.open !== false;

  const minutes = () => ($('rooms-minutes').value.trim() ? Number($('rooms-minutes').value) : null);
  const keep = () => {
    try {
      localStorage.setItem('briel.host.rooms', JSON.stringify({ place: $('rooms-place').value, rooms: $('rooms-count').value, minutes: minutes(), host: $('rooms-host').checked, open: box.open }));
    } catch {
      // storage blocked
    }
  };
  const list = (sizes) => (sizes.length < 2 ? String(sizes[0] ?? 0) : `${sizes.slice(0, -1).join(', ')} and ${sizes.at(-1)}`);

  /** The line over the button: who would be dealt now, in which rooms; or why it can't start. */
  function draw() {
    const deal = view?.deal;
    box.hidden = !deal;
    if (!deal) return;
    $('rooms-host-label').hidden = !deal.host; // the host is not in the game: nobody to leave out
    const plan = $('rooms-host').checked || !deal.host ? deal.all : deal.rest;
    // A number of rooms that would put more than eight in one isn't offered (the server would open more).
    for (const o of $('rooms-count').options) o.disabled = o.value !== '' && plan.n >= LEAST && plan.sizes[Number(o.value) - 1].length !== Number(o.value);
    const sizes = plan.sizes[$('rooms-count').value ? Number($('rooms-count').value) - 1 : 0];
    const m = minutes();
    const on = view.duel?.kind === 'rooms';
    const why = on ? 'On now. Stop the game ends it for every room.'
      : view.duel ? 'The Zombies duel is on. Stop it first.'
      : view.countdown ? 'A game is about to start.'
      : plan.n < LEAST ? `It needs at least ${LEAST} people in the game. Now: ${plan.n}.`
      : m !== null && !(Number.isInteger(m) && m >= 1 && m <= 30) ? 'Minutes: 1 to 30, or empty for 20.'
      : '';
    $('rooms-go').disabled = busy || !!why;
    if (note && Date.now() < note.until) return void ($('rooms-line').textContent = note.text);
    $('rooms-line').textContent = why || `${plan.n} people now${deal.host && $('rooms-host').checked ? ', you too' : ''}: ${sizes.length} rooms of ${list(sizes)}. ${view.board?.games ? "Mixed by tonight's points." : 'Mixed at random: no points yet tonight.'}`;
  }

  document.addEventListener('hostview', (e) => {
    view = e.detail;
    draw();
  });
  for (const id of ['rooms-place', 'rooms-count', 'rooms-minutes', 'rooms-host']) $(id).addEventListener(id === 'rooms-minutes' ? 'input' : 'change', () => (keep(), draw()));
  box.addEventListener('toggle', keep);

  $('rooms-go').addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    draw();
    try {
      const body = { op: 'start', kind: 'rooms', place: $('rooms-place').value, rooms: Number($('rooms-count').value) || null, minutes: minutes(), host: $('rooms-host').checked };
      const r = await fetch('/api/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await r.json().catch(() => ({}));
      note = { text: r.ok ? 'Starting in 10 seconds. Call off the countdown stops it.' : data.error || `Refused (${r.status})`, until: Date.now() + 6000 };
    } catch {
      note = { text: 'No answer from the server', until: Date.now() + 6000 };
    } finally {
      busy = false;
      draw();
    }
  });
})();
