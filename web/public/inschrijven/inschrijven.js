// The game night page (server/gamenight.mjs answers it): the night's date, doors, parts and place as the
// admin set them, the form (one part or both, player or spectator), then a thank-you with a private
// link per part to look at or cancel the registration later. A mail's link opens the same page: it
// shows the status, and once confirmed asks "are you coming?". Links carry their secret after the # so
// it never reaches a server log; the page sends it in a header. Dutch or English, as the game.
(() => {
  const $ = (id) => document.getElementById(id);
  const T = {
    nl: {
      lastName: 'Vul je naam in.', firstName: 'Vul je voornaam in.', email: 'Vul een geldig e-mailadres in.',
      parts: 'Kies deel 1, deel 2 of allebei.', role: 'Kies speler of toeschouwer.',
      age: 'Vink aan dat je 13 jaar of ouder bent, of dat een meerderjarige ouder of voogd je inschrijft en meekomt.',
      duplicate: (p) => `Met dit e-mailadres is al iemand ingeschreven voor ${p}. Eén e-mailadres reserveert één plaats per deel.`,
      busy: 'Even te veel inschrijvingen. Probeer het over een paar minuten opnieuw.', failed: 'Dat lukte niet. Controleer je verbinding en probeer opnieuw.',
      sending: 'Bezig…', copied: 'Gekopieerd', copy: 'Kopieer', gone: 'Deze inschrijving bestaat niet (meer).', cancelled: 'Je inschrijving is geannuleerd. Je gegevens zijn gewist.',
      sure: 'Zeker? Klik nog eens om te annuleren',
      place: 'Locatie', date: 'Datum', doors: 'Onthaal', welcome: (t) => `Iedereen welkom vanaf ${t}`, tbd: 'Nog te bepalen', route: 'Route',
      part: (n) => `Deel ${n}`, partLc: (n) => `deel ${n}`, kids: 'kindvriendelijke spellen', adults: 'eerder voor volwassenen',
      signups: (n) => (n === 1 ? '1 inschrijving' : `${n} inschrijvingen`), and: 'en',
      name_: 'Naam', email_: 'E-mail', part_: 'Deel', role_: 'Als', sent: 'Ingeschreven op',
      player: 'Speler (één pc)', watcher: 'Toeschouwer',
      doneWhat: (p) => `Je inschrijving voor ${p} is ontvangen.`, linkFor: (n) => `Link voor deel ${n}`,
      status: {
        received: ['Ontvangen', 'We bekijken je inschrijving nog. Je krijgt een mail zodra ze bevestigd is, of als je op de wachtlijst staat.'],
        confirmed: ['Bevestigd', 'Je deelname is bevestigd. Tot dan!'],
        waitlist: ['Wachtlijst', 'Je staat op de wachtlijst. Komen er plaatsen vrij, dan laten we je dat ten laatste 3 dagen voor het evenement weten.'],
        declined: ['Geen plaats', 'Jammer genoeg hebben we geen plaats meer voor je.'],
        cancelled: ['Geannuleerd', 'Je gaf aan dat je niet kan komen. Je plaats gaat naar iemand anders.'],
      },
      yes: 'Fijn! We rekenen op je.', no: 'Jammer. Je plaats gaat naar iemand anders. Bedankt om het te laten weten.',
    },
    en: {
      lastName: 'Please fill in your last name.', firstName: 'Please fill in your first name.', email: 'Please fill in a valid email address.',
      parts: 'Choose part 1, part 2 or both.', role: 'Choose player or spectator.',
      age: "Tick that you're 13 or older, or that an adult parent or guardian is signing you up and coming along.",
      duplicate: (p) => `Someone with this email address is already signed up for ${p}. One email address books one place per part.`,
      busy: 'Too many sign-ups right now. Please try again in a few minutes.', failed: "That didn't work. Check your connection and try again.",
      sending: 'Sending…', copied: 'Copied', copy: 'Copy', gone: "This registration doesn't exist (any more).", cancelled: 'Your registration is cancelled. Your details have been removed.',
      sure: 'Sure? Click again to cancel',
      place: 'Place', date: 'Date', doors: 'Doors', welcome: (t) => `Everyone welcome from ${t}`, tbd: 'To be decided', route: 'Directions',
      part: (n) => `Part ${n}`, partLc: (n) => `part ${n}`, kids: 'child-friendly games', adults: 'more for grown-ups',
      signups: (n) => (n === 1 ? '1 registration' : `${n} registrations`), and: 'and',
      name_: 'Name', email_: 'Email', part_: 'Part', role_: 'As', sent: 'Signed up on',
      player: 'Player (one PC)', watcher: 'Spectator',
      doneWhat: (p) => `Your registration for ${p} has come in.`, linkFor: (n) => `Link for part ${n}`,
      status: {
        received: ['Received', "We're still going through the registrations. You'll get an email once yours is confirmed, or if you're on the waiting list."],
        confirmed: ['Confirmed', 'Your place is confirmed. See you there!'],
        waitlist: ['Waiting list', "You're on the waiting list. If places come free, we'll let you know at the latest 3 days before the event."],
        declined: ['No place', "Sadly we don't have a place for you."],
        cancelled: ['Cancelled', "You told us you can't come. Your place goes to someone else."],
      },
      yes: "Great! We're counting on you.", no: 'Too bad. Your place goes to someone else. Thank you for letting us know.',
    },
  };
  let lang = 'nl';
  const t = (k) => T[lang][k];
  const el = (tag, cls, text) => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text !== undefined) x.textContent = text;
    return x;
  };
  const show = (e, on = true) => (e.hidden = !on);
  const error = (id, text) => {
    const e = $(id);
    e.textContent = text || '';
    show(e, !!text);
  };
  /** "part 1 and part 2". */
  const partsText = (ps) => ps.map((p) => t('partLc')(p)).join(` ${t('and')} `);

  // ---- language: ?lang=, else the game's choice, else the browser's
  const pick = () => {
    const asked = new URLSearchParams(location.search).get('lang');
    if (asked === 'nl' || asked === 'en') return asked;
    try {
      const saved = localStorage.getItem('briel.lang');
      if (saved === 'nl' || saved === 'en') return saved;
    } catch {
      // storage blocked
    }
    return /^en\b/i.test(navigator.language || '') ? 'en' : 'nl';
  };
  // As the admin set them, drawn again when the language changes.
  let night = { place: '', date: '', doors: '', parts: [{ from: '', until: '', signups: 0 }, { from: '', until: '', signups: 0 }], open: true };
  let known = false; // whether the server said yet if the registrations are open
  let ownEntry = null;
  let done = null; // after signing up: the parts and their links, for the thank-you in either language
  const setLang = (l) => {
    lang = l;
    document.documentElement.lang = l;
    document.title = l === 'nl' ? 'Inschrijven voor de game night · Brieltje' : 'Sign up for the game night · Brieltje';
    for (const b of document.querySelectorAll('.langs button')) b.setAttribute('aria-pressed', String(b.dataset.set === l));
    drawNight();
    if (ownEntry) drawOwn(ownEntry);
    if (done) drawDone();
  };
  for (const b of document.querySelectorAll('.langs button')) b.addEventListener('click', () => setLang(b.dataset.set));

  // ---- the night: date, doors, the two parts, place; "to be decided" for what the admin hasn't set
  /** A date of the server's calendar (YYYY-MM-DD), drawn at noon UTC in UTC: no time zone can shift it. */
  const day = (d) => {
    const [y, m, n] = d.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, n, 12)).toLocaleDateString(lang === 'nl' ? 'nl-BE' : 'en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  const span = (p) => (p?.from && p?.until ? `${p.from} – ${p.until}` : p?.from || '');
  function drawNight() {
    const { place, date, doors, parts = [] } = night;
    const placeBox = () => {
      if (!place) return '';
      const box = document.createDocumentFragment();
      const route = el('a', 'route', t('route'));
      // The pin Yoshi chose for the hall's entrance (8 Dec 2026), without the tracking parameters of the shared link.
      route.href = 'https://www.google.com/maps/place/50.966197,3.928587/@50.966197,3.928587,19z';
      route.target = '_blank';
      route.rel = 'noopener noreferrer';
      box.append(el('span', '', place), ' ', route);
      return box;
    };
    const rows = [
      [t('date'), date ? day(date) : ''],
      [t('doors'), doors ? t('welcome')(doors) : ''],
      [t('part')(1), span(parts[0]) ? `${span(parts[0])} · ${t('kids')}` : ''],
      [t('part')(2), span(parts[1]) ? `${span(parts[1])} · ${t('adults')}` : ''],
      [t('place'), placeBox()],
    ];
    for (const box of document.querySelectorAll('[data-event]')) {
      box.replaceChildren(...rows.filter(([k, v]) => v || k !== t('doors')).map(([k, v]) => {
        const row = el('div');
        const dd = el('dd', v ? '' : 'tbd');
        if (!v) dd.textContent = t('tbd');
        else if (typeof v === 'string') dd.textContent = v;
        else dd.append(v.cloneNode(true));
        row.append(el('dt', '', k), dd);
        return row;
      }));
    }
    for (const n of [1, 2]) {
      for (const x of document.querySelectorAll(`[data-part-time="${n}"]`)) x.textContent = span(parts[n - 1]);
    }
    // The poster-like top: the date and the doors as the admin set them.
    for (const x of document.querySelectorAll('[data-hero-date]')) {
      if (date) {
        const [y, m, n] = date.split('-').map(Number);
        x.textContent = new Date(Date.UTC(y, m - 1, n, 12)).toLocaleDateString('nl-BE', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
      }
    }
    for (const x of document.querySelectorAll('[data-hero-doors]')) if (doors) x.textContent = `Vanaf ${doors}`;
    show($('signup-title'), night.open !== false);
    show($('form'), known && night.open !== false);
    show($('intro'), night.open !== false);
    show($('closed'), known && night.open === false);
  }
  // If the server can't be asked, the form shows: sending tells whether it is still open.
  const loadNight = () =>
    fetch('/api/gamenight').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
      if (d) night = d;
      known = true;
      drawNight();
    });

  /** Your registration: its status, then what was sent as labelled rows. */
  function drawOwn(e) {
    // A spectator isn't confirmed or asked: welcome while the hall has room (Yoshi, 8 Dec 2026).
    const [label, text] = e.role === 'watcher' && e.status !== 'cancelled' ? ['Toeschouwer', 'Je bent welkom zolang er plaats is in de zaal. Tot dan!'] : t('status')[e.status] ?? t('status').received;
    const state = $('own-state');
    const badge = el('b', `badge ${e.status}`, label);
    state.replaceChildren(badge, ' ', el('span', '', text));
    if (e.status === 'confirmed' && e.reply) state.append(el('p', 'muted', t(e.reply === 'yes' ? 'yes' : 'no')));
    show(state);
    show($('own-ask'), e.role !== 'watcher' && e.status === 'confirmed' && e.reply !== 'yes');
    show($('own-cancel'), e.status !== 'cancelled');
    const list = el('div', 'own');
    const row = (k, v) => {
      const r = el('div', 'own-row');
      r.append(el('div', 'own-k', k), el('div', 'own-v', v));
      list.append(r);
    };
    row(t('name_'), `${e.firstName} ${e.lastName}`);
    row(t('email_'), e.email);
    if (e.part) row(t('part_'), `${t('part')(e.part)}${span(night.parts?.[e.part - 1]) ? `, ${span(night.parts[e.part - 1])}` : ''}`);
    row(t('role_'), t(e.role === 'watcher' ? 'watcher' : 'player'));
    if (e.at) row(t('sent'), new Date(e.at).toLocaleString(lang === 'nl' ? 'nl-BE' : 'en-GB', { dateStyle: 'long', timeStyle: 'short' }));
    $('own-body').replaceChildren(list);
  }

  /** The thank-you: what came in, and a link per part to keep. */
  function drawDone() {
    const watcher = done.every((x) => !x.part);
    $('done-what').textContent = watcher ? 'Je bent ingeschreven als toeschouwer.' : t('doneWhat')(partsText(done.map((x) => x.part)));
    for (const n of document.querySelectorAll('#s-done [data-for]')) show(n, n.dataset.for === (watcher ? 'watcher' : 'player'));
    $('links').replaceChildren(...done.map((x) => {
      const wrap = el('div', 'link-part');
      const input = el('input');
      input.type = 'text';
      input.readOnly = true;
      input.value = x.link;
      input.setAttribute('aria-label', x.part ? t('linkFor')(x.part) : 'Je link');
      const copy = el('button', 'btn ghost', t('copy'));
      copy.type = 'button';
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(input.value);
        } catch {
          input.select();
        }
        copy.textContent = t('copied');
      });
      const box = el('div', 'linkbox');
      box.append(input, copy);
      wrap.append(el('p', 'small muted', x.part ? t('linkFor')(x.part) : 'Je link'), box);
      return wrap;
    }));
  }

  // Dutch only (Yoshi, 8 Dec 2026: "inschrijven moet enkel in het Nederlands"). pick() stays for a later switch back.
  void pick;
  setLang('nl');

  // ---- your own registration, from the link (#mine=id.secret)
  const mine = /^#mine=(\d+)\.([\w-]{20,64})$/.exec(location.hash);
  if (mine) {
    show($('s-form'), false);
    show($('s-own'));
    const [, id, token] = mine;
    const headers = { 'X-Gamenight-Token': token };
    fetch(`/api/gamenight/${id}`, { headers }).then(async (r) => {
      if (!r.ok) throw new Error('gone');
      ownEntry = await r.json();
      night = ownEntry.event;
      drawNight();
      drawOwn(ownEntry);
    }).catch(() => {
      error('own-err', t('gone'));
      show($('own-cancel'), false);
      loadNight();
    });
    for (const b of document.querySelectorAll('[data-answer]')) {
      b.addEventListener('click', async () => {
        for (const x of document.querySelectorAll('[data-answer]')) x.disabled = true;
        const r = await fetch(`/api/gamenight/${id}/reply`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ answer: b.dataset.answer }) }).catch(() => null);
        for (const x of document.querySelectorAll('[data-answer]')) x.disabled = false;
        if (!r?.ok) return error('own-err', t('failed'));
        error('own-err');
        Object.assign(ownEntry, await r.json());
        drawOwn(ownEntry);
      });
    }
    let armed = false;
    $('cancel').addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        $('cancel').textContent = t('sure');
        return;
      }
      $('cancel').disabled = true;
      const r = await fetch(`/api/gamenight/${id}`, { method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' } }).catch(() => null);
      if (r?.ok) {
        ownEntry = null;
        error('own-err');
        show($('own-state'), false);
        show($('own-ask'), false);
        $('own-body').replaceChildren(el('p', 'note', t('cancelled')));
        show($('own-cancel'), false);
        history.replaceState(null, '', location.pathname);
      } else {
        $('cancel').disabled = false;
        error('own-err', t('failed'));
      }
    });
    return;
  }
  loadNight();

  // ---- checking and sending
  const validEmail = (v) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(v);
  const chosen = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((x) => x.value);
  for (const k of ['last', 'first', 'email']) $(k).addEventListener('input', () => { $(k).classList.remove('bad'); error(`${k}-err`); });
  for (const x of document.querySelectorAll('input[name="part"]')) x.addEventListener('change', () => error('parts-err'));
  // The role first: only a player chooses a part and sees what a laptop needs (Yoshi, 8 Dec 2026).
  const drawRole = () => {
    const [role] = chosen('role');
    show($('player-only'), role === 'player');
    for (const n of document.querySelectorAll('#form [data-for]')) show(n, n.dataset.for === role || (n.dataset.for === 'player' && !role && n.id === 'email-help'));
  };
  for (const x of document.querySelectorAll('input[name="role"]')) x.addEventListener('change', () => { error('role-err'); drawRole(); });
  drawRole();
  $('age').addEventListener('change', () => error('age-err'));
  const restore = () => {
    const send = $('send');
    send.disabled = false;
    send.replaceChildren(...[['nl', 'Inschrijven'], ['en', 'Sign up']].map(([l, s]) => {
      const x = el('span', '', s);
      x.dataset.lang = l;
      return x;
    }));
  };
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    error('send-err');
    const lastName = $('last').value.trim();
    const firstName = $('first').value.trim();
    const email = $('email').value.trim();
    const parts = chosen('part').map(Number);
    const [role] = chosen('role');
    const checks = [
      ['last', !!lastName, 'lastName'],
      ['first', !!firstName, 'firstName'],
      ['email', validEmail(email), 'email'],
    ];
    for (const [id, ok, msg] of checks) {
      $(id).classList.toggle('bad', !ok);
      error(`${id}-err`, ok ? '' : t(msg));
    }
    const player = role === 'player';
    error('role-err', role ? '' : t('role'));
    error('parts-err', !player || parts.length ? '' : t('parts'));
    error('age-err', $('age').checked ? '' : t('age'));
    if (!role) return document.querySelector('input[name="role"]').focus();
    const first = checks.find(([, ok]) => !ok);
    if (first) return $(first[0]).focus();
    if (player && !parts.length) return document.querySelector('input[name="part"]').focus();
    if (!$('age').checked) return $('age').focus();
    const send = $('send');
    send.disabled = true;
    send.textContent = t('sending');
    try {
      const body = { lastName, firstName, email, parts: player ? parts : [], role, age: true, lang, website: $('website').value };
      const r = await fetch('/api/gamenight', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (r.status === 429) throw new Error('busy');
      if (r.status === 409) {
        const d = await r.json().catch(() => ({}));
        if (d.error === 'duplicate') {
          $('email').classList.add('bad');
          error('email-err', t('duplicate')(partsText(d.parts || [])));
          $('email').focus();
          return restore();
        }
        // Closed while this page was open.
        night.open = false;
        drawNight();
        scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (!r.ok) throw new Error('failed');
      const { entries } = await r.json();
      done = entries.map((x) => ({ part: x.part, link: `${location.origin}/inschrijven/#mine=${x.id}.${x.token}` }));
      if (!done.length) done = (player ? parts : [0]).map((p) => ({ part: p, link: '' })); // the trap field's answer: nothing kept
      $('done-name').textContent = firstName;
      drawDone();
      show($('s-form'), false);
      show($('s-done'));
      $('s-done').querySelector('h1').focus();
    } catch (err) {
      error('send-err', t(err.message === 'busy' ? 'busy' : 'failed'));
      restore();
    }
  });
})();
