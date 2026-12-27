// The scoreboard for a big screen at the meetup (brieltje.be/admin/scores): the multiplayer game's
// scores, the round and the game being played, live from the admin stream (server/stats.mjs, event
// "board"), in Dutch or English. Admin only: the stream needs the admin's session. Names are what
// players typed, so everything is put on the page as text, never as HTML. At a LAN night (server/host.mjs) the
// "Tonight" button shows the evening's scoreboard instead: the teams' totals and everyone's points, with tonight's best
// route times beside them (guests too); pressed again, "All-time": the all-time boards (Zombies,
// three routes, the jumping course, the party games; accounts only) from the public GET /api/boards and /api/scores,
// fetched when shown and each minute. Everything from the server is checked (route ids looked up in this page's own
// list, times and counts in range) and goes in as text. The footer shows the address this screen was opened on, which
// is the one players type on a local server.
(() => {
  const $ = (id) => document.getElementById(id);
  const T = {
    nl: {
      free: 'Vrij spel', hide: 'Verstoppertje', tag: 'Tikkertje', treasure: 'Schattenjacht', teams: 'Huis tegen bungalow', teamvteam: 'Team tegen team', flag: 'Pak de vlag', assault: 'Aanvallen en verdedigen',
      firstTo: 'Eerste tot {n} kills wint de ronde', firstToPaint: 'Wie eerst {n} keer tikt, wint de ronde', tags: 'Tikken', assists: 'Geholpen', tagged: 'Getikt', hiding: 'Verstoppen', seeking: 'Zoeken', playing: 'Bezig', done: 'Afgelopen',
      left: 'nog {t}', kills: 'Kills', deaths: 'Dood', points: 'Punten', timeIt: 'Tijd als tikker', coins: 'Munten',
      coinsLeft: '{n} munten liggen nog verstopt', fewest: 'Wie het minst lang tikker was, wint', seeks: 'zoekt', hidden: 'verstopt', it: 'tikker',
      house: 'Huis', bungalow: 'Bungalow', goal: 'eerste tot {n}', wins: '{name} wint de ronde!', next: 'Volgende ronde over {n} s', over: 'Afgelopen!',
      emptyBig: 'Nog niemand speelt samen', emptySub: 'Open {host}, kies Samen en typ je naam.',
      join: 'Speel mee op ', count: '{a} samen · {b} alleen', live: 'Live', retry: 'Opnieuw verbinden…', full: 'Volledig scherm (F)',
      gate: 'Log eerst in op de beheerpagina.', gateLink: 'Naar de beheerpagina', out: 'uit',
      zombies: 'Zombies', duel: 'Zombieduel', rooms: 'Zombies in kamers', wave: 'golf {n}', break: 'pauze', zleft: 'nog {n} zombies', zbeaten: 'Zombies verslagen', zbest: 'Beste ooit: golf {n}', down: 'neer', guard: 'bewaker',
      tonight: 'Vanavond', game: 'Het spel', games: '{n} spellen gespeeld', games1: '1 spel gespeeld', won: 'Winst', played: 'Spellen', noGames: 'Nog geen spellen gespeeld vanavond',
      blue: 'Blauw', red: 'Rood', green: 'Groen', purple: 'Paars',
      allTime: 'Aller tijden', racesTonight: 'Races vanavond', gamesWon: 'Gewonnen groepsspelletjes',
      nobody: 'Nog niemand', foot: 'Het kerkplein te voet', bike: 'Dorpsronde met de fiets', car: 'Toertje Briel met de auto', mtb: 'Het bos met de mountainbike', quad: 'Het bos met de quad',
      bestRuns: 'Zombies: beste rondes', jumps0: 'Springen, lage hindernissen', jumps1: 'Springen, hoge hindernissen', clear: 'foutloos', fault1: '1 strafpunt', faults: '{n} strafpunten',
      accounts: 'Spelers met een account · bijgewerkt om {time}', offline: 'Nu even niet op te halen',
      awardsTonight: 'Prijzen vanavond', gameN: 'spel {n}',
    },
    en: {
      free: 'Free play', hide: 'Hide and seek', tag: 'Tag', treasure: 'Treasure hunt', teams: 'House against bungalow', teamvteam: 'Team against team', flag: 'Steal the flag', assault: 'Attack and defend',
      firstTo: 'First to {n} kills wins the round', firstToPaint: 'First to {n} tags wins the round', tags: 'Tags', assists: 'Assists', tagged: 'Tagged', hiding: 'Hiding', seeking: 'Seeking', playing: 'Playing', done: 'Over',
      left: '{t} left', kills: 'Kills', deaths: 'Deaths', points: 'Points', timeIt: 'Time as it', coins: 'Coins',
      coinsLeft: '{n} coins still hidden', fewest: 'Least time as it wins', seeks: 'seeks', hidden: 'hidden', it: 'it',
      house: 'House', bungalow: 'Bungalow', goal: 'first to {n}', wins: '{name} wins the round!', next: 'Next round in {n} s', over: 'Game over!',
      emptyBig: "Nobody's playing together yet", emptySub: 'Open {host}, choose Together and type your name.',
      join: 'Play along at ', count: '{a} together · {b} alone', live: 'Live', retry: 'Reconnecting…', full: 'Full screen (F)',
      gate: 'Log in on the admin page first.', gateLink: 'To the admin page', out: 'out',
      zombies: 'Zombies', duel: 'Zombies duel', rooms: 'Zombies in rooms', wave: 'wave {n}', break: 'break', zleft: '{n} zombies left', zbeaten: 'Zombies beaten', zbest: 'Best ever: wave {n}', down: 'down', guard: 'guard',
      tonight: 'Tonight', game: 'The game', games: '{n} games played', games1: '1 game played', won: 'Wins', played: 'Games', noGames: 'No games played yet tonight',
      blue: 'Blue', red: 'Red', green: 'Green', purple: 'Purple',
      allTime: 'All-time', racesTonight: 'Races tonight', gamesWon: 'Party games won',
      nobody: 'Nobody yet', foot: 'Church square on foot', bike: 'Village loop by bike', car: 'Round Briel by car', mtb: 'The woods by mountain bike', quad: 'The woods by quad',
      bestRuns: 'Zombies: best runs', jumps0: 'Jumping, small fences', jumps1: 'Jumping, big fences', clear: 'clear', fault1: '1 fault', faults: '{n} faults',
      accounts: 'Players with an account · updated {time}', offline: "Can't be fetched just now",
      awardsTonight: 'Awards tonight', gameN: 'game {n}',
    },
  };
  let lang = 'nl';
  try {
    lang = localStorage.getItem('briel.scoresLang') || (localStorage.getItem('briel.lang') === 'en' ? 'en' : 'nl');
  } catch {
    // storage blocked: Dutch
  }
  const t = (k, args = {}) => (T[lang][k] ?? k).replace(/\{(\w+)\}/g, (_, a) => String(args[a] ?? ''));
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const colour = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#888888');
  const clock = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  let board = null;
  // What the screen shows, in turn on one button: the game ('game'), the evening's scoreboard ('evening', "Tonight"),
  // or the all-time boards ('alltime').
  const VIEWS = ['game', 'evening', 'alltime'];
  let view = 'game';
  try {
    const kept = localStorage.getItem('briel.scoresView');
    if (VIEWS.includes(kept)) view = kept;
  } catch {
    // storage blocked
  }
  const TEAM_COLOURS = { blue: '#4fa3e0', red: '#e5484d', green: '#5cc28a', purple: '#c77dff' };
  let boardAt = 0;
  let playing = { together: [], alone: [] };

  /** One row of the ranking: rank, colour, name (and a note), then three numbers (or four: the rows' class `four`). */
  function row(rank, p, nums, opts = {}) {
    // The top three in gold, silver and bronze (once they have scored).
    const r = el('div', `row${rank === 1 && opts.lead ? ' first' : ''}${rank >= 1 && rank <= 3 && opts.lead ? ` p${rank}` : ''}${opts.it ? ' it' : ''}${opts.out ? ' out' : ''}`);
    const dot = el('i', 'dot');
    dot.style.background = colour(p.color);
    const name = el('div', 'name');
    name.append(el('span', '', p.name)); // its own writing direction, kept inside it (scores.css)
    if (opts.note) name.append(el('small', '', opts.note));
    if (p.guard) name.append(el('small', '', t('guard'))); // a Steal the flag guard (server/flagGuards.mjs): counts for nothing
    r.append(el('div', 'rank', rank ? String(rank) : ''), dot, name);
    for (let i = 0; i < Math.max(3, nums.length); i++) r.append(el('div', `num${i > 0 ? ' dim' : ''}`, nums[i] === undefined ? '' : String(nums[i])));
    if (opts.bar !== undefined) {
      const bar = el('div', 'bar');
      const fill = el('i');
      fill.style.width = `${Math.min(100, opts.bar * 100)}%`;
      bar.append(fill);
      r.append(bar);
    }
    return r;
  }
  function head(cols) {
    const h = el('div', 'row head');
    h.append(el('div'), el('div'), el('div'));
    for (let i = 0; i < Math.max(3, cols.length); i++) h.append(el('div', 'num', cols[i] ?? ''));
    return h;
  }

  function draw() {
    for (const b of document.querySelectorAll('.tools [data-set]')) b.setAttribute('aria-pressed', String(b.dataset.set === lang));
    document.documentElement.lang = lang;
    window.BrielHall?.sound.mount(lang, document.querySelector('header .right')); // the sound chip, in this language, under the clock (hall.js)
    $('full').textContent = t('full');
    $('join').replaceChildren(document.createTextNode(t('join')), el('b', '', location.host));
    const next = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    $('evening').textContent = next === 'game' ? t('game') : next === 'evening' ? t('tonight') : t('allTime');
    $('count').textContent = t('count', { a: playing.together.length, b: playing.alone.length });
    if (view === 'alltime') {
      // The all-time boards: from the public lists, not the stream (fetched each minute while shown).
      $('mode-title').textContent = t('allTime');
      $('mode-sub').textContent = allTimeAt ? t('accounts', { time: allTimeAt }) : '';
      $('board').replaceChildren(allTime());
      $('banner').hidden = true;
      return;
    }
    if (!board) return;
    const mode = board.mode;
    const kind = mode.kind || 'free';
    const left = mode.ms !== undefined ? mode.ms - (Date.now() - boardAt) : 0;
    $('mode-title').textContent = t(kind === 'teams' && mode.open ? 'teamvteam' : kind === 'flag' && mode.flag?.assault ? 'assault' : kind); // the teams game from the host's starts: Team against team; Attack and defend is a flag game of its own
    const z = mode.zombies;
    $('mode-sub').textContent = kind === 'free' ? t(paint() ? 'firstToPaint' : 'firstTo', { n: board.limit })
      : kind === 'zombies' && z ? [t('wave', { n: z.wave }), mode.phase === 'break' ? `${t('break')} · ${t('left', { t: clock(left) })}` : mode.phase === 'wave' ? t('zleft', { n: z.left }) : t('done')].join(' · ')
      : [t(mode.phase) ?? '', mode.phase !== 'done' ? t('left', { t: clock(left) }) : ''].filter(Boolean).join(' · ');
    const players = board.players;
    const main = $('board');
    if (view === 'evening' && board.evening) {
      $('mode-title').textContent = t('tonight');
      $('mode-sub').textContent = t(board.evening.games === 1 ? 'games1' : 'games', { n: board.evening.games });
      main.replaceChildren(tonight(board.evening));
      fitBoard(main);
      $('banner').hidden = true;
      return;
    }
    if (!players.length) {
      const box = el('div', 'empty');
      box.append(el('div', 'big', t('emptyBig')), el('p', '', t('emptySub', { host: location.host })));
      main.replaceChildren(box);
    } else if (kind === 'teams') {
      main.replaceChildren(teams(mode, players));
    } else {
      main.replaceChildren(fit(ranking(kind, mode, players)));
    }
    fitBoard(main);
    banner(kind, mode);
  }

  // ---- the board fitted to the screen
  /**
   * What fitted, per layout: the lines a card of tonight's route times keeps (5 to 0: none) and the rows'
   * size (--fit, px; null: the length's own). Kept until the layout changes (who is on it, their names, the cards, the
   * window), so the board is measured once, not each second.
   */
  const fitted = new Map();
  /** A name shows at least its first ten letters (all of a shorter one); a longer one ends in an ellipsis. */
  const NAME_MIN = 10;
  /**
   * The board in `main` made to fit between the header and the footer: first the side cards give way when the names
   * need their room or they run off the bottom (fewer lines, then none), then the rows get smaller until the list fits
   * and every name shows enough of itself, down to a floor; never larger than the length's own size (scores.css).
   */
  function fitBoard(main) {
    const split = main.querySelector('.split');
    const extras = split?.querySelector(':scope > .extras') ?? null;
    const list = main.querySelector('.cols, .rows, .teams') ?? main.firstElementChild;
    const key = [innerWidth, innerHeight, lang, ...[...main.querySelectorAll('.name, .team li span, .won, .total, .card .line, .note')].map((e) => `${e.className}:${e.textContent.length}`)].join('|');
    const set = (f, lines) => {
      if (f) main.style.setProperty('--fit', `${f.toFixed(2)}px`);
      else main.style.removeProperty('--fit');
      if (split && extras) split.dataset.lines = String(lines);
    };
    // Tonight's awards: as many whole cards as fit on their line (the newest first), never one cut off at the edge.
    const won = main.querySelector('.won-list');
    if (won) {
      const edge = won.getBoundingClientRect().right + 0.5;
      for (const c of won.children) c.style.visibility = c.getBoundingClientRect().right > edge ? 'hidden' : '';
    }
    const got = fitted.get(key);
    if (got) return set(got.f, got.lines);
    set(null, 5);
    const pad = parseFloat(getComputedStyle(main).paddingBottom) || 0;
    const bottom = main.getBoundingClientRect().bottom - pad + 1;
    const over = (e) => !!e && e.getBoundingClientRect().bottom > bottom;
    // How many names show fewer letters than they should (measured as drawn: the name's text against its box).
    const cut = () => {
      let n = 0;
      for (const box of main.querySelectorAll('.row:not(.head) .name, .team li')) {
        const text = box.querySelector('span');
        if (!text) continue;
        const len = [...text.textContent].length;
        const room = box.classList.contains('name') ? box.clientWidth - (box.querySelector('small')?.offsetWidth ?? 0) : text.clientWidth;
        const full = box.classList.contains('name') ? text.getBoundingClientRect().width : text.scrollWidth;
        if (full > room + 1 && room < full * (Math.min(len, NAME_MIN) + 1) / len) n++; // +1: the ellipsis takes a letter's room
      }
      return n;
    };
    let lines = 5;
    if (extras) {
      // Beside a long list (two columns and more) the names come first: the cards go when they cut a name.
      if (split.classList.contains('narrow') && cut()) lines = 0;
      for (const next of [3, 2, 1, 0]) {
        if (!lines || !over(extras)) break;
        lines = next;
        set(null, lines);
      }
      set(null, lines);
    }
    const ref = main.querySelector('.row .name, .team ul');
    let f = ref ? parseFloat(getComputedStyle(ref).fontSize) : 0;
    // The floors: 1.3vmin for the list to fit (about 14 px on a 1920×1080 screen), 1.6vmin for a long name to show more
    // (one very wide name never makes everyone's small).
    const vmin = Math.min(innerWidth, innerHeight) / 100;
    const floor = 1.3 * vmin;
    let fit = null;
    for (let i = 0; f && i < 24 && f > floor && (over(list) || (f > 1.6 * vmin && cut())); i++) {
      f = Math.max(floor, f * 0.94);
      fit = f;
      set(fit, lines);
    }
    fitted.set(key, { f: fit, lines });
    if (fitted.size > 50) fitted.delete(fitted.keys().next().value);
  }
  // A new size of the window, or the fonts loaded (they change every width): measured again.
  addEventListener('resize', () => {
    fitted.clear();
    draw();
  });
  document.fonts?.ready.then(() => {
    fitted.clear();
    draw();
  });

  /** The paint look on (the game's look, or child-friendly for everyone): "tags", never "kills" (server/game.mjs board). */
  const paint = () => board?.paint === true || board?.mode?.look === 'paint';

  /** The ranking for free play, tag, the treasure hunt, hide and seek and Zombies. */
  function ranking(kind, mode, players) {
    const box = el('div', 'rows');
    if (kind === 'tag') {
      const times = mode.times || {};
      const list = [...players].sort((a, b) => (times[a.name] ?? 0) - (times[b.name] ?? 0));
      box.append(head([t('timeIt'), t(paint() ? 'tags' : 'kills')]));
      list.forEach((p, i) => box.append(row(i + 1, p, [`${Math.round(times[p.name] ?? 0)} s`, p.kills], { lead: true, it: p.name === mode.it, note: p.name === mode.it ? t('it') : '' })));
      const wrap = el('div');
      wrap.append(box, el('div', 'note', t('fewest')));
      return wrap;
    }
    if (kind === 'treasure') {
      const counts = mode.counts || {};
      const list = [...players].sort((a, b) => (counts[b.name] ?? 0) - (counts[a.name] ?? 0));
      box.append(head([t('coins')]));
      list.forEach((p, i) => box.append(row(i + 1, p, [counts[p.name] ?? 0], { lead: true })));
      const wrap = el('div');
      const n = Array.isArray(mode.coins) ? mode.coins.length : Number(mode.coins) || 0;
      wrap.append(box, el('div', 'note', t('coinsLeft', { n })));
      return wrap;
    }
    if (kind === 'zombies') {
      // Zombies: everyone's zombies beaten, most first; who is down waits for the wave's end.
      const beaten = mode.zombies?.beaten || {};
      const down = new Set(mode.zombies?.down || []);
      const list = [...players].sort((a, b) => (beaten[b.name] ?? 0) - (beaten[a.name] ?? 0));
      box.append(head([t('zbeaten')]));
      list.forEach((p, i) => box.append(row(i + 1, p, [beaten[p.name] ?? 0], { lead: true, out: down.has(p.name), note: down.has(p.name) ? t('down') : '' })));
      const wrap = el('div');
      wrap.append(box);
      if (mode.zombies?.best) wrap.append(el('div', 'note', t('zbest', { n: mode.zombies.best.wave })));
      return wrap;
    }
    if (kind === 'hide') {
      const seekers = new Set(mode.seekers || []);
      const list = [...players].sort((a, b) => Number(seekers.has(b.name)) - Number(seekers.has(a.name)));
      list.forEach((p) => box.append(row(0, p, [], { it: seekers.has(p.name), note: seekers.has(p.name) ? t('seeks') : t('hidden') })));
      return box;
    }
    // Free play and the flag games: by kills, then fewest deaths, then points; a bar towards the round's limit.
    box.classList.add('four');
    const list = [...players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.points - a.points);
    box.append(head(paint() ? [t('tags'), t('assists'), t('tagged'), t('points')] : [t('kills'), t('assists'), t('deaths'), t('points')]));
    list.forEach((p, i) => box.append(row(i + 1, p, [p.kills, p.assists ?? 0, p.deaths, p.points], { lead: p.kills > 0, out: !p.alive, note: p.alive ? '' : t('out'), bar: p.kills / board.limit })));
    return box;
  }

  // A LAN night has no ceiling on the players (server/game.mjs): a ranking of `n` in one column, two past 8, then
  // columns of at most 20 compact rows (tight past 16, tighter past 32): five columns hold 100, more run off the screen.
  const colsOf = (n) => (n > 32 ? Math.ceil(n / 20) : n > 8 ? 2 : 1);
  const colsClass = (n) => (colsOf(n) > 1 ? ' two' : '') + (colsOf(n) > 2 ? ` many c${Math.min(5, colsOf(n))}` : '') + (n > 16 ? ' tight' : '') + (n > 32 ? ' tighter' : '');
  /** `list` cut into its columns, top to bottom, then left to right. */
  const columns = (list) => {
    const per = Math.ceil(list.length / colsOf(list.length));
    return Array.from({ length: colsOf(list.length) }, (_, i) => list.slice(i * per, (i + 1) * per));
  };

  /**
   * A ranking with more players than fit in big rows (a LAN night): in columns of compact rows, each with its own
   * heading (if it has one), as the Tonight view; a note under the ranking (tag, the treasure hunt, Zombies) stays.
   */
  function fit(box) {
    const list = box.classList.contains('rows') ? box : box.querySelector(':scope > .rows');
    if (!list) return box;
    const [first, ...rest] = [...list.children];
    const top = first?.classList.contains('head') ? first : null;
    const rows = top ? rest : [...list.children];
    if (rows.length <= 8) return box;
    const grid = el('div', `cols${colsClass(rows.length)}`);
    for (const part of columns(rows)) {
      const col = el('div', list.className); // `rows`, and `four` for four numbers
      if (top) col.append(top.cloneNode(true));
      col.append(...part);
      grid.append(col);
    }
    const wrap = el('div', 'tonight');
    if (list === box) {
      wrap.append(grid);
    } else {
      list.replaceWith(grid);
      wrap.append(box);
    }
    return wrap;
  }

  /** The evening's scoreboard (server/host.mjs board): the teams' totals, then everyone's points, wins and games. */
  function tonight(ev) {
    const box = el('div', `tonight${ev.players.length > 16 ? ' long' : ''}`); // a long list: the totals slimmer
    if (ev.teams.length) {
      const totals = el('div', 'totals');
      const best = Math.max(...ev.teams.map((x) => x.points));
      for (const team of [...ev.teams].sort((a, b) => b.points - a.points)) {
        const c = el('div', `total${team.points === best && best > 0 ? ' first' : ''}`);
        c.style.setProperty('--team', TEAM_COLOURS[team.id]);
        c.append(el('span', '', t(team.id)), el('b', '', String(team.points)));
        totals.append(c);
      }
      box.append(totals);
    }
    const won = awardsRow(ev);
    if (won) box.append(won);
    // The points on the left, tonight's route times beside them (under them on a narrow screen).
    const split = el('div', 'split');
    if (!ev.players.length) {
      const empty = el('div', 'empty');
      empty.append(el('div', 'big', t('noGames')));
      const side = extras(ev);
      split.append(empty);
      if (side) split.append(side);
      else split.classList.add('alone');
      box.append(split);
      return box;
    }
    // Everyone (no ceiling on the players): in columns of compact rows past eight (colsOf), each with its own heading.
    const shown = ev.players;
    const cols = columns(shown);
    const grid = el('div', `cols${colsClass(shown.length)}`);
    let rank = 0;
    const named = colsOf(shown.length) === 1; // the team's name after a player's in one column; in more the dot says it
    for (const list of cols) {
      const col = el('div', 'rows');
      col.append(head([t('points'), t('won'), t('played')]));
      for (const p of list) col.append(row(++rank, { name: p.name, color: TEAM_COLOURS[p.team] ?? '#9aa5b1' }, [p.points, p.wins, p.played], { lead: p.points > 0, out: !p.here, note: named && p.team ? t(p.team) : '' }));
      grid.append(col);
    }
    // Tonight's route times beside the names: those with a line only; in a narrow column beside two columns
    // of names; past 40 players never (the whole width for the names). fitBoard takes them away when there is no room.
    const side = colsOf(shown.length) > 2 ? null : extras(ev);
    split.append(grid);
    if (side) {
      split.append(side);
      if (colsOf(shown.length) > 1) split.classList.add('narrow');
    } else {
      split.classList.add('alone');
    }
    box.append(split);
    return box;
  }

  /**
   * Tonight's awards (server/host.mjs board `awards`, chosen by the server after each team game), in a row of their
   * own: the newest first, as many as fit on one line; each its title, the name in its team's colour, the game.
   * Only award ids this page knows are shown (hall.js), names and numbers checked, all as text.
   */
  function awardsRow(ev) {
    const H = window.BrielHall;
    const games = Array.isArray(ev.awards) ? ev.awards : [];
    const chips = [];
    for (const g of [...games].reverse()) {
      const game = ['flag', 'assault', 'teams', 'teamvteam', 'zombies', 'duel', 'rooms'].includes(g?.game) ? t(g.game) : '';
      for (const a of Array.isArray(g?.list) ? g.list : []) {
        const w = H?.award(lang, a?.id, whole(a?.n, 1, 9999) ?? 0, nameOf(a?.by) ?? '');
        const name = nameOf(a?.name);
        if (!w || !name || !game) continue;
        const c = el('div', 'won');
        c.style.setProperty('--team', /^#[0-9a-f]{6}$/i.test(a?.color ?? '') ? a.color : TEAM_COLOURS[a?.team] ?? '#9aa5b1');
        c.append(el('span', 'won-title', w.title), el('b', 'won-name', name), el('small', '', `${game} · ${t('gameN', { n: whole(g.n, 1, 999) ?? '' })}`));
        chips.push(c);
      }
    }
    if (!chips.length) return null;
    const box = el('section', `won-row${ev.players.length > 6 ? ' slim' : ''}`); // a longer list below: each card on one line, the names' room
    box.append(el('h2', '', t('awardsTonight')));
    const row = el('div', 'won-list');
    row.append(...chips);
    box.append(row);
    return box;
  }

  /** A team game's results moment over the screen, in every view, and the hall's stings (hall.js). */
  function hallMoment() {
    const H = window.BrielHall;
    if (!H || !board) return;
    const m = board.mode;
    const left = m && Number.isFinite(m.ms) ? Math.max(0, m.ms - (Date.now() - boardAt)) : 0;
    H.moment(document.body, m, left, board.evening, lang);
    H.hear(m ? { ...m, ms: left } : null);
  }

  // ---- the boards of the routes and the party games (server/goals.mjs, server/boards.mjs)
  /** The routes, by the ids this page knows: a route id from the server is only ever looked up here, never shown. */
  const ROUTES = ['foot', 'bike', 'mtb', 'car', 'quad'];
  /** Those with an all-time board: the car's and the quad's times count for tonight only (server/goals.mjs). */
  const KEPT = ['foot', 'bike', 'mtb'];
  /** A name as it may be shown (as text only): a string of 1 to 40 characters, else null. */
  const nameOf = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 40 ? v : null);
  /** A whole number from `min` to `max`, else null. */
  const whole = (v, min, max) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
  /** A time the game keeps (shared/goals.mjs TIME_MIN, TIME_MAX), as m:ss.t (m:ss,t in Dutch), else null. */
  const time = (ms) => {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 3000 || ms > 3600000) return null;
    const tenths = Math.floor(ms / 100);
    return `${Math.floor(tenths / 600)}:${String(Math.floor((tenths % 600) / 10)).padStart(2, '0')}${lang === 'nl' ? ',' : '.'}${tenths % 10}`;
  };
  const own = (o, k) => (o && typeof o === 'object' && !Array.isArray(o) && Object.hasOwn(o, k) ? o[k] : undefined);
  const rowsOf = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

  /** A small board: its title, then a line per row (place, name, value), or a quiet line when it has none. */
  function card(title, lines, emptyText = t('nobody')) {
    const c = el('div', 'card');
    c.append(el('h3', '', title));
    if (!lines.length) c.append(el('div', 'none', emptyText));
    lines.forEach(([name, value], i) => {
      const r = el('div', `line${i < 3 ? ` p${i + 1}` : ''}`);
      r.append(el('span', 'pos', String(i + 1)), el('span', 'who', name), el('b', '', value));
      c.append(r);
    });
    return c;
  }

  /**
   * Tonight's best route times (top 5 per route), from the host's board: guests too. Only the
   * cards with a line (an empty one gives its room to the list); null when none has one.
   */
  function extras(ev) {
    const box = el('div', 'extras');
    const races = el('section', 'block');
    races.append(el('h2', '', t('racesTonight')));
    const cards = el('div', 'cards three');
    for (const id of ROUTES) {
      const lines = rowsOf(own(ev.races, id), 5).flatMap((r) => {
        const n = nameOf(r?.name), v = time(r?.ms);
        return n && v ? [[n, v]] : [];
      });
      if (lines.length) cards.append(card(t(id), lines));
    }
    cards.style.setProperty('--n', String(Math.min(2, Math.max(1, cards.children.length)))); // two side by side: in three the routes' names were cut short
    races.append(cards);
    if (cards.children.length) box.append(races);
    return box.children.length ? box : null;
  }

  /** The all-time boards (GET /api/boards and /api/scores, public): the last answers, and when they came. */
  let allTimeData = null;
  let allTimeAt = '';
  let allTimeFailed = false;
  async function fetchAllTime() {
    const get = (path) => fetch(path, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    const [boards, scores] = await Promise.allSettled([get('/api/boards'), get('/api/scores')]);
    if (boards.status === 'fulfilled' || scores.status === 'fulfilled') {
      allTimeData = {
        boards: boards.status === 'fulfilled' ? boards.value : allTimeData?.boards ?? null,
        scores: scores.status === 'fulfilled' ? scores.value : allTimeData?.scores ?? null,
      };
      allTimeAt = new Date().toLocaleTimeString(lang === 'nl' ? 'nl-BE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    }
    allTimeFailed = boards.status === 'rejected' && scores.status === 'rejected';
    if (view === 'alltime') draw();
  }

  /**
   * The all-time boards, six in a grid: Zombies, the routes that keep their times, the jumping course (its small and its
   * big fences on one card) and the party games. Ten rows a card at most.
   */
  function allTime() {
    const box = el('div', 'alltime');
    if (!allTimeData) {
      const empty = el('div', 'empty');
      empty.append(el('div', 'big', allTimeFailed ? t('offline') : '…'));
      box.append(empty);
      return box;
    }
    const b = allTimeData.boards;
    const grid = el('div', 'cards six');
    const zombies = rowsOf(own(allTimeData.scores, 'rows'), 10).flatMap((r) => {
      const n = nameOf(r?.username), w = whole(r?.wave, 0, 9999);
      return n && w !== null ? [[n, t('wave', { n: w })]] : [];
    });
    grid.append(card(t('bestRuns'), zombies));
    for (const id of KEPT) {
      const lines = rowsOf(own(own(b, 'races'), id), 10).flatMap((r) => {
        const n = nameOf(r?.username), v = time(r?.ms);
        return n && v ? [[n, v]] : [];
      });
      grid.append(card(t(id), lines));
    }
    // A round over the fences: its faults first, then its time (shared/jumping.mjs).
    const rounds = ['jumps0', 'jumps1'].map((id) => card(t(id), rowsOf(own(own(b, 'races'), id), 4).flatMap((r) => {
      const n = nameOf(r?.username), v = time(r?.ms), p = whole(r?.points, 0, 999);
      return n && v && p !== null ? [[n, `${p ? t(p === 1 ? 'fault1' : 'faults', { n: p }) : t('clear')} · ${v}`]] : [];
    })));
    rounds[0].append(...rounds[1].children);
    grid.append(rounds[0]);
    const games = rowsOf(own(b, 'games'), 10).flatMap((r) => {
      const n = nameOf(r?.username), v = whole(r?.wins, 1, 9999);
      return n && v ? [[n, String(v)]] : [];
    });
    grid.append(card(t('gamesWon'), games));
    box.append(grid);
    return box;
  }

  /** House against bungalow: two sides, their score towards the goal, and who plays where. */
  function teams(mode, players) {
    // A side of many: its names in two or three columns, the score smaller (scores.css); fitBoard does the rest.
    const most = Math.max(...['house', 'bungalow'].map((k) => players.filter((x) => mode.teams?.[x.name] === k).length));
    const box = el('div', `teams${most > 8 ? ' long' : ''}`);
    // In the server's colours: blue and red when the host's two teams for the evening play it (server/modes.mjs).
    for (const key of ['house', 'bungalow']) if (mode.colors?.[key]) box.style.setProperty(`--${key}`, colour(mode.colors[key]));
    const side = (key) => {
      const s = el('div', `team ${key}`);
      // By the name it plays under: the evening's blue and red when its teams play it (server/modes.mjs names), else its own.
      s.append(el('h2', '', t(mode.names?.[key] === 'blue' || mode.names?.[key] === 'red' ? mode.names[key] : key)), el('div', 'score', String(mode.score?.[key] ?? 0)));
      const mine = players.filter((x) => mode.teams?.[x.name] === key);
      const ul = el('ul', mine.length > 26 ? 'c3' : mine.length > 10 ? 'c2' : '');
      for (const p of mine.sort((a, b) => b.kills - a.kills)) {
        const li = el('li');
        li.append(el('span', '', p.name), el('b', '', String(p.kills)), el('small', '', String(p.assists ?? 0)));
        ul.append(li);
      }
      s.append(el('div', 'team-cols', `${t(paint() ? 'tags' : 'kills')} · ${t('assists')}`), ul);
      return s;
    };
    const vs = el('div', 'versus', t('goal', { n: mode.goal }));
    const bar = el('div', 'goalbar');
    for (const key of ['house', 'bungalow']) {
      const i = el('i');
      const b = el('b');
      b.style.width = `${Math.min(100, ((mode.score?.[key] ?? 0) / (mode.goal || 1)) * 100)}%`;
      i.append(b);
      bar.append(i);
    }
    box.append(side('house'), vs, side('bungalow'), bar);
    return box;
  }

  /** A round won, or a game over: big in the middle for a few seconds. */
  function banner(kind, mode) {
    const b = $('banner');
    if (board.round) {
      const s = Math.ceil((board.round.ms - (Date.now() - boardAt)) / 1000);
      b.replaceChildren(el('div', 'big', t('wins', { name: board.round.winner })), el('p', '', t('next', { n: Math.max(0, s) })));
      b.hidden = false;
    } else if (kind !== 'free' && mode.phase === 'done') {
      b.replaceChildren(el('div', 'big', t('over')), el('p', '', mode.result || ''));
      b.hidden = false;
    } else {
      b.hidden = true;
    }
  }

  // ---- live from the admin stream
  function connect() {
    const es = new EventSource('/api/admin/live');
    es.addEventListener('open', () => {
      $('live').classList.add('on');
      $('live-text').textContent = t('live');
    });
    es.addEventListener('error', () => {
      $('live').classList.remove('on');
      $('live-text').textContent = t('retry');
      if (es.readyState === EventSource.CLOSED) setTimeout(check, 3000); // refused: the session may be gone
    });
    es.addEventListener('board', (e) => {
      board = JSON.parse(e.data);
      boardAt = Date.now();
      draw();
    });
    es.addEventListener('playing', (e) => {
      playing = JSON.parse(e.data);
      draw();
    });
  }
  async function check() {
    const r = await fetch('/api/admin/audit?limit=1').catch(() => null);
    if (!r?.ok && r?.status !== 401 && r?.status !== 403) {
      // No network for a moment, or the server restarts: the hall keeps its screen, and it goes on by itself.
      $('live-text').textContent = t('retry');
      setTimeout(check, 3000);
      return;
    }
    if (!r.ok) {
      $('gate-text').textContent = t('gate');
      $('gate-link').textContent = t('gateLink');
      $('gate').hidden = false;
      return;
    }
    $('gate').hidden = true;
    if (view === 'alltime') void fetchAllTime();
    connect();
  }

  // The clock and the countdowns tick here; the stream corrects them.
  setInterval(() => {
    $('clock').textContent = new Date().toLocaleTimeString(lang === 'nl' ? 'nl-BE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    if (board && (board.round || board.mode.ms !== undefined)) draw();
  }, 1000);
  setInterval(hallMoment, 250);

  for (const b of document.querySelectorAll('.tools [data-set]')) {
    b.addEventListener('click', () => {
      lang = b.dataset.set;
      try {
        localStorage.setItem('briel.scoresLang', lang);
      } catch {
        // storage blocked
      }
      draw();
    });
  }
  $('evening').addEventListener('click', () => {
    view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    try {
      localStorage.setItem('briel.scoresView', view);
    } catch {
      // storage blocked
    }
    if (view === 'alltime') void fetchAllTime();
    draw();
  });
  // The all-time boards come again each minute while they show (the server builds them every 15 s at most).
  setInterval(() => {
    if (view === 'alltime' && $('gate').hidden) void fetchAllTime();
  }, 60_000);
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $('full').addEventListener('click', full);
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'f' && !e.repeat) full();
  });
  // The mouse pointer disappears after a few still seconds, as on a TV.
  let idle = 0;
  addEventListener('mousemove', () => {
    document.body.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.add('idle'), 3000);
  });
  $('clock').textContent = new Date().toLocaleTimeString(lang === 'nl' ? 'nl-BE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  draw();
  check();
})();
