// One swap that evens the teams, on the host's screen (server/evenTeams.mjs, server/host.mjs `even`). After a team game the
// server compares tonight's two teams by what everyone in them did (tags, and half the assists, a minute), and names the two
// players whose change of places evens them. This page shows that and asks: "Swap these two" or "Leave the teams". It sends
// one POST /api/host { op: 'even', a, b, go } (the admin's session, same-origin JSON); the server works it out again and
// refuses a swap that is not the one it names now. Only the host sees it: no name goes to a player's page or the hall
// screen. Reads the host page's view from its `hostview` event (host.js). Text goes in with textContent only.
(() => {
  const $ = (id) => document.getElementById(id);
  const box = $('even');
  if (!box) return;
  const NAMES = { blue: 'Blue', red: 'Red', green: 'Green', purple: 'Purple' };
  let view = null;
  let busy = false;
  let note = null; // what the last press did: { text, until }
  let drawn = '';

  const el = (tag, text = '', cls = '') => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  /** One bar: both teams' sums, in their colours, with a line at the half. */
  const bar = (label, [x, y], teams) => {
    const line = el('div', '', 'even-bar');
    for (const [i, v] of [x, y].entries()) {
      const part = el('span', v.toFixed(1));
      part.style.flex = `${v} 0 0`;
      part.style.background = teams[i].color;
      line.append(part);
    }
    return [el('span', label), line];
  };

  function draw() {
    const said = note && Date.now() < note.until ? note.text : '';
    const e = view?.even ?? null;
    const teams = view?.board?.teams ?? [];
    const now = JSON.stringify([said, e, busy, teams.map((t) => t.color)]);
    if (now === drawn) return; // as it stands: a button under the pointer is not made again
    drawn = now;
    box.hidden = !said && !(e && teams.length === 2);
    if (box.hidden) return;
    const [blue, red] = teams.map((t) => NAMES[t.id] ?? t.id);
    $('even-bars').hidden = $('even-what').hidden = !!said;
    $('even-go').hidden = !!said || !e.swap;
    $('even-leave').hidden = !!said;
    $('even-go').disabled = $('even-leave').disabled = busy;
    if (said) return void $('even-line').replaceChildren(said);
    const strong = e.sums[0] >= e.sums[1] ? blue : red;
    const [p, q] = e.swap ?? [];
    $('even-line').replaceChildren(...(e.swap
      ? [`${strong} is stronger tonight. Swap `, el('b', p), ` (${blue}) and `, el('b', q), ` (${red})?`]
      : [Math.abs(e.sums[0] - e.sums[1]) <= 0.061 * (e.sums[0] + e.sums[1]) ? 'The teams are even tonight.' : `${strong} is stronger tonight. No single swap evens it.`]));
    $('even-leave').textContent = e.swap ? 'Leave the teams' : 'OK';
    $('even-bars').replaceChildren(...bar(e.swap ? 'Now' : 'Tonight', e.sums, teams), ...(e.after ? bar('Then', e.after, teams) : []));
  }

  async function answer(go) {
    if (busy || !view?.even) return;
    const [a, b] = view.even.swap ?? [];
    busy = true;
    draw();
    try {
      const r = await fetch('/api/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(go ? { op: 'even', a, b, go } : { op: 'even', go }) });
      const data = await r.json().catch(() => ({}));
      if (r.ok) view = { ...view, even: null };
      if (go || !r.ok) note = { text: r.ok ? `${a} and ${b} changed places.` : data.error || `Refused (${r.status})`, until: Date.now() + 5000 };
    } catch {
      note = { text: 'No answer from the server', until: Date.now() + 5000 };
    } finally {
      busy = false;
      draw();
    }
  }
  $('even-go').addEventListener('click', () => answer(true));
  $('even-leave').addEventListener('click', () => answer(false));
  document.addEventListener('hostview', (e) => {
    view = e.detail;
    draw();
  });
})();
