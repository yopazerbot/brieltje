// The zombies' clothes on the host's screen: by wave as in every Zombies game (shared/crews.mjs), always the usual ones, or one
// crew in every wave. For the games started on this page, in both parts of the evening. The server holds it and checks it
// (server/host.mjs `clothes`: the admin's session, one of the four words, ten actions a second at most); this page shows the
// view's `clothes` and asks, POST /api/host { op: 'clothes', value }. Reads the host page's view from its `hostview` event
// (host.js). Text goes in with textContent only.
(() => {
  const pick = document.getElementById('clothes');
  const line = document.getElementById('clothes-line');
  if (!pick || !line) return;
  const CHOICES = {
    waves: ['By wave (as everywhere)', 'The usual zombies, and from wave 4 on now and then the beach crew or the night shift.'],
    usual: ['Usual only', 'The usual zombies in every wave.'],
    beach: ['Beach crew', 'Every wave in swimwear, but not the runners.'],
    ward: ['Night shift', 'Every wave as the staff and the patients of a hospital, but not the runners.'],
  };
  let now = null;
  let busy = false;
  let told = null; // the server's answer when it refused: { text, until }
  for (const [id, [name]] of Object.entries(CHOICES)) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = name;
    pick.append(o);
  }

  function draw() {
    pick.closest('.clothes').hidden = !now;
    if (!now) return;
    if (!busy && document.activeElement !== pick) pick.value = now;
    line.textContent = told && Date.now() < told.until ? told.text : `${CHOICES[now][1]} From the next Zombies game you start here.`;
  }

  document.addEventListener('hostview', (e) => {
    if (busy) return;
    now = Object.hasOwn(CHOICES, e.detail?.clothes) ? e.detail.clothes : null;
    draw();
  });
  pick.addEventListener('change', async () => {
    if (busy) return;
    const value = pick.value;
    busy = true;
    try {
      const r = await fetch('/api/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'clothes', value }) });
      const data = await r.json().catch(() => ({}));
      told = r.ok ? null : { text: data.error || `Refused (${r.status})`, until: Date.now() + 6000 };
      if (r.ok) now = value; // shown at once; the next view (a second at most) has the server's own
    } catch {
      told = { text: 'No answer from the server', until: Date.now() + 6000 };
    } finally {
      busy = false;
      if (now) pick.value = now; // refused: back to what the server has
      draw();
    }
  });
})();
