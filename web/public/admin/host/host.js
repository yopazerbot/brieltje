// The host's screen for a LAN night (server/host.mjs, server/monitor.mjs). Reads GET /api/host once a second and sends
// one action at a time with POST /api/host (the admin's session from /admin; same-origin JSON only). Everything players
// typed or are called is put in with textContent, never as HTML. Fields being typed in are never overwritten by the
// refresh, and a list is drawn again only when it changed, so a button never moves under a finger.
//
// Made to be driven in a noisy room: how things stand in chips at the top (each jumps to its part), one row for
// what touches everyone, quick announcements (the last ones sent, and a few ready), people found by typing and sorted by
// name, points, ping or connection (or network address, while shown), each with a signal of their connection (its detail
// on a tap), each person's actions in one menu (⋯), and the server's own
// figures with a plain verdict.
// Keys: / to announce, Esc to close a menu. The choices of sort and the last announcements are remembered in this
// browser (localStorage, keys briel.host.*), a convenience only.
(() => {
  const $ = (id) => document.getElementById(id);
  const KINDS = { hide: 'Hide and seek', tag: 'Tag', treasure: 'Treasure hunt', teams: 'Team against team', zombies: 'Zombies', rooms: 'Zombies in rooms', duel: 'Zombies duel', flag: 'Steal the flag', assault: 'Attack and defend' };
  // Where a team of the teams game can start (server/teamStarts.mjs START_PLACES: the portals' places), besides your own spots.
  const START_NAMES = { house: 'the house', bungalow: 'the bungalow', church: 'the church square', school: 'the school', molenhoek: 'Molenhoek', molenhoek_mid: 'the middle of Molenhoek', molenhoek_end: 'the end of Molenhoek', sparrenhof: 'the Sparrenhof', football: 'the football ground', friends_house: 'the friends\' house', molenhoek_home: 'the friends\' home on Molenhoek' };
  // Steal the flag's fields (shared/flagFields.mjs): blue always at the church.
  const FIELDS = { compact: 'Compact: church and Molenhoek', meadow: 'Meadow: church and halfway along Molenhoek', village: 'Village: church and Sparrenhof' };
  const PLACES = { house: 'The house', bungalow: 'The bungalow', church: 'The church square', molenhoek: 'Molenhoek', molenhoek_mid: 'Molenhoek, middle', molenhoek_end: 'Molenhoek, end', sparrenhof: 'Sparrenhof' };
  const TEAM_NAMES = { blue: 'Blue', red: 'Red', green: 'Green', purple: 'Purple' };
  // A game's look while it runs (server/modes.mjs LOOKS); none is the house rule.
  const LOOKS = { '': 'House rule', paint: 'Paint', real: 'Real' };
  // Ready announcements, in Dutch: the players' language at a local night. The last ones sent come first.
  const READY = ['Eten is klaar!', 'Pauze: 10 minuten', 'Volgend spel over 5 minuten', 'Laatste spel van de avond!'];
  const store = {
    get(k, d) {
      try {
        return JSON.parse(localStorage.getItem(`briel.host.${k}`)) ?? d;
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(`briel.host.${k}`, JSON.stringify(v));
      } catch {
        // storage blocked
      }
    },
  };
  let v = null; // the last view
  let sure = null; // a button that asks for a second click: { el, until }
  let sortBy = store.get('sort', 'name');
  let showAddresses = false; // the players' network addresses: off when the page opens, on for this visit only (never stored)
  let recent = store.get('recent', []);
  let frozenSince = 0;
  const drawn = {};

  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, val] of Object.entries(props)) {
      if (k === 'text') e.textContent = val;
      else if (k === 'on') for (const [ev, f] of Object.entries(val)) e.addEventListener(ev, f);
      else if (val !== undefined && val !== null && val !== false) e.setAttribute(k, val === true ? '' : val);
    }
    e.append(...kids.filter(Boolean));
    return e;
  };
  const svg = (tag, attrs = {}) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, val] of Object.entries(attrs)) e.setAttribute(k, val);
    return e;
  };

  /** A short message at the bottom: what just happened, or why not. */
  function toast(text, bad = false) {
    const t = $('toast');
    t.textContent = text;
    t.classList.toggle('bad', bad);
    t.classList.add('on');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('on'), bad ? 6000 : 3000);
  }

  /** A press: asked of the server in its turn, never dropped (presses.js). */
  const act = window.hostPresses(async (body, done) => {
    let answered = true;
    try {
      const r = await fetch('/api/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) toast(data.error || `Refused (${r.status})`, true);
      else if (done) toast(done);
    } catch {
      answered = false;
      toast('No answer from the server. Look whether it was done, then press again.', true);
    }
    await refresh();
    return answered;
  });

  /** A button that does its thing on the second click within 4 s (for what can't be undone). */
  function twice(btn, label, ask, body, done, after) {
    btn.textContent = label;
    btn.addEventListener('click', () => {
      if (sure?.el === btn && Date.now() < sure.until) {
        sure = null;
        btn.textContent = label;
        btn.classList.remove('asking');
        act(typeof body === 'function' ? body() : body, done);
        after?.();
        return;
      }
      sure = { el: btn, until: Date.now() + 4000 };
      btn.textContent = ask;
      btn.classList.add('asking');
      setTimeout(() => {
        if (sure?.el === btn) {
          sure = null;
          btn.textContent = label;
          btn.classList.remove('asking');
        }
      }, 4000);
    });
  }

  /** Whether a list must be drawn again: its data changed, and nothing in it is being used. */
  function stale(id, data) {
    const key = JSON.stringify(data);
    const box = $(id);
    if (drawn[id] === key || (box.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') || (sure && box.contains(sure.el))) return false;
    drawn[id] = key;
    return true;
  }

  async function refresh() {
    let r;
    try {
      r = await fetch(`/api/host?links=1${showAddresses ? '&addresses=1' : ''}`, { cache: 'no-store' }); // the addresses only while shown
    } catch {
      $('chip-server').textContent = '● No connection';
      $('chip-server').className = 'chip bad';
      return;
    }
    if (r.status === 401 || r.status === 403) {
      $('signin').hidden = false;
      $('app').hidden = true;
      return;
    }
    if (!r.ok) return;
    v = await r.json();
    $('signin').hidden = true;
    $('app').hidden = false;
    render();
    document.dispatchEvent(new CustomEvent('hostview', { detail: v })); // the guards' part (guards.js)
  }

  // ------------------------------------------------------------------ the server's verdict

  // When a figure is fine, busy or too much (a figure without limits is shown, not judged).
  const LIMITS = {
    tickMs: [10, 25], cpu: [60, 85], lagMs: [50, 120], mbitOut: [20, 50], pingHigh: [120, 250], memMB: [700, 1200],
    poorShare: [1, 25], // the players' connections tile: any poor is orange, a quarter or more red
  };
  /** The server's verdict comes from its own figures only: one slow phone is not the server in trouble. */
  const SERVER = ['tickMs', 'cpu', 'lagMs', 'mbitOut', 'memMB'];
  const level = (key, value) => {
    const l = LIMITS[key];
    if (!l || value === null || value === undefined) return 0;
    return value < l[0] ? 0 : value < l[1] ? 1 : 2;
  };
  const LEVELS = [{ cls: 'good', icon: '✓', word: 'Running smoothly' }, { cls: 'warn', icon: '!', word: 'Busy' }, { cls: 'bad', icon: '✕', word: 'Struggling' }];

  // ------------------------------------------------------------------ drawing

  function render() {
    const s = v.server;
    const last = s?.samples.at(-1);
    const worst = last ? Math.max(...SERVER.map((k) => level(k, last[k]))) : 0;

    // The chips.
    const here = v.players.length + (v.away?.length ?? 0); // everyone who plays, in the rooms too (it said 0 with everyone in a duel's room)
    $('chip-people').textContent = v.max ? `👥 ${here} / ${v.max}` : `👥 ${here}`; // 0: no number
    $('chip-doors').textContent = v.locked ? `🔒 Doors locked${v.knocking.length ? ` · ${v.knocking.length} waiting` : ''}` : '🔓 Doors open';
    $('chip-doors').className = `chip${v.locked ? ' warn' : ''}${v.knocking.length ? ' pulse' : ''}`;
    const m = v.mode;
    const title = m.flag?.assault ? KINDS.assault : KINDS[m.kind];
    $('chip-game').textContent = v.countdown ? `⏱ ${KINDS[v.countdown.kind]} in ${Math.ceil(v.countdown.ms / 1000)} s` : v.duel ? `🎮 ${KINDS[v.duel.kind === 'rooms' ? 'rooms' : 'duel']}${v.duel.phase === 'done' ? ' · over' : v.duel.ms ? ` · ${clock(v.duel.ms)}` : ''}` : m.kind === 'free' ? '🎮 Free play' : `🎮 ${title}${m.flag?.assault ? ` · round ${m.flag.assault.round}` : ''}${m.ms ? ` · ${clock(m.ms)}` : ''}`;
    $('chip-server').textContent = last ? `${LEVELS[worst].icon} Server: ${LEVELS[worst].word.toLowerCase()}` : '… Server';
    $('chip-server').className = `chip ${last ? LEVELS[worst].cls : ''}`;

    // The bar.
    const doors = $('doors');
    doors.textContent = v.locked ? '🔒 Doors locked' : '🔓 Doors open';
    doors.classList.toggle('on', v.locked);
    doors.title = v.locked ? 'Newcomers wait until you let them in. Tonight\'s players come back in on their own.' : 'Anyone can come in. Click to lock.';
    if (v.frozen && !frozenSince) frozenSince = Date.now();
    if (!v.frozen) frozenSince = 0;
    const freeze = $('freeze');
    freeze.textContent = v.frozen ? `▶ Let everyone go (${clock(Date.now() - frozenSince)})` : '⏸ Freeze everyone';
    freeze.classList.toggle('on', !!v.frozen);
    showLimit();
    $('chat').textContent = v.chatOff ? '💬 Chat is off' : '💬 Chat is on';
    $('chat').classList.toggle('off', v.chatOff);
    $('church-party').checked = v.churchParty !== false;
    if (document.activeElement !== $('words')) $('words').value = v.words.join('\n');
    if (stale('quick', recent)) {
      const list = [...new Set([...recent, ...READY])].slice(0, 6);
      $('quick').replaceChildren(...list.map((text) => el('button', { class: 'q', type: 'button', title: `Announce: ${text}`, text, on: { click: () => announce(text) } })));
    }

    // People.
    $('people-count').textContent = v.max ? `${here} / ${v.max}` : String(here);
    $('knocking').hidden = !v.knocking.length;
    if (stale('knock-list', v.knocking)) {
      $('knock-list').replaceChildren(...v.knocking.map((n) => el('li', {},
        el('b', { text: n }),
        el('button', { class: 'btn small', type: 'button', text: 'Let in', on: { click: () => act({ op: 'admit', name: n }, `${n} may come in`) } }),
        el('button', { class: 'btn ghost small', type: 'button', text: 'Not now', on: { click: () => act({ op: 'refuse', name: n }) } }),
      )));
    }
    for (const b of $('team-count').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === v.teams.count));
    for (const b of $('sort').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.sort === sortBy));
    $('shuffle').hidden = !v.teams.count;
    drawPeople();

    // The game now.
    const now = $('now-game');
    if (v.countdown) now.replaceChildren(el('b', { text: `${KINDS[v.countdown.kind]} starts in ${Math.ceil(v.countdown.ms / 1000)} s` }));
    else if (m.kind === 'free') now.replaceChildren(el('b', { text: 'Free play' }), el('span', { class: 'muted', text: ` · first to 10 kills wins a round${v.rooms ? ` · players in ${v.rooms} Zombies room${v.rooms === 1 ? '' : 's'} (Stop brings them here)` : ''}` }));
    else {
      const side = (k) => (m.names?.[k] ? TEAM_NAMES[m.names[k]] : k === 'house' ? 'House' : 'Bungalow'); // the evening's names when its teams play it
      const extra = m.flag?.assault ? assaultLine(m.flag.assault) : m.kind === 'teams' && m.score ? ` · ${side('house')} ${m.score.house} – ${m.score.bungalow} ${side('bungalow')} (to ${m.goal})${m.open && m.starts ? ` · ${side('house')} from ${startName(m.starts.house.spot ? `near.${m.starts.house.place}` : m.starts.house.place)}, ${side('bungalow')} from ${startName(m.starts.bungalow.spot ? `near.${m.starts.bungalow.place}` : m.starts.bungalow.place)}` : ''}` : m.kind === 'zombies' && m.zombies ? ` · wave ${m.zombies.wave ?? ''}` : m.kind === 'flag' && m.score ? ` · Blue ${m.score.blue} – ${m.score.red} Red${m.flag?.sudden ? ' · sudden death' : ''}` : '';
      now.replaceChildren(el('b', { text: title ?? m.kind }), el('span', { text: `${m.phase === 'done' ? ' · over' : ''}${m.ms ? ` · ${clock(m.ms)} left` : ''}${extra}${m.look ? ` · ${LOOKS[m.look] ?? m.look}` : ''}` }), ...(m.result ? [el('p', { class: 'muted', text: m.result })] : [])); // (a null here was written out: "Paintnull")
    }
    // The Zombies duel, or Zombies in rooms (server/duel.mjs): every room's waves; Stop ends them all at once.
    if (v.duel && !v.countdown) {
      const d = v.duel;
      const sides = d.sides.map((x) => `${TEAM_NAMES[x.team]} ${x.out ? 'out at ' : ''}wave ${x.wave}${x.best > x.wave ? ` (best ${x.best})` : ''}, ${x.beaten} beaten, ${x.players} in`).join(' · ');
      // Zombies in rooms: a line a room (the one ahead first said), as the hall screen has it.
      if (d.kind === 'rooms') now.replaceChildren(el('b', { text: KINDS.rooms }), el('span', { text: `${d.phase === 'done' ? ' · over' : ''}${d.ms ? ` · ${clock(d.ms)}${d.phase === 'done' ? '' : ' left'}` : ''}` }),
        el('ul', { class: 'rooms-now' }, ...d.sides.map((x) => el('li', { class: d.winner === x.team ? 'won' : '' }, el('b', { text: roomName(x.team) }), el('span', { text: `wave ${x.wave}${x.best > x.wave ? ` (best ${x.best})` : ''}, ${x.beaten} beaten, ${x.players} in${d.winner === x.team ? ', wins' : ''}` })))));
      else now.replaceChildren(el('b', { text: `Zombies duel, ${d.kind === 'final' ? 'final' : 'warm-up'}${d.first > 1 ? ` from wave ${d.first}` : ''}` }), el('span', { text: `${d.phase === 'done' ? ' · over' : ''}${d.ms ? ` · ${clock(d.ms)}${d.phase === 'done' ? '' : ' left'}` : ''}` }), el('p', { class: 'muted', text: d.winner ? `${d.winner === 'draw' ? 'A draw' : `${TEAM_NAMES[d.winner]} wins`} · ${sides}` : sides }));
    }
    // Stop has something to stop: a game here, the Zombies duel, a countdown, or players in a Zombies room (it brings them back).
    $('stop').disabled = m.kind === 'free' && !v.duel && !v.countdown && !v.rooms;
    $('cancel').hidden = !v.countdown;

    // Programme.
    if (stale('programme', [v.programme, v.next])) {
      $('programme').replaceChildren(...(v.programme.length ? v.programme.map((e, i) => el('li', { class: i < v.next ? 'done' : i === v.next ? 'next' : '' },
        el('span', { text: describe(e) }),
        el('select', { class: 'look', 'aria-label': `Look of game ${i + 1}`, title: 'Its look while it runs. Paint: child-friendly for everyone. Real: the house rule’s child-friendly off, a player’s own Paintball kept.', on: { change: (ev) => { const look = ev.target.value || null; changeEntry(i, e, (list) => list.map((x, k) => (k === i ? { ...x, look } : x))); } } },
          ...Object.entries(LOOKS).map(([k, n]) => el('option', { value: k, selected: (e.look ?? '') === k, text: n }))),
        el('span', { class: 'acts' },
          el('button', { class: 'btn ghost small', type: 'button', title: 'Earlier', 'aria-label': 'Earlier', text: '↑', disabled: i === 0, on: { click: () => moveEntry(i, e, -1) } }),
          el('button', { class: 'btn ghost small', type: 'button', title: 'Later', 'aria-label': 'Later', text: '↓', disabled: i === v.programme.length - 1, on: { click: () => moveEntry(i, e, 1) } }),
          el('button', { class: 'btn ghost small', type: 'button', title: 'Play from here', 'aria-label': 'Play from here', text: '⟲', on: { click: () => act({ op: 'rewind', index: i }) } }),
          el('button', { class: 'btn ghost small danger', type: 'button', title: 'Remove', 'aria-label': 'Remove', text: '×', on: { click: () => changeEntry(i, e, (list) => list.filter((_, k) => k !== i)) } }),
        ))) : [el('li', { class: 'empty', text: 'Nothing planned yet. Add games below.' })]));
    }
    drawStarts();
    const nxt = v.programme[v.next];
    $('next').textContent = nxt ? `▶ Next: ${describe(nxt)}${nxt.look ? ` · ${LOOKS[nxt.look]}` : ''}` : v.programme.length ? 'Programme done' : 'Plan the evening below';
    $('next').disabled = !nxt || !!v.countdown;

    // Tonight.
    $('games-count').textContent = v.board.games ? `${v.board.games} game${v.board.games === 1 ? '' : 's'}` : '';
    if (stale('team-totals', v.board.teams)) {
      $('team-totals').replaceChildren(...v.board.teams.map((t) => el('span', { class: 'team-total' }, el('i', { style: `background:${t.color}` }), el('b', { text: TEAM_NAMES[t.id] }), el('span', { text: ` ${t.points}` }))));
    }
    if (stale('board', v.board.players)) {
      $('board').replaceChildren(...(v.board.players.length ? v.board.players.map((p, i) => el('tr', { class: p.here ? '' : 'away' },
        el('td', { text: String(i + 1) }), el('td', { text: p.name + (p.team ? ` (${TEAM_NAMES[p.team]})` : '') }), el('td', { text: String(p.points) }), el('td', { text: String(p.wins) }), el('td', { text: String(p.played) })))
        : [el('tr', {}, el('td', { colspan: '5', class: 'muted', text: 'No games played yet tonight.' }))]));
    }

    drawServer(worst);
  }

  /**
   * The teams game's starts in the form: tonight's for blue and red (the server's), every place and your own spots, the
   * metres between the two and a plain warning when they are close or far (it warns, it never refuses).
   */
  function drawStarts() {
    const st = v.starts;
    if (!st) return;
    const options = [...st.places.map((p) => [p.id, startName(p.id)]), ...st.marks.map((mk) => [mk.id, startName(mk.id)])];
    for (const team of ['blue', 'red']) {
      const sel = $(`g-${team}`);
      if (!stale(`g-${team}-box`, [options, st.now[team]])) continue;
      sel.replaceChildren(...options.map(([id, name]) => el('option', { value: id, selected: id === st.now[team], text: name })));
    }
    const [text, warn] = startsHint(st.now.blue, st.now.red);
    $('g-starts-hint').textContent = text;
    $('g-starts-hint').classList.toggle('warn', warn);
    drawGoal();
  }
  /** "Kills to win" left empty: the server's number (server/teamGoal.mjs) for who is here now and these minutes. */
  function drawGoal() {
    const g = v?.starts?.goals?.[(Number($('g-minutes').value) || 10) - 1];
    $('g-goal').placeholder = g ? String(g) : 'by players';
  }
  /** A start's name: a place, or your spot (`m3`, or `near.church` for the game's own copy) near one. */
  const startName = (id) => {
    if (typeof id === 'string' && id.startsWith('near.')) return `your spot near ${START_NAMES[id.slice(5)] ?? id.slice(5)}`;
    const mk = v?.starts?.marks.find((x) => x.id === id);
    return mk ? `your spot ${mk.id.slice(1)}, near ${START_NAMES[mk.near] ?? mk.near}` : START_NAMES[id] ?? id;
  };
  const centreOf = (id) => v?.starts?.marks.find((x) => x.id === id) ?? v?.starts?.places.find((p) => p.id === id) ?? null;
  /** The metres between two starts, or null. */
  const apart = (a, b) => {
    const p = centreOf(a);
    const q = centreOf(b);
    return p && q ? Math.round(Math.hypot(p.x - q.x, p.z - q.z)) : null;
  };
  /** The line under the two pickers: [text, a warning]. */
  const startsHint = (a, b) => {
    const d = apart(a, b);
    if (d === null) return ['', false];
    if (d < v.starts.near) return [`⚠ ${d} m apart: close. The teams would shoot each other as they start.`, true];
    if (d > v.starts.far) return [`⚠ ${d} m apart: far. The teams would hardly meet.`, true];
    return [`${d} m apart.`, false];
  };

  /** The people: found by what is typed, sorted as chosen, each with their team and one menu of actions. */
  function drawPeople() {
    const find = $('find').value.trim().toLowerCase();
    const list = [...v.players, ...(v.away ?? [])].filter((p) => !find || p.name.includes(find)); // the rooms' players too, tagged
    const by = { name: (a, b) => a.name.localeCompare(b.name), points: (a, b) => b.points - a.points || b.kills - a.kills, ping: (a, b) => (b.ping ?? -1) - (a.ping ?? -1), address: byAddress, link: byLink }[sortBy === 'address' && !showAddresses ? 'name' : sortBy] ?? ((a, b) => a.name.localeCompare(b.name));
    list.sort((a, b) => (a.role === 'admin') - (b.role === 'admin') || by(a, b));
    const teamIds = v.teams.list.slice(0, v.teams.count);
    const inRooms = v.duel?.kind === 'rooms' && v.duel.phase === 'playing' ? v.duel.sides.map((x) => x.team) : null; // Zombies in rooms: whom to put where
    drawLinkLines();
    const focused = document.activeElement?.dataset?.linkOf; // the signal being used keeps the focus through a redraw
    if (!stale('people-list', [list.map(({ link, ...p }) => ({ ...p, ping: p.ping === null ? null : Math.round(p.ping / 20) * 20, link: linkKey(p.name, link) })), teamIds, inRooms, find, sortBy, showAddresses])) return;
    if (!list.length) {
      $('people-list').replaceChildren(el('li', { class: 'empty', text: find ? `Nobody called “${find}”` : 'Nobody here yet. Players type the address shown when the server started.' }));
      return;
    }
    $('people-list').replaceChildren(...list.map((p) => {
      const me = p.role === 'admin';
      const inDuel = p.where?.startsWith('duel'); // the duel plays them for the team they had at its start: no move during it
      const team = inRooms
        // Zombies in rooms: their room, and another one for who wants to play together (the host as well).
        ? el('select', { 'aria-label': `Room of ${p.name}`, title: 'Their room. Another one: they go there at once, with a rifle and coins once the waves are up.', on: { change: (e) => e.target.value && act({ op: 'room', name: p.name, side: e.target.value }, `${p.name} goes to ${roomName(e.target.value).toLowerCase()}`) } },
          inDuel ? null : el('option', { value: '', selected: true, text: 'No room' }), ...inRooms.map((id) => el('option', { value: id, selected: p.where === `duel-${id}`, text: roomName(id) })))
        : teamIds.length && !me
        ? el('select', { 'aria-label': `Team of ${p.name}`, disabled: inDuel, title: inDuel ? 'In the Zombies duel: move them once it is over' : '', on: { change: (e) => act({ op: 'move', name: p.name, team: Number(e.target.value) }) } },
          ...teamIds.map((t, i) => el('option', { value: String(i), selected: p.team === t.id, text: TEAM_NAMES[t.id] })))
        : null;
      if (team) team.style.borderLeftColor = teamIds.find((t) => t.id === p.team)?.color ?? 'transparent';
      // The game's own ping (answered by the page: a busy device shows in it) beside the points only while sorted by it;
      // the row's number is the network's (the signal), the game's is in the signal's detail.
      const ping = p.ping === null || sortBy !== 'ping' ? '' : `game ${p.ping} ms`;
      const open = openLinks.has(p.name) && p.link;
      return el('li', { class: `${p.alive ? '' : 'down'}${open ? ' open' : ''}`, on: { click: (e) => p.link && !e.target.closest('button, select, a') && toggleLink(p.name) } },
        el('span', { class: 'who' }, el('b', { text: p.name }), me ? el('small', { text: ' (you)' }) : null, p.where && !(inRooms && inDuel) ? el('small', { class: 'tag', text: p.where === 'room' ? 'Zombies room' : roomName(p.where.slice(5)) ?? `duel ${p.where.slice(5)}` }) : null, p.muted ? el('small', { class: 'tag', text: 'muted' }) : null,
          addressOf(p)),
        signalOf(p),
        el('span', { class: `meta${ping && level('pingHigh', p.ping) ? ` lv${level('pingHigh', p.ping)}` : ''}`, text: `${p.points} pts${ping ? ` · ${ping}` : ''}` }),
        team ?? el('span'),
        me ? el('span') : el('button', { class: 'btn ghost small more', type: 'button', 'aria-label': `Actions for ${p.name}`, 'aria-haspopup': 'menu', text: '⋯', on: { click: (e) => openMenu(e.currentTarget, p) } }),
        open ? el('div', { class: 'link-detail', id: `link-${slug(p.name)}` }, ...linkLines(p).map((line, i) => el(i === 0 ? 'b' : 'span', { text: line }))) : null,
      );
    }));
    if (focused) [...$('people-list').querySelectorAll('[data-link-of]')].find((b) => b.dataset.linkOf === focused)?.focus();
  }

  // ------------------------------------------------------------------ each player's connection
  // From server/hostLink.mjs (GET /api/host?links=1): the network's round trip (WebSocket pings the browser answers by
  // itself), one of four grades drawn as a phone's signal (bars, so it reads without colour), and the game's own ping
  // (answered by the page's code) to tell a slow device from a slow network. When the server itself is late it says so
  // above the list, and the server has taken its own delay off before grading. Names go in with textContent only.

  const GRADES = [
    { cls: 'g0', word: 'Good', bars: 4 }, { cls: 'g1', word: 'Fair', bars: 3 }, { cls: 'g2', word: 'Poor', bars: 2 }, { cls: 'g3', word: 'Bad', bars: 1 },
  ];
  const SLOW = {
    none: 'The network and the device are fine.',
    device: 'The network is fine, the device is slow.',
    network: 'The network is slow.',
    both: 'The network is slow, and the device too.',
  };
  const openLinks = new Set(); // the names whose detail is open (this visit only)
  const ms = (n) => `${Math.round(n)} ms`;
  const slug = (name) => Array.from(name, (c) => c.codePointAt(0).toString(36)).join('-'); // an id from any name
  /** How long ago, as "12 min" or "1 h 5 min". */
  const ago = (t) => {
    const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  };

  /** The row's number: the round trip on average (the grade's own; the one now is in the detail), or why there is none. */
  function linkNumber(l) {
    if (!l || l.grade === null) return 'measuring';
    if (l.mean === null) return 'no answer';
    return ms(l.mean);
  }

  /** The detail's lines: the verdict first, then the numbers. */
  function linkLines(p) {
    const l = p.link;
    if (!l) return [];
    if (l.grade === null) return ['Measuring: the first answer comes within a few seconds.'];
    const lines = [`${GRADES[l.grade].word} connection. ${l.slow ? SLOW[l.slow] : ''}`.trim()];
    lines.push(l.mean === null ? 'No answer to the network\'s pings yet.' : `Round trip ${l.rtt === null ? 'none' : ms(l.rtt)} now, ${ms(l.mean)} on average, jitter ${l.jitter === null ? '–' : ms(l.jitter)}.`);
    lines.push(`The game's own ping: ${l.ping === null ? '–' : ms(l.ping)} (answered by the device, so a busy one shows here).`);
    lines.push(`Pings missed in the last minute: ${l.missed}${l.waiting ? ', one unanswered now' : ''}. Reconnects this evening: ${l.reconnects}.`);
    if (l.since) lines.push(`Connected since ${new Date(l.since).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' })} (${ago(l.since)}).`);
    return lines;
  }

  /** What a redraw depends on: the grade, the shown number, and the detail while it is open. */
  function linkKey(name, l) {
    if (!l) return null;
    return [l.grade, l.slow, linkNumber(l), openLinks.has(name) ? linkLines({ link: l }) : null];
  }

  /** The signal: four bars (as many lit as the grade allows) and the round trip; a tap or click opens the rest. */
  function signalOf(p) {
    const l = p.link;
    if (!l) return el('span');
    const g = l.grade === null ? null : GRADES[l.grade];
    const bars = svg('svg', { viewBox: '0 0 20 16', width: '20', height: '16', 'aria-hidden': 'true', class: 'bars' });
    for (let i = 0; i < 4; i++) bars.append(svg('rect', { x: String(i * 5 + 0.5), y: String(12 - i * 4), width: '3.5', height: String(4 + i * 4), rx: '1', class: g && i < g.bars ? 'lit' : '' }));
    const open = openLinks.has(p.name);
    const label = g ? `${g.word} connection, ${l.mean === null ? 'no answer' : `${linkNumber(l)} on average`}` : 'Connection: measuring';
    return el('button', {
      type: 'button', class: `signal ${g ? g.cls : 'gx'}`, 'data-link-of': p.name, 'aria-expanded': String(open), 'aria-controls': open ? `link-${slug(p.name)}` : null,
      'aria-label': `${label}. Show the details.`, title: linkLines(p).join('\n'),
      on: { click: () => toggleLink(p.name) },
    }, bars, el('span', { class: 'rtt', text: linkNumber(l) }), g && l.slow === 'device' ? el('i', { class: 'dev', text: 'device', title: SLOW.device }) : null);
  }

  /** A row's detail open or shut (a tap on the signal or on the row). */
  function toggleLink(name) {
    if (openLinks.has(name)) openLinks.delete(name);
    else openLinks.add(name);
    drawPeople();
  }

  /** Worst connection first: by grade, then the round trip (none at all is the worst), then the name. */
  function byLink(a, b) {
    const grade = (p) => p.link?.grade ?? -1;
    const rtt = (p) => (p.link?.grade == null ? -1 : p.link.mean ?? Infinity);
    return grade(b) - grade(a) || rtt(b) - rtt(a) || a.name.localeCompare(b.name);
  }

  /** The players' connections together (the admin's own left out): how many are graded, poor, on a slow device; the averages. */
  function linkCounts() {
    const graded = [...v.players, ...(v.away ?? [])].filter((p) => p.role !== 'admin' && p.link && p.link.grade !== null);
    return {
      graded: graded.length,
      poor: graded.filter((p) => p.link.grade >= 2).length,
      devices: graded.filter((p) => p.link.slow === 'device' || p.link.slow === 'both').length,
      means: graded.map((p) => p.link.mean).filter((m) => typeof m === 'number').sort((a, b) => a - b),
    };
  }

  /** Above the list: the server's own delay, if any, and how many have a poor connection (nothing when all are good). */
  function drawLinkLines() {
    const say = (id, text) => $(id).textContent !== text && ($(id).textContent = text); // a status line speaks only when it changes
    const busy = !!v.load?.busy;
    $('link-busy').hidden = !busy;
    say('link-busy', busy ? 'The server is busy: connections may look worse than they are. Its own delay is not counted against anyone.' : '');
    const { graded, poor, devices } = linkCounts();
    const parts = [];
    if (poor) parts.push(`${poor} of ${graded} ${poor === 1 ? 'has' : 'have'} a poor connection.`);
    if (devices) parts.push(`${devices} ${devices === 1 ? 'device is' : 'devices are'} slow.`);
    $('link-line').hidden = !parts.length;
    say('link-line', parts.join(' '));
  }

  // ------------------------------------------------------------------ the players' network addresses
  // Each connection's address as the server read it (server/host.mjs connectionOf), to find a device in the network's
  // own logs. Asked of the server only while shown, and by Copy list; hidden when the page opens (others may see this
  // screen). Shown as text only (textContent), never as HTML.

  /** An IPv4 address as the network's own logs write it: Node gives a dual-stack socket's as ::ffff:a.b.c.d. */
  function plainAddress(ip) {
    return String(ip ?? '').replace(/^::ffff:(?=\d{1,3}(\.\d{1,3}){3}$)/i, '');
  }

  /** Order by address: IPv4 by its numbers, then IPv6, then the unknown; the name when two are the same. */
  function byAddress(a, b) {
    const key = (ip) => {
      const s = plainAddress(ip);
      const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
      return m ? `4${m.slice(1).map((n) => n.padStart(3, '0')).join('.')}` : s.includes(':') ? `6${s.toLowerCase()}` : '9';
    };
    return key(a.ip).localeCompare(key(b.ip)) || a.name.localeCompare(b.name);
  }

  /** "2026-11-21 19:02:11" on this computer's clock (as a network log beside it writes it). */
  const stamp = (ms) => new Date(ms).toLocaleString('sv-SE');

  /** The address line in a player's row: only while the switch is on. */
  function addressOf(p) {
    if (!showAddresses || !p.ip) return null;
    return el('small', { class: 'address', text: plainAddress(p.ip), title: p.since ? `Connected since ${stamp(p.since)}` : '' });
  }

  /** Text to the clipboard: the Clipboard API where the page is secure (https, localhost), else the older copy command (plain http on the hall's network). */
  async function toClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const box = el('textarea', { readonly: true, 'aria-hidden': 'true', class: 'copy-box' });
      box.value = text;
      document.body.append(box);
      box.select();
      let done = false;
      try {
        done = document.execCommand('copy');
      } catch {
        // no way to copy here
      }
      box.remove();
      return done;
    }
  }

  /** Copy list: everyone connected (the house and the rooms), one line each: name, team, address, connected since, tab-separated. */
  async function copyList() {
    let data;
    try {
      const r = await fetch('/api/host?addresses=1', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      data = await r.json();
    } catch {
      return toast('No answer from the server', true);
    }
    const list = [...data.players, ...(data.away ?? [])].sort(sortBy === 'address' ? byAddress : (a, b) => a.name.localeCompare(b.name));
    const lines = list.map((p) => [
      p.name, TEAM_NAMES[p.team] ?? '-', p.ip ? plainAddress(p.ip) : 'unknown', p.since ? stamp(p.since) : '-',
    ].join('\t'));
    const text = [`Players connected at ${stamp(Date.now())} (this computer's clock)`, ['Name', 'Team', 'Address', 'Connected since'].join('\t'), ...lines].join('\n');
    if (await toClipboard(text)) toast(`Copied ${list.length} player${list.length === 1 ? '' : 's'}`);
    else toast('This browser would not copy. Try again in Chrome or Edge.', true);
  }

  /** One player's actions, in a small menu by the button. */
  function openMenu(anchor, p) {
    const pop = $('menu-pop');
    const close = () => {
      pop.hidden = true;
      anchor.focus();
    };
    const item = (text, f, cls = '') => el('button', { type: 'button', role: 'menuitem', class: cls, text, on: { click: () => (f(), close()) } });
    const kick = el('button', { type: 'button', role: 'menuitem', class: 'danger' });
    twice(kick, 'Kick for 10 minutes', 'Click again to kick', { op: 'kick', name: p.name }, `${p.name} is out for 10 minutes`, close);
    const ban = el('button', { type: 'button', role: 'menuitem', class: 'danger' });
    twice(ban, 'Kick for tonight', 'Click again: out tonight', { op: 'kick', name: p.name, evening: true }, `${p.name} is out for tonight`, close);
    pop.replaceChildren(
      el('p', { class: 'pop-name', text: p.name }),
      item('📍 Bring to me', () => act({ op: 'bring', name: p.name }, `${p.name} is on the way`)),
      item(p.muted ? '🔈 Unmute chat' : '🔇 Mute chat', () => act({ op: 'mute', name: p.name, on: !p.muted }, p.muted ? `${p.name} can chat again` : `${p.name} is muted`)),
      kick, ban,
    );
    const r = anchor.getBoundingClientRect();
    pop.hidden = false;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth))}px`;
    pop.style.top = `${Math.min(innerHeight - pop.offsetHeight - 8, r.bottom + 6) + scrollY}px`;
    pop.querySelector('button')?.focus();
  }
  document.addEventListener('click', (e) => {
    const pop = $('menu-pop');
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest?.('.more')) pop.hidden = true;
  });

  /** The share of players with a poor connection at each of the server's samples, since this page opened (at most 15 minutes). */
  const connHistory = [];

  /** The server's verdict, its figures each with the last fifteen minutes, and the computer it runs on. */
  function drawServer(worst) {
    const s = v.server;
    const samples = s?.samples ?? [];
    const last = samples.at(-1);
    const health = $('health');
    if (!last) {
      health.className = 'health';
      health.textContent = 'Measuring… the first figures come within five seconds.';
      $('meters').replaceChildren();
      return;
    }
    const busy = SERVER.filter((k) => level(k, last[k]) === worst && worst > 0);
    const NAMES = { tickMs: 'game tick', cpu: 'processor', lagMs: 'delays', mbitOut: 'network', memMB: 'memory' };
    health.className = `health ${LEVELS[worst].cls}`;
    health.replaceChildren(el('b', { text: `${LEVELS[worst].icon} ${LEVELS[worst].word}` }), el('span', { text: worst ? ` · look at: ${busy.map((k) => NAMES[k]).join(', ')}` : ' · plenty of room left' }));
    // The players' connections (server/hostLink.mjs grades, from the network's own ping): their own tile, never part of
    // the server's verdict. Many poor at once while the server is fine: the Wi-Fi is the likely cause.
    const c = linkCounts();
    const share = c.graded ? Math.round((c.poor / c.graded) * 100) : null;
    if (connHistory.at(-1)?.at !== last.at) {
      connHistory.push({ at: last.at, poorShare: share });
      if (connHistory.length > 180) connHistory.shift();
    }
    const mid = c.means.length ? Math.round(c.means[c.means.length >> 1]) : null;
    const connNote = !c.graded ? 'nobody playing'
      : c.poor * 2 > c.graded && c.graded >= 3 && !worst ? 'Most players at once: check the Wi-Fi'
        : `round trip: middle ${mid} ms · slowest ${Math.round(c.means.at(-1))} ms`;
    const meters = [
      { key: 'tickMs', title: 'Game tick', value: last.tickMs, unit: 'ms', note: `of ${s.tickBudgetMs} ms · slowest ${last.tickMaxMs} ms` },
      { key: 'cpu', title: 'Processor', value: last.cpu, unit: '%', note: 'of one core (the game uses one)' },
      { key: 'lagMs', title: 'Delays', value: last.lagMs, unit: 'ms', note: 'how late the server answers, at worst' },
      { key: 'mbitOut', title: 'Network out', value: last.mbitOut, unit: 'Mbit/s', note: `${last.kbOutPerSec} KB/s · ${last.outPerSec} messages/s` },
      { key: 'poorShare', title: 'Players\' connections', value: c.graded ? `${c.poor} of ${c.graded}` : null, unit: c.graded ? 'poor' : '', level: level('poorShare', share), note: connNote, history: connHistory, sparkUnit: '% poor', sort: true },
      { key: 'memMB', title: 'Memory', value: last.memMB, unit: 'MB', note: `${last.heapMB} MB in use by the game` },
    ];
    if (stale('meters', [samples.length, last.at, c.poor, c.graded, connNote])) {
      $('meters').replaceChildren(...meters.map((mt) => {
        const lv = mt.level ?? level(mt.key, mt.value);
        // The connections tile sorts the list by connection, worst first, and goes there.
        const toList = () => {
          sortBy = 'link';
          store.set('sort', sortBy);
          render();
          $('people').scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        return el('div', { class: `meter lv${lv}${mt.sort ? ' to-list' : ''}`, ...(mt.sort ? { role: 'button', tabindex: '0', title: 'Sort the list by connection, worst first', on: { click: toList, keydown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toList()) } } : {}) },
          el('div', { class: 'meter-head' }, el('span', { text: mt.title }), el('i', { class: 'state', text: LEVELS[lv].icon, title: LEVELS[lv].word })),
          el('div', { class: 'meter-value' }, el('b', { text: mt.value === null ? '–' : String(mt.value) }), el('small', { text: ` ${mt.unit}` })),
          spark(mt.history ?? samples, mt.key, mt.title, mt.sparkUnit ?? mt.unit, s.every),
          el('div', { class: 'meter-note', text: mt.note }),
        );
      }));
    }
    const up = s.uptimeS;
    $('server-about').textContent = `${last.players} playing · ${last.watchers} watching · ${last.rooms} Zombies room${last.rooms === 1 ? '' : 's'} · up ${up >= 3600 ? `${Math.floor(up / 3600)} h ` : ''}${Math.floor((up % 3600) / 60)} min · ${s.cores} cores, ${Math.round(last.sysFreeMB / 102.4) / 10} of ${Math.round(s.sysTotalMB / 102.4) / 10} GB free · Node ${s.node}${s.inDocker ? ' · in Docker' : ''}`;
    // Since the server started (server/monitor.mjs totals): errors it caught and went on from (server/guard.mjs), and pages
    // too slow to keep up (server/backpressure.mjs): ticks skipped for them, and those closed to start fresh.
    const tot = s.totals ?? {};
    $('server-faults').textContent = `Since the start: ${tot.faults ?? 0} error${tot.faults === 1 ? '' : 's'} caught · slow pages: ${tot.slowSkips ?? 0} tick${tot.slowSkips === 1 ? '' : 's'} skipped, ${tot.slowCloses ?? 0} closed to start fresh`;
  }

  /** The last fifteen minutes of one figure as a thin line; pointing at it says the value and when. */
  function spark(samples, key, title, unit, every) {
    const W = 160, H = 34, P = 2;
    const vals = samples.map((x) => x[key]);
    const nums = vals.filter((x) => typeof x === 'number');
    const max = Math.max(1e-9, ...nums, LIMITS[key]?.[0] ?? 0);
    const x = (i) => P + (samples.length < 2 ? W - 2 * P : (i / (samples.length - 1)) * (W - 2 * P));
    const y = (val) => H - P - (val / max) * (H - 2 * P);
    const box = el('div', { class: 'spark' });
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: String(H), role: 'img', 'aria-label': `${title}, last ${Math.round((samples.length * every) / 60000)} minutes` });
    // The line where a figure becomes busy, when it is in sight.
    const warn = LIMITS[key]?.[0];
    if (warn !== undefined && warn <= max) s.append(svg('line', { x1: P, x2: W - P, y1: y(warn), y2: y(warn), class: 'limit-line' }));
    const pts = vals.map((val, i) => (typeof val === 'number' ? `${x(i).toFixed(1)},${y(val).toFixed(1)}` : null)).filter(Boolean);
    if (pts.length) s.append(svg('polyline', { points: pts.join(' '), class: 'line' }));
    const cross = svg('line', { y1: 0, y2: H, class: 'cross', visibility: 'hidden' });
    const dot = svg('circle', { r: 3.5, class: 'dot', visibility: 'hidden' });
    s.append(cross, dot);
    const tip = el('div', { class: 'tip', hidden: true });
    box.append(s, tip);
    const show = (clientX) => {
      const r = s.getBoundingClientRect();
      const frac = (((clientX - r.left) / r.width) * W - P) / (W - 2 * P);
      const i = Math.max(0, Math.min(samples.length - 1, Math.round(frac * (samples.length - 1))));
      const val = vals[i];
      if (typeof val !== 'number') return;
      for (const [k, a] of [['x1', x(i)], ['x2', x(i)]]) cross.setAttribute(k, a);
      dot.setAttribute('cx', x(i));
      dot.setAttribute('cy', y(val));
      cross.setAttribute('visibility', 'visible');
      dot.setAttribute('visibility', 'visible');
      const ago = Math.round((Date.now() - samples[i].at) / 1000);
      tip.textContent = `${val} ${unit} · ${ago < 60 ? `${ago} s` : `${Math.round(ago / 60)} min`} ago`;
      tip.hidden = false;
      tip.style.left = `${Math.min(r.width - tip.offsetWidth, Math.max(0, (x(i) / W) * r.width - tip.offsetWidth / 2))}px`;
    };
    s.addEventListener('pointermove', (e) => show(e.clientX));
    s.addEventListener('pointerleave', () => {
      cross.setAttribute('visibility', 'hidden');
      dot.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    });
    return box;
  }

  // ------------------------------------------------------------------ helpers and controls

  /** Zombies in rooms: 'r2' is room 2 (server/nightRooms.mjs ROOM_SIDES); null for a duel's blue and red. */
  const roomName = (id) => (/^r[1-4]$/.test(id) ? `Room ${id.slice(1)}` : null);
  const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
  /**
   * Attack and defend as it stands (server/assault.mjs view): the round or the break, who defends where, how far the flag
   * got, and each round played (the capture's time, or how far it got).
   */
  const assaultLine = (a) => {
    const where = a.round === 1 ? 'the church' : 'the Sparrenhof';
    const done = a.results.map((r, i) => `round ${i + 1}: ${TEAM_NAMES[r.def === 'blue' ? 'red' : 'blue']} ${r.ms === null ? `got ${r.best}%` : `captured in ${(r.ms / 1000).toFixed(1)} s`}`);
    const now = a.phase === 'break' ? 'break before round 2' : `round ${a.round} of 2, ${TEAM_NAMES[a.def]} defends ${where}, flag ${a.best}% of the way`;
    return ` · ${[now, ...done].join(' · ')}`;
  };
  /** The teams game in the programme: its name, where each team starts and how far apart, a warning when close or far. */
  const teamsPart = (e) => {
    if ((e.blue ?? 'house') === 'house' && (e.red ?? 'bungalow') === 'bungalow') return 'House against bungalow';
    const d = apart(e.blue, e.red);
    const [hint, warn] = startsHint(e.blue, e.red);
    return `Team against team, blue at ${startName(e.blue)}, red at ${startName(e.red)}${d === null ? '' : `, ${warn ? hint.replace(/: .*/, '') : `${d} m apart`}`}`;
  };
  const describe = (e) => `${e.kind === 'teams' ? teamsPart(e) : KINDS[e.kind]}${e.kind === 'assault' ? `, ${TEAM_NAMES[e.defend] ?? 'Blue'} defends the church first` : ''}${e.kind === 'duel' ? (e.duel === 'final' ? `, final${e.wave > 1 ? ` from wave ${e.wave}` : ''}` : ', warm-up') : ''}${e.kind === 'zombies' || e.kind === 'rooms' ? ` at ${PLACES[e.place] ?? e.place}` : ''}${e.kind === 'rooms' ? `, ${e.rooms ? `${e.rooms} rooms` : 'as few rooms as hold everyone'}${e.host === false ? ', without you' : ''}` : ''}${e.kind === 'flag' ? `, ${FIELDS[e.place] ?? e.place}` : ''}${e.minutes ? `, ${e.minutes} min` : ''}${e.goal ? `, to ${e.goal}` : e.kind === 'teams' ? ', kills to win by how many play' : ''}`;
  /** The programme as `change` makes it of the one the server has when the press's turn comes (presses.js). */
  const setProgramme = (change) => act(() => ({ op: 'programme', list: change([...(v?.programme ?? [])]) }));
  /** The same for the game in row `i`, `e` when it was pressed: another game there by now (a row above it went) is left alone. */
  const changeEntry = (i, e, change) => act(() => {
    const list = [...(v?.programme ?? [])];
    if (JSON.stringify(list[i]) === JSON.stringify(e)) return { op: 'programme', list: change(list) };
    toast('The programme changed meanwhile: press again', true);
    return null;
  });
  const moveEntry = (i, e, d) => changeEntry(i, e, (list) => {
    [list[i], list[i + d]] = [list[i + d], list[i]];
    return list;
  });
  const formEntry = () => {
    const kind = $('g-kind').value;
    const minutes = Number($('g-minutes').value) || undefined;
    const goal = kind === 'teams' ? Number($('g-goal').value) || undefined : undefined;
    const duel = kind === 'duel' ? $('g-duel').value : undefined;
    const wave = duel === 'final' ? Number($('g-wave').value) : undefined; // the final's first wave
    const defend = kind === 'assault' ? $('g-defend').value : undefined; // Attack and defend: who defends the church in round 1
    const starts = kind === 'teams' ? { blue: $('g-blue').value || undefined, red: $('g-red').value || undefined } : {}; // the teams game: where each team starts
    const rooms = kind === 'rooms' ? { rooms: Number($('g-rooms').value) || undefined, host: $('g-host').checked } : {}; // Zombies in rooms: how many, and whether you play too
    return { kind, ...rooms, place: kind === 'zombies' || kind === 'rooms' ? $('g-place').value : kind === 'flag' ? $('g-field').value : kind === 'assault' ? 'assault' : 'house', minutes: kind === 'zombies' || duel === 'final' ? undefined : minutes, goal, look: $('g-look').value || null, duel, wave, defend, ...starts };
  };
  const showFields = () => {
    const kind = $('g-kind').value;
    $('g-place-label').hidden = kind !== 'zombies' && kind !== 'rooms';
    for (const id of ['g-rooms-label', 'g-host-label']) $(id).hidden = kind !== 'rooms';
    $('g-field-label').hidden = kind !== 'flag';
    $('g-defend-label').hidden = kind !== 'assault';
    $('g-minutes').max = kind === 'assault' ? '15' : '30'; // Attack and defend: each round's minutes
    $('g-goal-label').hidden = kind !== 'teams';
    for (const id of ['g-blue-box', 'g-red-box', 'g-starts-hint']) $(id).hidden = kind !== 'teams';
    $('g-minutes').disabled = kind === 'zombies' || (kind === 'duel' && $('g-duel').value === 'final');
    $('g-duel-label').hidden = kind !== 'duel';
    $('g-wave-label').hidden = kind !== 'duel' || $('g-duel').value !== 'final';
  };
  // ---- How many may play at once: empty for as many as the server carries (server/capacity.mjs: newcomers wait only
  // when it is near its limit), or any whole number from 2 up, the host's alone. Past what was measured as comfortable
  // for a page among the others, a line says so; it never refuses a number.
  // TESTED: tools/dev/crowd.mjs and tools/dev/crowdpage.mjs, 12 Dec 2026 (see DECISIONS.md).
  const TESTED = 100;
  const limitOf = (text) => (!text.trim() ? 0 : /^\s*\d+\s*$/.test(text) && Number.isSafeInteger(Number(text)) && Number(text) >= 2 ? Number(text) : null);
  /** The field as the server has it (unless the host is typing in it), and its line. */
  function showLimit() {
    const limit = $('limit');
    if (document.activeElement !== limit) limit.value = v.max ? String(v.max) : '';
    limitNote();
  }
  /** The line under the field: past TESTED, what that means; a number the field can't take, what it takes. */
  function limitNote() {
    const text = $('limit').value;
    const n = limitOf(text);
    const note = $('limit-note');
    note.textContent = n === null ? 'A whole number, 2 or more, or empty for no limit.' : n === 0 ? 'No limit: newcomers wait only when the server is near its limit (at most 200).' : n > TESTED ? `Tested up to ${TESTED} players. Above that the game may stutter on weaker devices.` : '';
    note.classList.toggle('bad', n === null);
    note.hidden = !note.textContent;
  }
  function setLimit() {
    const n = limitOf($('limit').value);
    if (n === null || n === v?.max) return;
    act({ op: 'limit', max: n }, n ? `${n} players at once` : 'No limit: as many as the server carries');
  }
  function announce(text) {
    act({ op: 'announce', text, secs: Number($('announce-secs').value) }, `Announced: ${text}`);
    recent = [text, ...recent.filter((x) => x !== text)].slice(0, 4);
    store.set('recent', recent);
  }

  $('g-kind').replaceChildren(...Object.entries(KINDS).map(([k, n]) => el('option', { value: k, text: n })));
  $('g-place').replaceChildren(...Object.entries(PLACES).map(([k, n]) => el('option', { value: k, text: n })));
  $('g-kind').addEventListener('change', () => { if ($('g-kind').value === 'rooms') $('g-place').value = 'sparrenhof'; }); // where rooms play best: the first choice
  $('g-look').replaceChildren(...Object.entries(LOOKS).map(([k, n]) => el('option', { value: k, text: n })));
  $('g-field').replaceChildren(...Object.entries(FIELDS).map(([k, n]) => el('option', { value: k, text: n })));
  $('g-kind').addEventListener('change', showFields);
  $('g-minutes').addEventListener('input', drawGoal);
  // The teams game's starts: a place picked is tonight's start for that team at once; "Where I stand" makes the spot where
  // the server has you in the game that team's start (the page sends only the team: server/host.mjs mark).
  const setStarts = () => act({ op: 'starts', blue: $('g-blue').value, red: $('g-red').value }, `Blue starts at ${startName($('g-blue').value)}, red at ${startName($('g-red').value)}`);
  $('g-blue').addEventListener('change', setStarts);
  $('g-red').addEventListener('change', setStarts);
  $('g-blue-here').addEventListener('click', () => act({ op: 'mark', team: 'blue' }, 'Blue starts where you stand'));
  $('g-red-here').addEventListener('click', () => act({ op: 'mark', team: 'red' }, 'Red starts where you stand'));
  $('g-duel').addEventListener('change', showFields);
  showFields();

  const doorsToggle = () => act({ op: 'lock', on: !v.locked }, v.locked ? 'Doors open' : 'Doors locked: newcomers wait at the door');
  $('doors').addEventListener('click', doorsToggle);
  $('chip-doors').addEventListener('click', doorsToggle);
  $('limit').addEventListener('input', limitNote);
  $('limit').addEventListener('change', setLimit);
  $('freeze').addEventListener('click', () => act({ op: 'freeze', on: !v.frozen, text: $('freeze-text').value }, v.frozen ? 'Everyone can move again' : 'Everyone stands still'));
  $('announce-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('announce').value.trim();
    if (!text) return;
    announce(text);
    $('announce').value = '';
  });
  $('bring-all').addEventListener('click', () => act({ op: 'bring', name: '*' }, 'Everyone is on the way to you'));
  $('chat').addEventListener('click', () => act({ op: 'chat', on: v.chatOff }, v.chatOff ? 'Chat on' : 'Chat off'));
  $('church-party').addEventListener('change', (e) => act({ op: 'churchParty', on: e.target.checked }, e.target.checked ? 'The lever in the church works' : 'The lever in the church is stuck'));
  for (const b of $('team-count').querySelectorAll('button')) b.addEventListener('click', () => act({ op: 'teams', count: Number(b.dataset.n) }, Number(b.dataset.n) ? `${b.dataset.n} teams, shuffled` : 'No teams'));
  for (const b of $('sort').querySelectorAll('button')) {
    b.addEventListener('click', () => {
      sortBy = b.dataset.sort;
      store.set('sort', sortBy);
      render();
    });
  }
  $('show-addresses').checked = false; // never kept on from before (a browser may restore a checkbox on reload)
  $('show-addresses').addEventListener('change', (e) => {
    showAddresses = e.target.checked;
    $('sort-address').hidden = !showAddresses;
    if (v) render(); // hidden at once; shown with the next view, which brings them
    refresh();
  });
  $('copy-list').addEventListener('click', copyList);
  $('find').addEventListener('input', () => v && render());
  $('shuffle').addEventListener('click', () => act({ op: 'shuffle' }, 'Teams shuffled'));
  $('words-save').addEventListener('click', () => act({ op: 'words', list: $('words').value.split(/\s*\n\s*/).filter(Boolean) }, 'Words saved'));
  $('stop').addEventListener('click', () => act({ op: 'stop' }, 'Stopped'));
  $('cancel').addEventListener('click', () => act({ op: 'cancel' }, 'Called off'));
  /**
   * A number the server would not take (server/host.mjs entry) is said here, never dropped quietly: a round of Attack and
   * defend lasts 1 to 15 minutes (ASSAULT_MINUTES), another game 1 to 30; the kills to win are 5 to 300 (teamGoal.mjs).
   */
  const wrong = (e) => {
    const within = (n, lo, hi) => n === undefined || (Number.isInteger(n) && n >= lo && n <= hi);
    const text = e.kind === 'assault' && !within(e.minutes, 1, 15) ? 'Attack and defend: each round 1 to 15 minutes' : !within(e.minutes, 1, 30) ? 'A game lasts 1 to 30 minutes' : !within(e.goal, 5, 300) ? 'Kills to win: 5 to 300' : '';
    if (text) toast(text, true);
    return !!text;
  };
  $('game-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const entry = formEntry();
    if (!wrong(entry)) act({ op: 'start', ...entry }, 'Starting in 10 seconds');
  });
  $('add').addEventListener('click', (e) => {
    if (e.detail > 1) return; // a double click adds it once
    const entry = formEntry();
    if (!wrong(entry)) setProgramme((list) => [...list, entry]);
  });
  $('next').addEventListener('click', () => act({ op: 'next' }, 'Starting in 10 seconds'));
  twice($('reset'), 'Start a new evening', 'Sure? Points, teams, mutes and the lock go', { op: 'reset' }, 'A new evening');
  // Keys: / to announce, Esc to close a menu.
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('menu-pop').hidden = true;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
    if (e.key === '/' && !typing) {
      e.preventDefault();
      $('announce').focus();
    }
  });

  refresh();
  setInterval(refresh, 1000);
})();
