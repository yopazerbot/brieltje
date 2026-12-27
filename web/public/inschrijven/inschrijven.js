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
      busy: 'Te veel inschrijvingen vanaf deze verbinding. Probeer het binnen het uur opnieuw, of mail naar yoshi@brieltje.be.', failed: 'Dat lukte niet. Controleer je verbinding en probeer opnieuw.',
      sending: 'Bezig…', copied: 'Gekopieerd', copy: 'Kopieer', gone: 'Deze inschrijving bestaat niet (meer).', cancelled: 'Je inschrijving is geannuleerd. Je gegevens zijn gewist.',
      sure: 'Zeker? Klik nog eens',
      place: 'Locatie', date: 'Datum', doors: 'Onthaal', plan: 'Programma', welcomeWhat: 'Materiaal opzetten, uitleg over het spel en kennismaken', food: 'Eten en drinken', foodWhat: 'Bar en frietjes', price: 'Prijs', priceWhat: 'Gratis, maar de plaatsen zijn beperkt', welcome: (t) => `Iedereen welkom vanaf ${t}`, tbd: 'Nog te bepalen', route: 'Route',
      part: (n) => `Deel ${n}`, partLc: (n) => `deel ${n}`, kids: 'kindvriendelijke spellen', adults: '16+ (met geweren)',
      signups: (n) => (n === 1 ? '1 inschrijving' : `${n} inschrijvingen`), and: 'en',
      name_: 'Naam', email_: 'E-mail', part_: 'Deel', role_: 'Als', sent: 'Ingeschreven op',
      player: 'Speler (één pc)', watcher: 'Toeschouwer',
      doneWhat: (p) => `Je inschrijving voor ${p} is ontvangen.`, linkFor: (n) => `Link voor deel ${n}`,
      status: {
        received: ['Ontvangen', 'We bekijken je inschrijving nog. Je krijgt een mail zodra ze bevestigd is, of als je op de wachtlijst staat.'],
        confirmed: ['Bevestigd', 'Je deelname is bevestigd. Tot dan!'],
        waitlist: ['Wachtlijst', 'Je staat op de wachtlijst. Komen er plaatsen vrij, dan laten we je dat ten laatste 3 dagen voor het evenement weten.'],
        declined: ['Geen plaats', 'Jammer genoeg hebben we geen plaats meer voor je.'],
        cancelled: ['Geannuleerd', 'Je gaf aan dat je niet kan komen. Bedankt om het te laten weten.'],
      },
      yes: 'Fijn! We rekenen op je.', no: 'Jammer. Je plaats gaat naar iemand anders. Bedankt om het te laten weten.',
    },
    en: {
      lastName: 'Please fill in your last name.', firstName: 'Please fill in your first name.', email: 'Please fill in a valid email address.',
      parts: 'Choose part 1, part 2 or both.', role: 'Choose player or spectator.',
      age: "Tick that you're 13 or older, or that an adult parent or guardian is signing you up and coming along.",
      duplicate: (p) => `Someone with this email address is already signed up for ${p}. One email address books one place per part.`,
      busy: 'Too many sign-ups from this connection. Please try again within the hour, or mail yoshi@brieltje.be.', failed: "That didn't work. Check your connection and try again.",
      sending: 'Sending…', copied: 'Copied', copy: 'Copy', gone: "This registration doesn't exist (any more).", cancelled: 'Your registration is cancelled. Your details have been removed.',
      sure: 'Sure? Click again to cancel',
      place: 'Place', date: 'Date', doors: 'Doors', plan: 'Programme', welcomeWhat: 'Setting up, how the games work, getting to know each other', food: 'Food and drinks', foodWhat: 'Bar and chips', price: 'Price', priceWhat: 'Free, but places are limited', welcome: (t) => `Everyone welcome from ${t}`, tbd: 'To be decided', route: 'Directions',
      part: (n) => `Part ${n}`, partLc: (n) => `part ${n}`, kids: 'child-friendly games', adults: '16+',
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
  let own = []; // from your own link: [{ id, token, data }], one per part
  let done = null; // after signing up: the parts and their links, for the thank-you in either language
  const setLang = (l) => {
    lang = l;
    document.documentElement.lang = l;
    document.title = l === 'nl' ? 'Inschrijven voor de game night · Brieltje' : 'Sign up for the game night · Brieltje';
    for (const b of document.querySelectorAll('.langs button')) b.setAttribute('aria-pressed', String(b.dataset.set === l));
    drawNight();
    if (own.length) drawOwn();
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
    // Under the poster: the bar and the chips, the price (Yoshi, 8 Dec 2026), as rows and not as a text.
    const more = [[t('food'), t('foodWhat')], [t('price'), t('priceWhat')]];
    // Under the poster the evening as a timeline (Yoshi, 11 Dec 2026: "Kan die timetable nog iets beter of duidelijker?"):
    // each moment's hour in a column of its own, what happens beside it; the doors (what happens from then on, Yoshi,
    // 9 Dec 2026), part 1 and part 2. The place, the food and the price follow as rows.
    const plan = $('plan');
    if (plan) {
      const step = (from, until, title, what, tag) => {
        const li = el('li', 'gn-step');
        const time = el('div', 'gn-when');
        time.append(el('b', '', from || t('tbd')));
        if (until) time.append(el('span', '', `– ${until}`));
        const body = el('div', 'gn-what');
        const head = el('b', '', title);
        if (tag) head.append(el('span', 'gn-age adult', tag));
        body.append(head, el('span', '', what));
        li.append(time, body);
        return li;
      };
      plan.replaceChildren(
        el('li', 'gn-plan-head', t('plan')),
        ...(doors ? [step(doors, '', t('doors'), t('welcomeWhat'))] : []),
        step(parts[0]?.from, parts[0]?.until, t('part')(1), t('kids').replace(/^./, (c) => c.toUpperCase())),
        step(parts[1]?.from, parts[1]?.until, t('part')(2), lang === 'nl' ? 'Met geweren' : 'With guns', '16+'),
      );
    }
    for (const box of document.querySelectorAll('[data-event]')) {
      const short = box.dataset.event === 'short';
      box.replaceChildren(...(short ? [rows[4], ...more] : rows).filter(([k, v]) => (v || k !== t('doors')) && !(short && (k === t('date') || k === t('doors')))).map(([k, v]) => {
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
    show($('jump'), night.open !== false);
    show($('form'), known && night.open !== false);
    for (const x of document.querySelectorAll('.gn-games')) show(x, true);
    show($('closed'), known && night.open === false);
  }
  // If the server can't be asked, the form shows: sending tells whether it is still open.
  const loadNight = () =>
    fetch('/api/gamenight').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
      if (d) night = d;
      known = true;
      drawNight();
    });

  /**
   * Your registration, from your own link: one card per part with its status, and under it "I'm coming"
   * (once confirmed) and "I can't come any more". One link can open both parts (Yoshi, 8 Dec 2026).
   */
  function drawOwn() {
    const first = own[0].data;
    $('own-who').textContent = `${first.firstName} ${first.lastName} \u00b7 ${first.email}`;
    $('own-list').replaceChildren(...own.map((o) => {
      const e = o.data;
      const watcher = e.role === 'watcher';
      const [label, text] = watcher && e.status !== 'cancelled' ? ['Toeschouwer', 'Je bent welkom zolang er plaats is in de zaal. Tot dan!'] : t('status')[e.status] ?? t('status').received;
      const card = el('div', `gn-own ${e.status}`);
      const head = el('div', 'gn-own-head');
      const time = span(night.parts?.[e.part - 1]);
      const title = el('b', '', e.part ? t('part')(e.part) : 'Toeschouwer');
      if (e.part && time) title.append(' ', el('span', 'time', time));
      head.append(title, el('span', `badge ${e.status}`, label));
      card.append(head, el('p', '', e.status === 'confirmed' && e.reply === 'yes' ? t('yes') : text));
      const actions = el('div', 'actions');
      const post = async (button, run) => {
        for (const b of actions.querySelectorAll('button')) b.disabled = true;
        const r = await run().catch(() => null);
        if (!r?.ok) {
          for (const b of actions.querySelectorAll('button')) b.disabled = false;
          return error('own-err', t('failed'));
        }
        error('own-err');
        return r;
      };
      const headers = { 'X-Gamenight-Token': o.token, 'Content-Type': 'application/json' };
      if (!watcher && e.status === 'confirmed' && e.reply !== 'yes') {
        const yes = el('button', 'btn good', 'Ik kom zeker');
        yes.type = 'button';
        yes.addEventListener('click', async () => {
          if (!(await post(yes, () => fetch(`/api/gamenight/${o.id}/reply`, { method: 'POST', headers, body: JSON.stringify({ answer: 'yes' }) })))) return;
          e.reply = 'yes';
          drawOwn();
        });
        actions.append(yes);
      }
      if (!watcher && e.status === 'confirmed') {
        const cal = el('a', 'btn ghost', 'Zet in mijn agenda');
        cal.href = `/api/gamenight/calendar.ics?parts=${e.part}`;
        actions.append(cal);
      }
      if (e.status !== 'cancelled' && e.status !== 'declined') {
        const no = el('button', 'btn ghost cancel', 'Ik kan niet komen');
        no.type = 'button';
        let armed = false;
        no.addEventListener('click', async () => {
          if (!armed) {
            armed = true;
            no.textContent = t('sure');
            return;
          }
          if (!(await post(no, () => fetch(`/api/gamenight/${o.id}`, { method: 'DELETE', headers })))) return;
          e.status = 'cancelled';
          drawOwn();
        });
        actions.append(no);
      }
      if (actions.children.length) card.append(actions);
      return card;
    }));
  }

  /** The thank-you: what came in. The own links come by mail (Yoshi, 8 Dec 2026), not on the page. */
  function drawDone() {
    const watcher = done.every((x) => !x.part);
    $('done-what').textContent = watcher ? 'Je bent ingeschreven als toeschouwer.' : t('doneWhat')(partsText(done.map((x) => x.part)));
    for (const n of document.querySelectorAll('#s-done [data-for]')) show(n, n.dataset.for === (watcher ? 'watcher' : 'player'));
  }

  // Dutch only (Yoshi, 8 Dec 2026: "inschrijven moet enkel in het Nederlands"). pick() stays for a later switch back.
  void pick;
  setLang('nl');

  // ---- your own registration, from the link (#mine=id.secret)
  // A mail's green button adds &antwoord=ja (confirm at once), its red one &antwoord=nee (ask, then cancel): Yoshi, 8 Dec 2026.
  const mine = /^#mine=(\d+\.[\w-]{20,64}(?:,\d+\.[\w-]{20,64}){0,3})(?:&antwoord=(ja|nee))?$/.exec(location.hash);
  if (mine) {
    show($('s-form'), false);
    show($('s-own'));
    const call = (o, path, method, body) => fetch(`/api/gamenight/${o.id}${path}`, { method, headers: { 'X-Gamenight-Token': o.token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).catch(() => null);
    /** The big line on top after an answer: 'good' or 'gone'. */
    const banner = (kind, title, text) => {
      const box = el('div', `gn-banner ${kind}`);
      box.append(el('b', '', title), el('span', '', text));
      $('own-banner').replaceChildren(box);
      show($('own-banner'));
    };
    const cancel = async (list) => {
      const done = await Promise.all(list.map(async (o) => ((await call(o, '', 'DELETE'))?.ok ? ((o.data.status = 'cancelled'), true) : false)));
      if (done.every(Boolean)) banner('gone', 'Je inschrijving is geannuleerd', 'Bedankt om het te laten weten. Zo krijgt iemand anders je plaats.');
      else error('own-err', t('failed'));
      show($('own-sure'), false);
      show($('own-list'));
      drawOwn();
    };
    const openOwn = () => Promise.all(mine[1].split(',').map(async (pair) => {
      const [id, token] = pair.split('.');
      const o = { id, token };
      const r = await call(o, '', 'GET');
      return { ...o, data: r?.ok ? await r.json().catch(() => null) : null, gone: r?.status === 404 || r?.status === 403 };
    })).then(async (all) => {
      // Only the server's own word says that one is gone. Without an answer (no network, a busy server) it is still there,
      // and so is the answer from the mail: both wait for the next try.
      const failed = all.some((o) => !o.data && !o.gone);
      show($('own-again'), failed);
      error('own-err', failed ? t('failed') : '');
      if (failed) return loadNight();
      own = all.filter((o) => o.data).sort((a, b) => a.data.part - b.data.part);
      if (!own.length) {
        error('own-err', t('gone'));
        return loadNight();
      }
      night = own[0].data.event;
      drawNight();
      // The answer is used once: a reload shows the registration, and doesn't answer again.
      history.replaceState(null, '', `${location.pathname}#mine=${mine[1]}`);
      const open = own.filter((o) => o.data.status !== 'cancelled' && o.data.status !== 'declined');
      if (mine[2] === 'ja') {
        const ask = own.filter((o) => o.data.status === 'confirmed' && o.data.role !== 'watcher');
        const ok = await Promise.all(ask.map(async (o) => o.data.reply === 'yes' || ((await call(o, '/reply', 'POST', { answer: 'yes' }))?.ok ? ((o.data.reply = 'yes'), true) : false)));
        if (ask.length && ok.every(Boolean)) banner('good', 'Top, je komt!', 'Bedankt om te bevestigen. We rekenen op je. Tot dan!');
        else if (ask.length) error('own-err', t('failed'));
      } else if (mine[2] === 'nee' && open.length) {
        // Sure? One press cancels; with two parts, both or one of them.
        const buttons = el('div', 'actions');
        const add = (label, cls, run) => {
          const b = el('button', `btn ${cls}`, label);
          b.type = 'button';
          b.addEventListener('click', async () => {
            for (const x of buttons.querySelectorAll('button')) x.disabled = true;
            await run();
          });
          buttons.append(b);
        };
        add(open.length > 1 ? 'Ja, annuleer beide delen' : 'Ja, annuleer', 'danger', () => cancel(open));
        if (open.length > 1) for (const o of open) add(`Alleen ${t('part')(o.data.part).toLowerCase()} annuleren`, 'ghost', () => cancel([o]));
        add('Nee, ik kom toch', 'ghost', async () => {
          show($('own-sure'), false);
          show($('own-list'));
        });
        $('own-sure').replaceChildren(el('h2', '', 'Kun je zeker niet komen?'), el('p', 'muted', 'Dan annuleren we je inschrijving en krijgt iemand anders je plaats.'), buttons);
        show($('own-sure'));
        show($('own-list'), false);
      }
      drawOwn();
    });
    $('own-again').addEventListener('click', () => { show($('own-again'), false); openOwn(); });
    openOwn();
    return;
  }
  loadNight();
  // The way from the place's note to what a laptop needs: open that question and go there.
  $('specs-link').addEventListener('click', () => { $('faq-laptop').open = true; });
  $('bring-specs')?.addEventListener('click', () => { $('faq-laptop').open = true; });

  // ---- checking and sending
  // The server's pattern (server/gamenight.mjs): no "gmail.com.", "gmail.com," or <brackets>, and no invisible characters.
  const validEmail = (v) => /^[^\s@<>()[\]\\,;:"]{1,64}@(?=[^@]{4,190}$)(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,24}$/u.test(v);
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
  // Part 2 is 16+ (Yoshi, 9 Dec 2026): whoever ticks it says "I'm 16 or older" themselves, no parent or guardian instead.
  // A tick given for the other sentence doesn't count for the new one, so it comes off when the sentence changes.
  const AGE = { 13: ['Ik ben 13 jaar of ouder, of een meerderjarige ouder of voogd schrijft mij in en komt met mij mee.', null], 16: ['Ik ben 16 jaar of ouder.', 'Vink aan dat je 16 jaar of ouder bent. Deel 2 is 16+.'] };
  let ageOf = 13;
  const drawAge = () => {
    const now = document.querySelector('input[name="role"]:checked')?.value === 'player' && document.querySelector('input[name="part"][value="2"]').checked ? 16 : 13;
    if (now === ageOf) return;
    ageOf = now;
    $('age-text').textContent = AGE[now][0];
    $('age').checked = false;
    error('age-err');
  };
  for (const x of document.querySelectorAll('input[name="part"], input[name="role"]')) x.addEventListener('change', drawAge);
  // A form the browser fills back in (Back, a reload, a phone that brings a closed tab back) keeps its ticks but not
  // what they showed: draw the role's block and the age sentence again from the ticks.
  const redraw = () => { drawRole(); drawAge(); };
  redraw();
  addEventListener('pageshow', redraw);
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
    redraw();
    const lastName = $('last').value.trim();
    const firstName = $('first').value.trim();
    const email = $('email').value.replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '').trim(); // invisible and direction marks, as the server drops them
    const parts = chosen('part').map(Number);
    const [role] = chosen('role');
    const checks = [
      ['first', !!firstName, 'firstName'],
      ['last', !!lastName, 'lastName'],
      ['email', validEmail(email), 'email'],
    ];
    for (const [id, ok, msg] of checks) {
      $(id).classList.toggle('bad', !ok);
      error(`${id}-err`, ok ? '' : t(msg));
    }
    const player = role === 'player';
    error('role-err', role ? '' : t('role'));
    error('parts-err', !player || parts.length ? '' : t('parts'));
    error('age-err', $('age').checked ? '' : AGE[ageOf][1] ?? t('age'));
    if (!role) return document.querySelector('input[name="role"]').focus();
    const first = checks.find(([, ok]) => !ok);
    if (first) return $(first[0]).focus();
    if (player && !parts.length) return document.querySelector('input[name="part"]').focus();
    if (!$('age').checked) return $('age').focus();
    const send = $('send');
    send.disabled = true;
    send.textContent = t('sending');
    try {
      const body = { lastName, firstName, email, parts: player ? parts : [], role, age: true, age16: ageOf === 16, lang, trap: $('leave-empty').value, box: $('leave-off').checked, ms: Math.round(performance.now()) };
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
        // Closed while this page was open: the note that says so, in view and read out.
        night.open = false;
        drawNight();
        $('closed').tabIndex = -1;
        $('closed').scrollIntoView({ block: 'center', behavior: 'smooth' });
        $('closed').focus({ preventScroll: true });
        return;
      }
      if (r.status === 400) {
        // The server refused one field: say which, next to it, instead of "check your connection".
        const d = await r.json().catch(() => ({}));
        const at = { firstName: ['first', 'firstName'], lastName: ['last', 'lastName'], email: ['email', 'email'] }[d.error];
        if (at) {
          $(at[0]).classList.add('bad');
          error(`${at[0]}-err`, t(at[1]));
          $(at[0]).focus();
        } else if (d.error === 'age') {
          error('age-err', AGE[ageOf][1] ?? t('age'));
          $('age').focus();
        } else if (d.error === 'parts' || d.error === 'role') error(`${d.error}-err`, t(d.error));
        else throw new Error('failed');
        return restore();
      }
      if (!r.ok) throw new Error('failed');
      const { entries } = await r.json();
      done = entries.map((x) => ({ part: x.part, link: `${location.origin}/inschrijven/#mine=${x.id}.${x.token}` }));
      if (!done.length) done = (player ? parts : [0]).map((p) => ({ part: p, link: '' })); // an answer without entries: show what was sent
      $('done-name').textContent = firstName;
      $('done-email').textContent = email;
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
