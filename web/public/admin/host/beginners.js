// The tick "Help for beginners" on the host's screen, for Team against team (server/beginnerHelp.mjs): on by default, kept
// over a restart, and it works at once, in the game being played too. The server holds it and checks it (server/host.mjs op
// `beginners`: the admin's session, true or false, ten actions a second at most); this page shows the view's `beginners`
// and asks, in its turn (presses.js). Reads the host page's view from its `hostview` event (host.js).
(() => {
  const box = document.getElementById('beginners');
  if (!box) return;
  const label = box.closest('label');
  const WHAT = 'Team against team: a tagged player comes back near a teammate where no opponent sees them. After three times tagged in a row without a tag, hits on them count 40% less until their next tag. Not with hardcore rules, not in Steal the flag.';
  let wanted = null; // pressed and not answered yet: shown as pressed meanwhile
  let now = true;
  const draw = () => {
    box.checked = wanted ?? now;
  };
  const tell = (text) => {
    label.title = text;
    label.classList.toggle('bad', text !== WHAT);
  };
  const ask = window.hostPresses(async (body) => {
    let answered = true;
    try {
      const r = await fetch('/api/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
      const data = await r.json().catch(() => ({}));
      if (r.ok) now = body.on;
      tell(r.ok ? WHAT : data.error || `Refused (${r.status})`);
    } catch {
      answered = false;
      tell('No answer from the server. Press again.');
    }
    if (wanted === body.on || !answered) wanted = null;
    draw();
    return answered;
  });
  document.addEventListener('hostview', (e) => {
    now = e.detail?.beginners !== false;
    draw();
  });
  box.addEventListener('change', () => {
    wanted = box.checked;
    ask({ op: 'beginners', on: box.checked });
  });
  tell(WHAT);
})();
