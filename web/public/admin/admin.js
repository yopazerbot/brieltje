// The admin page (brieltje.be/admin): log in with the game's admin account, then five tabs, kept
// current by a live stream (GET /api/admin/live: today's numbers, who is playing, new log lines,
// changed sign-ups and feedback); the overview's period is fetched again every minute.
// The address's hash picks the tab (#overview, #signups, #gamenight, #feedback, #logins, #online), so a tab can be
// linked and back and forward work. The last tab, the period and the hour chart's measure are
// remembered in this browser (localStorage, keys starting with briel.admin.), a convenience only.
// Overview: how much the game is played (server/stats.mjs: totals per day and per hour, nothing per
// person) for a period against the period before, by the hour, per day, week or month, and how people
// play. The period: Today, 7 or 30 days at hand, and under "More" every preset (server/statsRange.mjs:
// the server works out their dates) and a range of your own, checked here and again on the server. The
// chosen period is remembered in this browser. Every date comes from the server's Belgian calendar:
// the page never takes a day from the browser's time zone.
// Sign-ups: the interest page's sign-ups (server/interest.mjs) with status, notes, plans and delete.
// Game night: the night's place, date and time, and its registrations (server/gamenight.mjs).
// Feedback: players' stars and comments (server/feedback.mjs) with their name, address and time.
// Logins: the login log. Online now.
// Control panel (#night): links to every page of the night (drawNight). Accounts, Homes, Security: the players'
// accounts, the code-locked homes, two-step login and the admin sessions.
// The console's frame: a sidebar of sections in groups (a drawer on a phone), status cards on the overview, a toast
// for every result (toast) and a dialog that names what a destructive action does before it is done (ask).
// Everything a visitor typed or a server log holds is shown with textContent, never as HTML.
(() => {
  const $ = (id) => document.getElementById(id);
  const WHEN = { weekday: 'Weekday evening', saturday: 'Saturday', sunday: 'Sunday' };
  const STATUS = ['new', 'contacted', 'modelled', 'declined'];
  const EVENTS = {
    login_ok: ['Admin logged in', 'good', 'in'], join_ok: ['Joined as a guest', 'good', 'in'], mp_join: ['Entered the game', '', 'in'],
    account_created: ['Account made', 'good', 'in'], account_login: ['Logged in to an account', 'good', 'in'],
    account_login_failed: ['Wrong account password', 'bad', 'failed'], account_password_wrong: ['Wrong current password', 'bad', 'failed'],
    account_password: ['Account password changed', '', ''], account_deleted: ['Account deleted', '', 'admin'], account_reset: ['Account given a new password', '', 'admin'],
    account_off: ['Account turned off', '', 'admin'], account_on: ['Account turned on', '', 'admin'], accounts_pruned: ['Unused accounts deleted', '', 'admin'], board_removed: ['Board scores removed', '', 'admin'],
    room_opened: ['Zombies room opened', '', ''], room_closed: ['Zombies room closed', '', ''],
    login_mfa_failed: ['Wrong two-step code at login', 'bad', 'failed'], mfa_code_failed: ['Wrong two-step code', 'bad', 'failed'],
    mfa_on: ['Two-step login turned on', '', 'admin'], mfa_off: ['Two-step login turned off', '', 'admin'], mfa_codes: ['New recovery codes', '', 'admin'],
    admin_logout_others: ['Other admin sessions logged out', '', 'admin'],
    passkey_added: ['Passkey added', '', 'admin'], passkey_removed: ['Passkey removed', '', 'admin'], passkeys_reset: ['Passkeys removed (new admin password)', 'bad', 'admin'],
    login_passkey_failed: ['Passkey login failed', 'bad', 'failed'], passkey_reauth_failed: ['Wrong password or passkey before adding a passkey', 'bad', 'failed'],
    mfa_recovery_used: ['Recovery code used', '', 'admin'], mfa_reset: ['Two-step login off (new admin password)', 'bad', 'admin'],
    login_failed: ['Wrong password', 'bad', 'failed'], pin_failed: ['Wrong PIN', 'bad', 'failed'], pin_limited: ['PIN guessing paused for everyone', 'bad', 'failed'],
    pin_limited_address: ['PIN guessing paused for everyone at an address', 'bad', 'failed'], pin_limited_device: ['PIN guessing paused for one browser', 'bad', 'failed'],
    join_refused_kick: ['New browser refused after a kick', 'bad', 'failed'],
    login_admin_limited: ['Admin login paused', 'bad', 'failed'], login_blocked_kicked: ['Removed player tried again', 'bad', 'failed'], lockouts_lifted: ['Lockouts lifted', '', 'admin'],
    solo_start: ['Started alone (name as typed)', '', 'solo'], kick: ['Player removed', '', 'admin'], pin_changed: ['PIN changed', '', 'admin'], rules: ['House rules changed', '', 'admin'], round_won: ['Round won', '', ''],
  };
  const TABS = ['overview', 'online', 'night', 'gamenight', 'accounts', 'signups', 'feedback', 'homes', 'security', 'logins'];
  // Each section's page title and the line under it.
  const PAGES = {
    overview: ['Overview', 'How much the game is played, and what is on now.'],
    online: ['Online now', 'Who is playing right now, and the open Zombies rooms.'],
    night: ['Game night control panel', 'Every page for the evening, in the order of the night.'],
    gamenight: ['Registrations', 'Who signed up for the game night, and the mails they get.'],
    accounts: ['Accounts', "The players' own accounts."],
    signups: ['Interest sign-ups', 'People who want to play together or want their house in the game.'],
    feedback: ['Feedback', 'Stars and comments from players.'],
    homes: ['Homes', 'The code-locked homes and the accounts that keep access.'],
    security: ['Security', 'Two-step login, passkeys and the admin sessions.'],
    logins: ['Login log', 'Logins, joins, failed attempts and admin actions of the last 90 days.'],
  };
  const PERIODS = {
    today: 'Today', yesterday: 'Yesterday', d7: 'Last 7 days', d14: 'Last 14 days', d30: 'Last 30 days', month: 'This month', lastMonth: 'Last month',
    quarter: 'This quarter', lastQuarter: 'Last quarter', year: 'This year', all: 'All time', custom: 'Custom range',
  };
  // The hour chart's measures: the button, and a number of them in a tooltip.
  const METRICS = {
    players: ['Players', (n) => count(n, 'player')],
    visitors: ['Visitors', (n) => count(n, 'visitor')],
    starts: ['Games started', (n) => count(n, 'game')],
    minutes: ['Minutes played', (n) => `${fmt(n)} min played`],
  };
  // Remembered in this browser, a convenience only: a private window or blocked storage starts at the defaults.
  const saved = {
    get(k) {
      try {
        return localStorage.getItem(`briel.admin.${k}`);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(`briel.admin.${k}`, v);
      } catch {
        // not kept
      }
    },
  };
  let entries = [];
  let log = [];
  let feedback = [];
  let night = { event: null, entries: [] }; // the game night: its details and registrations
  let hostNow = null; // the host page's view (what is played now, the programme), for the control panel's status line
  let tab = 'overview';
  let period = Object.hasOwn(PERIODS, saved.get('period') ?? '') ? saved.get('period') : 'today';
  let custom = { from: saved.get('from') ?? '', to: saved.get('to') ?? '' }; // the range of your own, when period is 'custom'
  if (period === 'custom' && !(custom.from && custom.to)) period = 'today';
  let metric = Object.hasOwn(METRICS, saved.get('hours') ?? '') ? saved.get('hours') : 'players';
  let stats = null; // the last /api/admin/stats answer, today's numbers updated live
  let playing = { together: [], alone: [] };
  let live = null;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  /** A cell that shows `text` and sorts by `value` (a date as the server sent it, a number). */
  const sortTd = (text, value, cls) => {
    const td = el('td', cls, text);
    td.dataset.sort = String(value ?? '');
    return td;
  };
  const svg = (tag, attrs = {}) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  const post = (url, data, method = 'POST') =>
    fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  const fmt = (n) => Math.round(n).toLocaleString('en-GB');
  const count = (n, one) => `${fmt(n || 0)} ${Math.round(n || 0) === 1 ? one : `${one}s`}`;
  const addrs = (n) => `${fmt(n || 0)} ${Math.round(n || 0) === 1 ? 'address' : 'addresses'}`;
  const hh = (i) => String(i).padStart(2, '0');
  // Dates as the server's Belgian calendar gives them (YYYY-MM-DD), drawn at noon UTC in UTC: no time zone can shift them.
  const cal = (d) => {
    const [y, m, n] = d.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, n, 12));
  };
  const dayFmt = (d, o) => cal(d).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
  const dayName = (d) => dayFmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
  const dayShort = (d) => dayFmt(d, { day: 'numeric', month: 'short' });
  const dayLong = (d) => dayFmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
  const nextDay = (d) => new Date(cal(d).getTime() + 86400_000).toISOString().slice(0, 10);
  const dur = (min) => {
    const m = Math.round(min);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${hh(m % 60)} min`;
  };
  const avgDur = (min) => (min < 10 ? `${(Math.round(min * 10) / 10).toFixed(1)} min` : dur(min));
  const debounce = (fn, ms) => {
    let t = 0;
    return () => {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  };

  // ---- the console's parts: times as "3 min ago" with the exact time on hover, toasts, the asking dialog, busy buttons
  /** A Belgian wall-clock time from the server ('YYYY-MM-DD HH:MM:SS', server/auth.mjs beTime) as a moment. */
  const beOffset = (ms) => {
    const z = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', timeZoneName: 'shortOffset' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value ?? '';
    const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(z);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
  };
  const beEpoch = (s) => {
    const guess = Date.parse(`${String(s).replace(' ', 'T')}Z`);
    return Number.isFinite(guess) ? guess - beOffset(guess) * 60_000 : NaN;
  };
  const exact = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/Brussels', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const beToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
  function ago(ms) {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    const d = Math.round(s / 86400);
    if (d === 1) return 'yesterday';
    if (d < 7) return `${d} days ago`;
    return new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'short', ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  }
  /** A <time> that says how long ago, with the exact time on hover; kept current by the minute (below). */
  function timeEl(ms) {
    if (!Number.isFinite(ms)) return el('span', 'muted', '–');
    const t = el('time', '', ago(ms));
    t.dateTime = new Date(ms).toISOString();
    t.title = exact(ms);
    t.dataset.at = String(ms);
    return t;
  }
  /** A table cell with a time: `ms` the moment, `sort` what it sorts by. */
  const timeTd = (ms, sort) => {
    const td = el('td', 'when');
    td.append(timeEl(ms));
    td.dataset.sort = String(sort ?? ms);
    return td;
  };
  /** A day ('YYYY-MM-DD'): today, yesterday, so many days ago, or the date; the full date on hover. */
  function dayEl(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return el('span', 'muted', '–');
    const n = Math.round((cal(beToday()) - cal(d)) / 86400_000);
    const text = n === 0 ? 'today' : n === 1 ? 'yesterday' : n > 1 && n < 7 ? `${n} days ago` : dayFmt(d, { day: 'numeric', month: 'short', year: 'numeric' });
    const t = el('time', '', text);
    t.dateTime = d;
    t.title = dayFmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return t;
  }
  setInterval(() => {
    for (const t of document.querySelectorAll('time[data-at]')) t.textContent = ago(Number(t.dataset.at));
  }, 60_000);

  /** A short note of what happened, bottom right; `tone` 'good' (default), 'bad' or 'info'. Text only. */
  function toast(text, tone = 'good') {
    const t = el('div', `toast ${tone}`, text);
    $('toasts').append(t);
    const gone = () => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 250);
    };
    setTimeout(gone, tone === 'bad' ? 7000 : 4200);
    t.addEventListener('click', gone);
    while ($('toasts').children.length > 4) $('toasts').firstElementChild.remove();
  }

  /**
   * Asks before an action, in a dialog: `title`, `text` (lines), the `ok` button named after the action, red when
   * `danger`. `input` ({ label, type, value, placeholder, check(v) → an error or '' }) asks for a value; `word` asks to
   * type it to confirm; `secret` shows something once with a copy button (a new password, a home's code) and is gone
   * from the page when the dialog closes. Resolves with the value (or true), or null when cancelled.
   */
  let asking = null;
  let showing = Promise.resolve(); // a secret on show: the next dialog waits for it, so a code is never closed unseen
  async function ask(opts) {
    await showing;
    const shown = askNow(opts);
    if (opts.secret) showing = shown.then(() => {}, () => {});
    return shown;
  }
  function askNow({ title, text = [], ok = 'OK', danger = false, cancel = 'Cancel', input = null, word = '', secret = '' }) {
    const d = $('ask');
    if (asking) asking(null);
    $('ask-title').textContent = title;
    $('ask-body').replaceChildren(...[].concat(text).filter(Boolean).map((line) => el('p', '', line)));
    const field = input || (word ? { label: `Type ${word} to confirm`, check: (v) => (v.trim() === word ? '' : `Type ${word} exactly.`) } : null);
    $('ask-field').hidden = !field;
    $('ask-err').hidden = true;
    const box = $('ask-input');
    box.removeAttribute('aria-invalid');
    if (field) {
      $('ask-label').textContent = field.label;
      box.type = field.type || 'text';
      box.value = field.value ?? '';
      box.placeholder = field.placeholder ?? '';
      // Suggestions under the field (names as option values, never as markup).
      $('ask-list').replaceChildren(...(field.list ?? []).map((v) => Object.assign(document.createElement('option'), { value: v })));
      if (field.list?.length) box.setAttribute('list', 'ask-list');
      else box.removeAttribute('list');
    }
    $('ask-secret').hidden = !secret;
    $('ask-code').textContent = secret;
    $('ask-ok').textContent = ok;
    $('ask-ok').className = `btn${danger ? ' danger solid' : ''}`;
    $('ask-cancel').hidden = cancel === null;
    $('ask-cancel').textContent = cancel ?? '';
    return new Promise((resolve) => {
      const done = (v) => {
        asking = null;
        $('ask-form').onsubmit = null;
        if (d.open) d.close();
        $('ask-code').textContent = ''; // a secret stays only while the dialog shows
        box.value = '';
        resolve(v);
      };
      asking = done;
      $('ask-form').onsubmit = (e) => {
        e.preventDefault();
        if (field) {
          const err = field.check?.(box.value) || '';
          $('ask-err').textContent = err;
          $('ask-err').hidden = !err;
          if (err) {
            box.setAttribute('aria-invalid', 'true');
            box.focus();
            return;
          }
          return done(box.value);
        }
        done(true);
      };
      d.showModal();
      if (field) box.focus();
      else if (secret || !danger) $('ask-ok').focus();
    });
  }
  $('ask-cancel').addEventListener('click', () => asking?.(null));
  $('ask').addEventListener('cancel', (e) => {
    e.preventDefault();
    asking?.(null);
  });
  $('ask').addEventListener('close', () => asking?.(null)); // however it closes, a secret leaves the page with it
  $('ask-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('ask-code').textContent);
      toast('Copied.');
    } catch {
      toast('Select it and copy it by hand.', 'info');
    }
  });

  /** Runs `fn` with `btn` showing that it works (disabled, a spinner) until it is done. */
  async function busy(btn, fn) {
    if (btn?.getAttribute('aria-busy') === 'true') return undefined;
    btn?.setAttribute('aria-busy', 'true');
    if (btn) btn.disabled = true;
    try {
      return await fn();
    } finally {
      btn?.removeAttribute('aria-busy');
      if (btn) btn.disabled = false;
    }
  }
  /** A request with its answer: { ok, status, d }. Never throws; a session that ended goes back to the login. */
  async function call(url, data, method = 'POST') {
    const r = await post(url, data, method).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (r && (r.status === 401 || r.status === 403)) {
      toast('Your session ended. Log in again.', 'bad');
      start();
    } else if (!r) toast('No connection to the server. Try again.', 'bad');
    return { ok: !!r?.ok, status: r?.status ?? 0, d };
  }
  // What a section asked for and didn't get: the section → the address → how to ask for it again.
  const missing = {};
  /**
   * What `panel` (a section) shows, from `url`: null when it can't be had. The section then says so on top, with a button that
   * asks again for all it misses (`again` each); what it showed before stays, and the note goes as soon as everything is in.
   */
  async function load(url, panel, again) {
    const r = await fetch(url).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    if (r?.status === 401 || r?.status === 403) soon(); // logged out elsewhere? The numbers' own request brings the login form then
    const list = (missing[panel] ??= new Map());
    if (d) list.delete(url);
    else list.set(url, again);
    const section = document.querySelector(`[data-panel="${panel}"]`);
    let note = section.querySelector('.missing');
    if (!list.size) note?.remove();
    else if (!note) {
      note = el('div', 'panel missing');
      note.setAttribute('role', 'alert');
      note.append(el('span', '', "Couldn't load everything on this page."), btn('Try again', (b) => busy(b, () => Promise.all([...new Set(list.values())].map((ask) => ask())))));
      section.prepend(note);
    }
    return d;
  }
  /** Copies `list` (addresses) for Bcc, and says so. */
  async function copyList(list, none) {
    if (!list.length) return toast(none, 'info');
    try {
      await navigator.clipboard.writeText(list.join(', '));
      toast(`${list.length} address${list.length === 1 ? '' : 'es'} copied. Paste them in Bcc.`);
    } catch {
      toast("Copying isn't allowed here. Select the addresses in the table instead.", 'bad');
    }
  }

  // ---- logging in, and the tabs
  async function start() {
    let r = await fetch(statsUrl()).catch(() => null);
    if (r?.status === 400) {
      // A remembered period the server no longer takes (a range of your own that is too old): back to today.
      period = 'today';
      saved.set('period', period);
      r = await fetch(statsUrl()).catch(() => null);
    }
    document.body.classList.toggle('signed-out', !r?.ok);
    if (!r || r.status === 401 || r.status === 403) {
      live?.close();
      live = null;
      $('login').hidden = false;
      $('app').hidden = true;
      $('pass').focus();
      return;
    }
    $('login').hidden = true;
    $('app').hidden = false;
    openTab(tabFromHash() ?? (TABS.includes(saved.get('tab')) ? saved.get('tab') : 'overview'), 'replace'); // its list too (a link to #accounts)
    // Each part on its own, so one that fails doesn't keep the others from loading.
    try {
      stats = await r.json();
      playing = stats.playing ?? playing;
      overview();
    } catch (e) {
      console.error('overview', e);
    }
    loadSignups();
    loadGamenight();
    loadHost();
    loadFeedback();
    loadReports();
    loadLog();
    connect();
  }

  // ---- live
  const soon = debounce(() => refreshStats(), 1500);
  /** The stream again after it was refused, with what changed meanwhile, on the tab and with the text being typed as they are; the login form when the session is over. */
  async function reconnect() {
    const r = await fetch(statsUrl()).catch(() => null);
    if (r?.status === 401 || r?.status === 403) return void start();
    if (!r || r.status === 429 || r.status >= 500) return void setTimeout(reconnect, 3000);
    connect();
    refreshStats();
    freshSignups();
    freshNight();
    loadFeedback();
    loadReports();
    loadLog();
  }
  // What is being typed stays: the lists come again without it (the night's details, a sign-up's note).
  const freshNight = () => loadGamenight(!nightTyped && !document.activeElement?.closest?.('#gn-form'));
  const freshSignups = () => { if (!document.activeElement?.closest?.('#entries')) loadSignups(); };
  function connect() {
    live?.close();
    live = new EventSource('/api/admin/live');
    const dot = $('live');
    const liveState = (on) => {
      dot.classList.toggle('on', on);
      $('live-dot').classList.toggle('on', on);
      $('live-text').textContent = on ? 'Live' : 'Reconnecting…';
      dot.title = on ? 'The numbers update by themselves' : 'The live connection dropped. Reconnecting…';
      $('live-dot').title = dot.title;
    };
    live.addEventListener('open', () => liveState(true));
    live.addEventListener('error', () => {
      liveState(false);
      if (live.readyState === EventSource.CLOSED) setTimeout(reconnect, 3000); // refused: a restart of the server, or logged out elsewhere?
    });
    live.addEventListener('today', (e) => {
      const msg = JSON.parse(e.data);
      if (!stats?.now) return;
      if (stats.now.day !== msg.day) return void refreshStats(); // a new Belgian day: the period's dates move
      // Today's numbers, kept apart from the period's other days, so they can be replaced as they come.
      if (stats.today) Object.assign(stats.today, msg.counts);
      // (A server from before this page, during a redeploy's overlap, sends neither.)
      if (msg.now) stats.now = msg.now;
      if (msg.names && stats.range.today) stats.names.cur = { ...msg.names, approx: false };
      if (tab === 'overview') overview();
    });
    live.addEventListener('playing', (e) => {
      playing = JSON.parse(e.data);
      drawPlaying();
    });
    live.addEventListener('log', (e) => {
      log = [...JSON.parse(e.data).reverse(), ...log].slice(0, 2000);
      if (tab === 'logins') drawLog();
    });
    live.addEventListener('feedback', () => {
      loadFeedback();
      loadReports();
      soon();
    });
    live.addEventListener('gamenight', freshNight);
    live.addEventListener('signups', () => {
      soon();
      freshSignups();
    });
  }

  const nav = $('tabs');
  const tabButtons = [...nav.querySelectorAll('[data-tab]')];
  function tabFromHash() {
    const h = location.hash.slice(1);
    return TABS.includes(h) ? h : null;
  }
  /** The drawer on a phone (admin.css, under 860 px): open or closed. */
  function menu(open) {
    $('app').classList.toggle('menu-open', open);
    $('menu-btn').setAttribute('aria-expanded', String(open));
    $('scrim').hidden = !open;
    if (open) tabButtons.find((b) => b.dataset.tab === tab)?.focus();
  }
  $('menu-btn').addEventListener('click', () => menu(!$('app').classList.contains('menu-open')));
  $('scrim').addEventListener('click', () => menu(false));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('app').classList.contains('menu-open')) {
      menu(false);
      $('menu-btn').focus();
    }
  });
  /** Shows a section. `how`: 'push' (a click: a new history entry), 'replace' (the start) or 'none' (back, forward, a link). */
  function selectTab(name, how) {
    const was = tab;
    tab = name;
    for (const b of tabButtons) {
      if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    for (const p of document.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== name;
    $('period').hidden = name !== 'overview';
    const [title, sub] = PAGES[name];
    $('page-title').textContent = title;
    $('page-sub').textContent = sub;
    $('mobile-title').textContent = title;
    document.title = `${title} · Admin · Brieltje`;
    if (location.hash !== `#${name}`) {
      if (how === 'push') history.pushState(null, '', `#${name}`);
      else if (how === 'replace') history.replaceState(null, '', `#${name}`);
    }
    saved.set('tab', name);
    menu(false);
    if (was !== name) scrollTo({ top: 0 });
    hideTip();
  }
  function openTab(name, how) {
    selectTab(name, how);
    if (name === 'night') loadHost();
    if (name === 'online' || name === 'overview') refreshStats();
    if (name === 'logins') loadLog();
    if (name === 'signups') loadSignups();
    if (name === 'gamenight') loadGamenight();
    if (name === 'feedback') loadFeedback(), loadReports();
    if (name === 'homes') loadHomes();
    if (name === 'accounts') loadAccounts();
    if (name === 'security') {
      loadMfa();
      loadPasskeys();
      loadSessions();
    }
    if (name === 'online') loadRooms();
  }
  for (const b of tabButtons) b.addEventListener('click', () => openTab(b.dataset.tab, 'push'));
  const fromHistory = () => {
    const t = tabFromHash() ?? 'overview';
    if (t !== tab && !$('app').hidden) openTab(t, 'none');
  };
  addEventListener('popstate', fromHistory);
  addEventListener('hashchange', fromHistory);
  addEventListener('scroll', hideTip, { passive: true });
  addEventListener('resize', debounce(() => {
    if (tab === 'overview') overview();
  }, 150));
  // ---- the period: Today, 7 and 30 days at hand; "More" opens every preset and a range of your own
  const QUICK = ['today', 'd7', 'd30'];
  const MAX_DAYS = 1827; // five years, as server/statsRange.mjs
  const RANGE_ERR = {
    badDate: 'Pick two real dates.', order: 'The start must be on or before the end.', future: "The range can't end after today.",
    tooLong: 'At most five years at once.', badPeriod: 'That period is not known.',
  };
  function statsUrl() {
    return period === 'custom'
      ? `/api/admin/stats?from=${encodeURIComponent(custom.from)}&to=${encodeURIComponent(custom.to)}`
      : `/api/admin/stats?period=${encodeURIComponent(period)}`;
  }
  function drawPicker() {
    for (const b of document.querySelectorAll('#period [data-period]')) b.setAttribute('aria-pressed', String(b.dataset.period === period));
    const other = !QUICK.includes(period);
    $('period-more').setAttribute('aria-pressed', String(other));
    $('period-more-label').textContent = !other ? 'More' : period === 'custom' && stats?.range ? rangeText(stats.range.from, stats.range.to) : PERIODS[period];
    if (stats?.now?.day) for (const id of ['pc-from', 'pc-to']) $(id).max = stats.now.day;
  }
  function pickerOpen(open) {
    $('period-menu').hidden = !open;
    $('period-more').setAttribute('aria-expanded', String(open));
    if (!open) return;
    const r = period === 'custom' ? custom : stats?.range;
    $('pc-from').value = r?.from ?? '';
    $('pc-to').value = r?.to ?? '';
    for (const id of ['pc-from', 'pc-to']) $(id).removeAttribute('aria-invalid');
    $('pc-err').hidden = true;
    ($('period-menu').querySelector('[aria-pressed="true"]') ?? $('period-menu').querySelector('button')).focus();
  }
  /** A period chosen: remembered in this browser, and fetched. */
  function choose(p, range) {
    period = p;
    if (range) {
      custom = range;
      saved.set('from', range.from);
      saved.set('to', range.to);
    }
    saved.set('period', p);
    pickerOpen(false);
    drawPicker();
    refreshStats(true);
  }
  /** A range of your own, checked as the server checks it (server/statsRange.mjs customRange): '' when it is fine. */
  function rangeError(from, to) {
    const real = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= '2000-01-01' && cal(d).toISOString().slice(0, 10) === d;
    if (!real(from) || !real(to)) return RANGE_ERR.badDate;
    if (from > to) return RANGE_ERR.order;
    if (stats?.now?.day && to > stats.now.day) return RANGE_ERR.future;
    if (daysIn(from, to) > MAX_DAYS) return RANGE_ERR.tooLong;
    return '';
  }
  function checkRange() {
    const err = rangeError($('pc-from').value, $('pc-to').value);
    $('pc-err').textContent = err;
    $('pc-err').hidden = !err;
    for (const id of ['pc-from', 'pc-to']) $(id).setAttribute('aria-invalid', String(!!err));
    return err;
  }
  for (const b of document.querySelectorAll('#period [data-period]')) b.addEventListener('click', () => choose(b.dataset.period));
  $('period-more').addEventListener('click', () => pickerOpen($('period-menu').hidden));
  addEventListener('click', (e) => {
    if (!$('period-menu').hidden && !e.target.closest?.('#period')) pickerOpen(false);
  });
  $('period-menu').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    pickerOpen(false);
    $('period-more').focus();
  });
  for (const id of ['pc-from', 'pc-to']) $(id).addEventListener('change', () => $('pc-from').value && $('pc-to').value && checkRange());
  $('period-custom').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!checkRange()) choose('custom', { from: $('pc-from').value, to: $('pc-to').value });
  });
  for (const b of document.querySelectorAll('#hours-metric button')) {
    b.addEventListener('click', () => {
      metric = b.dataset.metric;
      saved.set('hours', metric);
      overview();
    });
  }
  let asked = 0;
  /** The period's numbers fetched again; `changed`: a new period, shown as loading until it is in. */
  async function refreshStats(changed) {
    const n = ++asked;
    if (changed) $('panel-overview').setAttribute('aria-busy', 'true');
    const r = await fetch(statsUrl()).catch(() => null);
    if (n !== asked) return; // a newer period was asked for meanwhile
    $('panel-overview').removeAttribute('aria-busy');
    if (r?.status === 401 || r?.status === 403) return void start(); // the session is gone: the login form, not old numbers
    if (r?.status === 400) {
      const code = (await r.json().catch(() => ({}))).code;
      toast(RANGE_ERR[code] ?? RANGE_ERR.badPeriod, 'bad');
      if (period !== 'today') choose('today');
      return;
    }
    if (r?.status === 429 && changed) return void toast('Too many requests. Try again in a minute.', 'bad');
    if (!r?.ok) {
      if (changed) toast('No connection to the server. Try again.', 'bad');
      return;
    }
    stats = await r.json();
    overview();
  }
  setInterval(() => { if (!$('app').hidden) refreshStats(); }, 60_000);

  // ---- overview
  // The server's answer for the period (server/stats.mjs report): `cur` its totals up to yesterday, `today` apart (the
  // live stream keeps it current), `prev` the period before, `chart` its buckets, `names` the different players.
  const daysIn = (a, b) => Math.round((cal(b) - cal(a)) / 86400_000) + 1;
  /** A day with its year when it isn't this year's. */
  const dayY = (d, o = { day: 'numeric', month: 'short' }) => dayFmt(d, d.slice(0, 4) === stats?.now?.day?.slice(0, 4) ? o : { ...o, year: 'numeric' });
  /** A range in words: "3 Mar", "3 – 9 Mar", "3 Mar – 2 Apr", with years when they aren't this year's. */
  function rangeText(a, b) {
    if (a === b) return dayY(a);
    if (a.slice(0, 7) === b.slice(0, 7)) return `${dayFmt(a, { day: 'numeric' })} – ${dayY(b)}`;
    return `${dayY(a)} – ${dayY(b)}`;
  }
  /** The days from which each number was counted whole. */
  function basis() {
    const detail = stats.detailSince ? { day: stats.detailSince.slice(0, 10), time: stats.detailSince.slice(11, 16) } : null;
    return {
      detail,
      // Players, hours and visitors that a restart doesn't count again: whole from this day.
      full: detail ? (detail.time === '00:00' ? detail.day : nextDay(detail.day)) : '9999-12-31',
      // Games and minutes: whole from the first day with any number.
      base: stats.since ?? '9999-12-31',
    };
  }
  const sinceText = (s) => `${dayName(s.day)}, ${s.time}`;
  const zeroHours = () => Object.fromEntries(Object.keys(METRICS).map((m) => [m, Array(24).fill(0)]));
  /** Totals with today's added: sums, the hours bar by bar, and the most at once as the most. */
  function merged(base, today) {
    const out = { ...base, hours: zeroHours() };
    for (const m of Object.keys(METRICS)) (base?.hours?.[m] ?? []).forEach((n, i) => (out.hours[m][i] += n));
    for (const [k, v] of Object.entries(today ?? {})) {
      if (k === 'hours') for (const m of Object.keys(METRICS)) (v?.[m] ?? []).forEach((n, i) => (out.hours[m][i] += n));
      else if (k === 'peak_players') out[k] = Math.max(out[k] || 0, v || 0);
      else if (typeof v === 'number') out[k] = (out[k] || 0) + v;
    }
    return out;
  }
  /** Yesterday until now's time: its hours before this one, and the part of this hour that has passed. */
  function untilNow(row, m) {
    const { hour, time } = stats.now;
    const h = row?.hours?.[m] ?? [];
    let n = 0;
    for (let i = 0; i < hour; i++) n += h[i] || 0;
    return n + (h[hour] || 0) * (Number(time.slice(3, 5)) / 60);
  }
  /** What the period is compared with, in words (null: all time, compared with nothing). */
  const against = () => (stats.range.today ? `yesterday until ${stats.now.time}` : stats.range.prevFrom ? rangeText(stats.range.prevFrom, stats.range.prevTo) : null);

  function values() {
    const R = stats.range;
    const { full, base } = basis();
    const cur = merged(stats.cur, stats.today);
    const prev = stats.prev;
    const today = R.today;
    // The period before, only when it was counted whole: for today, yesterday until now from its hours.
    const before = (k, hours, from) => (!prev ? null : today ? (R.prevFrom >= full ? untilNow(stats.yesterday, hours) : null) : (R.prevFrom >= from ? prev[k] || 0 : null));
    const n = (k) => cur[k] || 0;
    return {
      cur, players: n('game_players'), visitors: n('game_visitors'), starts: n('starts'), minutes: n('minutes'),
      peak: n('peak_players'), alone: n('starts_alone'), together: n('starts_together'), names: stats.names.cur,
      signups: n('signups'), rated: n('fb_rated'), stars: n('fb_stars'), comments: n('fb_comments'),
      prev: {
        players: before('game_players', 'players', full),
        visitors: before('game_visitors', 'visitors', full),
        starts: before('starts', 'starts', base),
        minutes: before('minutes', 'minutes', base),
        peak: !prev || today || R.prevFrom < base ? null : prev.peak_players || 0,
        names: prev && R.prevFrom >= base && stats.names.prev ? stats.names.prev.all : null,
        signups: !prev ? null : today ? stats.signupsPrev : prev.signups || 0,
      },
    };
  }

  function overview() {
    if (!stats?.range) return;
    drawPicker();
    for (const b of document.querySelectorAll('#hours-metric button')) b.setAttribute('aria-pressed', String(b.dataset.metric === metric));
    const R = stats.range;
    const b = basis();
    $('period-title').textContent = PERIODS[stats.period] ?? 'Custom range';
    $('period-range').textContent = R.today ? 'Since 00:00, Belgian time.' : R.to === stats.now.day ? `${dayY(R.from)} – today.` : `${rangeText(R.from, R.to)}.`;
    $('period-compare').textContent = against() ? `Compared with ${against()}.` : 'Nothing before it to compare with.';
    const v = values();
    kpis(v, b);
    hoursChart(v, b);
    dayCharts(b);
    splits(v);
    if (b.detail) {
      $('how-since').hidden = false;
      $('how-since').textContent = `Players and hours are counted since ${sinceText(b.detail)}.`;
      $('how-before').hidden = !(stats.since && stats.since < b.full);
      $('how-before').textContent = `Visitors before ${dayLong(b.full)} can be counted more than once. Each restart of the server counted them again.`;
    }
    $('how-secret').hidden = stats.restartProof !== false;
    $('since').textContent = stats.since ? `Counting since ${dayY(stats.since, { weekday: 'short', day: 'numeric', month: 'short' })}.` : 'Counting has just started. The numbers fill up from today.';
    drawPlaying();
  }

  /** A change against the period before: an arrow, how much, and in words for the tooltip. */
  function change(a, b, f = fmt, eps = 0.5) {
    if (b === null || b === undefined || !Number.isFinite(b)) return null;
    const d = a - b;
    if (Math.abs(d) < eps) return { cls: 'same', text: '±0', title: `The same as ${against()}` };
    return { cls: d > 0 ? 'up' : 'down', text: `${d > 0 ? '▲' : '▼'} ${f(Math.abs(d))}`, title: `${f(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than ${against()}` };
  }

  /** The days of the period on which players and hours were counted. */
  function playerDaysOf(detail) {
    const R = stats.range;
    if (!detail || R.to < detail.day) return 0;
    return daysIn(R.from > detail.day ? R.from : detail.day, R.to);
  }

  function kpis(v, { detail, full }) {
    const R = stats.range;
    const n = R.days;
    const multi = n > 1;
    const perDay = (x, days) => (days ? `${(x / days).toFixed(x / days < 10 ? 1 : 0)} a day on average.` : '');
    const playerDays = playerDaysOf(detail);
    const partial = R.from < full; // the period starts before players were counted whole
    const inflated = partial && !!stats.since && stats.since < full && v.visitors > 0; // days whose restarts counted visitors again
    const noSecret = stats.restartProof === false ? 'No STATS_SECRET yet: restarts can count some twice.' : '';
    const games = v.alone + v.together;
    const avgNow = v.starts ? v.minutes / v.starts : null;
    const avgBefore = v.prev.starts && v.prev.minutes !== null ? v.prev.minutes / v.prev.starts : null;
    const nm = v.names;
    const namesNote = !nm
      ? [`Counted from ${dayY(stats.namesFrom)}.`, 'Older days need STATS_SECRET.']
      : [`${fmt(nm.together)} together · ${fmt(nm.alone)} alone`, nm.approx ? 'Estimated from anonymous daily counts.' : '', R.from < stats.namesFrom ? `Counted from ${dayY(stats.namesFrom)}.` : ''];
    const tiles = [
      {
        lead: true, value: playerDays ? fmt(v.players) : '–', label: multi ? 'Players (once a day each)' : 'Players',
        delta: change(v.players, v.prev.players), note: [!playerDays ? 'Not counted on these days.' : partial ? `Counted since ${sinceText(detail)}.` : '', multi && playerDays ? perDay(v.players, playerDays) : '', playerDays ? noSecret : ''],
      },
      {
        value: fmt(v.visitors), label: multi ? 'Visitors (once a day each)' : 'Visitors', delta: change(v.visitors, v.prev.visitors),
        note: [multi ? perDay(v.visitors, n) : '', inflated ? `Before ${dayY(full)}, restarts counted some twice.` : '', noSecret],
      },
      { value: nm ? `${nm.approx ? '≈ ' : ''}${fmt(nm.all)}` : '–', label: 'Different players (by name)', delta: nm ? change(nm.all, v.prev.names) : null, note: namesNote },
      { value: fmt(v.peak), label: 'Most players at once', delta: change(v.peak, v.prev.peak) },
      { value: fmt(v.starts), label: 'Games started', delta: change(v.starts, v.prev.starts), note: multi ? perDay(v.starts, n) : '' },
      { value: dur(v.minutes), label: 'Time played', delta: change(v.minutes, v.prev.minutes, dur) },
      { value: avgNow === null ? '–' : avgDur(avgNow), label: 'Average per game', delta: avgNow === null ? null : change(avgNow, avgBefore, avgDur, 0.05) },
      { value: games ? `${Math.round((100 * v.alone) / games)}%` : '–', label: 'Games alone', note: games ? `${fmt(v.alone)} alone · ${fmt(v.together)} together` : '' },
      { wide: true, value: fmt(v.signups), label: 'Interest sign-ups', delta: change(v.signups, v.prev.signups), note: `${fmt(stats.interest)} in the list now.` },
      {
        wide: true, value: v.rated ? `${(v.stars / v.rated).toFixed(1)} ★` : '–', label: 'Feedback rating',
        note: `${count(v.rated, 'rating')} · ${count(v.comments, 'comment')}`,
      },
    ];
    $('kpis').replaceChildren(...tiles.map((t) => {
      const s = el('div', `stat${t.lead ? ' lead' : ''}${t.wide ? ' wide' : ''}`);
      const top = el('div', 'top');
      top.append(el('b', '', t.value));
      if (t.delta) {
        const d = el('span', `delta ${t.delta.cls}`, t.delta.text);
        d.title = t.delta.title;
        top.append(d);
      }
      s.append(top, el('span', 'label', t.label));
      for (const line of [].concat(t.note ?? [])) if (line) s.append(el('span', 'kpi-note', line));
      return s;
    }));
  }

  /** When people play: 24 bars, the hours of the period's days added up (only days that have hours). */
  function hoursChart(v, { detail, full }) {
    const R = stats.range;
    const box = $('hours');
    const counted = playerDaysOf(detail);
    if (!counted) {
      $('hours-sub').replaceChildren();
      const msg = el('p', 'empty-chart');
      msg.append(el('span', '', 'No hours for this period.'), el('span', '', detail ? `Hours are counted since ${sinceText(detail)}.` : 'Hours are counted from the next start of the server.'));
      box.replaceChildren(msg);
      return;
    }
    const keys = Object.keys(METRICS);
    const sums = v.cur.hours;
    const today = R.today;
    const nowHour = today ? stats.now.hour : 23;
    const lines = ['Belgian time.'];
    if (today) lines.push(`Until ${stats.now.time}.`);
    else if (counted > 1) lines.push(`${fmt(counted)} days added up.`);
    if (R.from < full) lines.push(`Hours are counted since ${sinceText(detail)}.`);
    $('hours-sub').replaceChildren(...lines.map((t) => el('span', '', t)));
    const range = (i) => `${hh(i)}:00–${hh((i + 1) % 24)}:00`;
    box.replaceChildren();
    bars(box, {
      n: 24,
      series: [{ values: sums[metric].map((x, i) => (i > nowHour ? null : x)) }],
      label: (i) => (i % 3 === 0 ? hh(i) : null),
      tip: (i) => [`${range(i)}${today && i === nowHour ? ', so far' : ''}`, keys.map((m) => [METRICS[m][1](sums[m][i]), m === metric])],
      aria: `${METRICS[metric][0]} per hour, Belgian time`,
    });
    box.append(table(['Hour', ...keys.map((m) => METRICS[m][0])], sums.players.map((_, i) => [range(i), ...keys.map((m) => fmt(sums[m][i]))]).filter((_, i) => i <= nowHour)));
  }

  /**
   * The period as bars (per day, per week or per month, as the server chose for its length; a short period inside
   * its last 30 days, its own days lit): players with visitors behind them, games, minutes, the interest page.
   */
  function dayCharts({ detail }) {
    const R = stats.range;
    const C = stats.chart;
    const list = C.buckets.map((b) => ({ ...b }));
    if (stats.today && list.length) {
      const last = list[list.length - 1];
      for (const k of ['game_visitors', 'game_players', 'starts', 'minutes', 'interest_visitors']) last[k] = (last[k] || 0) + (stats.today[k] || 0);
    }
    const unit = { day: 'day', week: 'week', month: 'month' }[C.by] ?? 'day';
    $('per-title').textContent = `Per ${unit}`;
    $('per-range').textContent = rangeText(C.from, C.to);
    const name = (b) => (C.by === 'month' ? dayFmt(b.key, { month: 'long', year: 'numeric' }) + (b.from !== b.key || b.to < nextMonthEnd(b.key) ? ` (${rangeText(b.from, b.to)})` : '')
      : C.by === 'week' ? `Week of ${dayY(b.key)}${b.from !== b.key || daysIn(b.from, b.to) < 7 ? ` (${rangeText(b.from, b.to)})` : ''}` : dayName(b.from));
    const short = (b) => (C.by === 'month' ? dayFmt(b.key, b.key.slice(5, 7) === '01' ? { month: 'short', year: '2-digit' } : { month: 'short' }) : dayShort(b.from));
    const off = (i) => list[i].to < R.from || list[i].from > R.to;
    const counted = (b) => !!detail && b.to >= detail.day;
    const span = C.by === 'day' ? `in ${list.length} days` : 'in this period';
    const tipOf = (i) => {
      const b = list[i];
      return [name(b), [
        [counted(b) ? count(b.game_players, 'player') : 'Players not counted yet', false],
        [count(b.game_visitors, 'visitor'), false],
        [count(b.starts, 'game'), false],
        [`${dur(b.minutes || 0)} played`, false],
      ]];
    };
    const charts = [
      {
        title: 'Players and visitors', legend: [['Visitors', 'back'], ['Players', '']],
        series: [{ key: 'game_visitors', cls: 'back' }, { key: 'game_players', cls: 'front', width: 0.5, only: counted }],
        columns: ['Visitors', 'Players'],
      },
      { title: 'Games started', series: [{ key: 'starts' }], total: (t) => `${count(t, 'game')} ${span}.`, columns: ['Games'] },
      { title: 'Minutes played', series: [{ key: 'minutes' }], total: (t) => `${dur(t)} ${span}.`, columns: ['Minutes'] },
      {
        title: 'Interest page visitors', series: [{ key: 'interest_visitors' }], total: (t) => `${count(t, 'visitor')} ${span}.`, columns: ['Visitors'],
        tip: (i) => [name(list[i]), [[count(list[i].interest_visitors, 'visitor'), true]]],
      },
    ];
    const boxes = charts.map((c) => {
      const box = el('div', 'chart');
      box.append(el('h3', '', c.title));
      if (c.legend) {
        const legend = el('div', 'legend');
        for (const [label, cls] of c.legend) {
          const item = el('span');
          item.append(el('i', cls), document.createTextNode(label));
          legend.append(item);
        }
        box.append(legend);
      } else {
        box.append(el('div', 'total', c.total(list.reduce((a, b) => a + (b[c.series[0].key] || 0), 0))));
      }
      return box;
    });
    $('charts').replaceChildren(...boxes);
    // A label on the last bar and every so many back from it: every 7th day, or about 7 labels in all.
    const step = C.by === 'day' && list.length <= 31 ? 7 : Math.max(1, Math.ceil(list.length / 7));
    charts.forEach((c, k) => {
      const series = c.series.map((s) => ({ ...s, values: list.map((b) => (s.only && !s.only(b) ? null : b[s.key] || 0)) }));
      bars(boxes[k], {
        n: list.length, series, dim: C.by === 'day' ? off : null, tip: c.tip ?? tipOf, aria: `${c.title} per ${unit}, ${rangeText(C.from, C.to)}`,
        label: (i) => ((list.length - 1 - i) % step === 0 ? short(list[i]) : null),
      });
      boxes[k].append(table([unit[0].toUpperCase() + unit.slice(1), ...c.columns], [...list].reverse().map((b) => [name(b), ...c.series.map((s) => (s.only && !s.only(b) ? '–' : fmt(b[s.key] || 0)))])));
    });
  }
  /** The last day of the month that starts on `first`. */
  const nextMonthEnd = (first) => {
    const [y, m] = first.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  };

  /** The numbers behind a chart, folded away. */
  function table(head, rows) {
    const details = el('details');
    details.append(el('summary', '', 'As a table'));
    const t = el('table');
    const tr = el('tr');
    for (const h of head) tr.append(el('th', '', h));
    t.append(tr);
    for (const row of rows) {
      const r = el('tr');
      for (const c of row) r.append(el('td', '', c));
      t.append(r);
    }
    details.append(t);
    return details;
  }

  /** Steps for the top of a chart's scale that halve to whole numbers: 2, 4, 6, 8, 10, 20, 40 ... */
  function niceTop(top) {
    for (let e = 1; ; e *= 10) for (const f of [2, 4, 6, 8, 10]) if (f * e >= top) return f * e;
  }

  /**
   * Bars from one baseline, in an SVG as wide as its box so the labels keep their size on a phone.
   * `series` are drawn back to front (null: no bar), each `width` a share of the bar; `dim(i)` fades a
   * bar outside the period; `tip(i)` gives [title, [[line, strong]...]] for hover, focus or a tap.
   */
  function bars(box, { n, series, label, dim, tip: tipOf, aria }) {
    const inner = box.clientWidth - (parseFloat(getComputedStyle(box).paddingLeft) || 0) * 2;
    const W = inner > 0 ? Math.max(240, Math.round(inner)) : 480; // 480 while the tab is hidden: drawn again when it shows
    const H = 160;
    const L = 34;
    const B = 20;
    const T = 8;
    const top = niceTop(Math.max(1, ...series.flatMap((s) => s.values.map((v) => v || 0))));
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': aria });
    for (const f of [0, 0.5, 1]) {
      const y = H - B - (H - B - T) * f;
      s.append(svg('line', { x1: L, x2: W, y1: y, y2: y, class: 'grid' }));
      const t = svg('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', class: 'axis' });
      t.textContent = fmt(top * f);
      s.append(t);
    }
    const slot = (W - L) / n;
    for (let i = 0; i < n; i++) {
      const hit = svg('rect', { x: L + i * slot, y: T, width: slot, height: H - B - T, class: 'hit', tabindex: 0 });
      const [title, lines] = tipOf(i);
      hit.setAttribute('aria-label', [title, ...lines.map((l) => l[0])].join(', '));
      hover(hit, () => tipOf(i));
      s.append(hit);
      for (const se of series) {
        const v = se.values[i];
        if (v === null || v === undefined) continue;
        const bw = Math.min(26, slot * 0.72) * (se.width ?? 1);
        const x = L + i * slot + (slot - bw) / 2;
        const h = ((H - B - T) * v) / top;
        if (h <= 0) continue;
        const y = H - B - h;
        const r = Math.min(4, bw / 2, h);
        s.append(svg('path', {
          class: `bar${se.cls ? ` ${se.cls}` : ''}${dim?.(i) ? ' off' : ''}`,
          d: `M${x},${H - B}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${H - B}Z`,
        }));
      }
      const text = label?.(i);
      if (text) {
        const t = svg('text', { x: Math.min(W - 14, Math.max(L + 14, L + i * slot + slot / 2)), y: H - 4, 'text-anchor': 'middle', class: 'axis' });
        t.textContent = text;
        s.append(t);
      }
    }
    box.append(s);
  }

  /** How people play: the period's games by controls, mode, alone or together and language. */
  function splits({ cur }) {
    $('splits-period').textContent = `(${stats.period === 'custom' ? rangeText(stats.range.from, stats.range.to) : PERIODS[stats.period].toLowerCase()})`;
    const sum = (_, k) => cur[k] || 0;
    const groups = [
      ['Controls', [['Keyboard and mouse', 'starts_kbm'], ['Controller', 'starts_pad'], ['Touch', 'starts_touch']]],
      ['Mode', [['Explore', 'starts_explore'], ['Paintball', 'starts_paintball'], ['Action', 'starts_action']]],
      ['Alone or together', [['Alone', 'starts_alone'], ['Together', 'starts_together']]],
      ['Language', [['Nederlands', 'starts_nl'], ['English', 'starts_en']]],
    ];
    $('splits').replaceChildren(...groups.map(([title, rows]) => {
      const box = el('div', 'split');
      box.append(el('h3', '', title));
      const total = rows.reduce((a, [, k]) => a + sum(cur, k), 0);
      for (const [label, k] of rows) {
        const n = sum(cur, k);
        const row = el('div', 'row');
        row.append(el('span', '', label), el('span', 'muted', total ? `${fmt(n)} · ${Math.round((100 * n) / total)}%` : '0'));
        const track = el('div', 'track');
        const fill = el('div', 'fill');
        fill.style.width = total ? `${(100 * n) / total}%` : '0';
        track.append(fill);
        row.append(track);
        box.append(row);
      }
      return box;
    }));
  }

  /** Online now: the players together by name, the ones alone by the name they typed (what they play, for how long). */
  function drawPlaying() {
    const CONTROL = { kbm: 'keyboard and mouse', pad: 'controller', touch: 'touch' };
    const { together, alone } = playing;
    $('online-count').textContent = together.length || alone.length
      ? `${together.length} together · ${alone.length} alone`
      : 'Nobody is playing right now.';
    const items = together.map((p) => {
      const li = el('li');
      const dot = el('i');
      dot.style.background = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#888';
      const ping = Number.isFinite(p.ping) ? ` · ping ${p.ping} ms` : '';
      const who = p.role === 'admin' ? ' · admin' : p.role === 'player' ? ' · account' : ' · guest';
      const where = p.room ? ` · room ${p.room}` : '';
      li.append(dot, el('span', '', p.name), el('span', 'muted small', `together${who}${where}${ping}`));
      return li;
    });
    for (const v of alone) {
      const li = el('li', 'alone');
      li.append(el('i'), el('span', '', v.name || 'No name'),
        el('span', 'muted small', `alone · ${v.mode === 'action' ? 'Action' : v.mode === 'paintball' ? 'Paintball' : 'Explore'} · ${CONTROL[v.control] ?? v.control} · ${v.lang === 'nl' ? 'Nederlands' : 'English'} · ${v.minutes < 1 ? 'just started' : `${v.minutes} min`}`));
      items.push(li);
    }
    $('online-list').replaceChildren(...items);
    // The overview's strip and the tab's badge follow without redrawing the charts.
    const n = together.length + alone.length;
    $('now-n').textContent = fmt(n);
    $('now-split').textContent = n ? `${together.length} together · ${alone.length} alone` : 'Nobody right now';
    document.querySelector('.scard.now').classList.toggle('on', n > 0);
    $('online-badge').hidden = !n;
    $('online-badge').textContent = String(n);
    drawNight();
  }

  // ---- the game night control panel (index.html #night): links to the night's pages, and a status line from what the
  // panel already has (the live stream's players, /api/admin/gamenight). Everything goes in as text.
  const GAMES = window.brielGameNames;
  const gameName = (kind) => (Object.hasOwn(GAMES, kind) ? GAMES[kind] : 'a game');
  const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  /** What is played now and what comes next, from the host page's own view (hostNow), or nothing when it is not known. */
  function nowPlaying() {
    const h = hostNow;
    if (!h) return [];
    const out = [];
    const d = h.duel;
    const m = h.mode;
    if (d && d.phase !== 'done') out.push(`Now: ${d.kind === 'rooms' ? `Zombies in ${d.sides?.length ?? 0} rooms` : `Zombies duel, ${d.kind === 'final' ? 'final' : 'warm-up'}`}${d.ms ? ` · ${clock(d.ms)} left` : ''}`);
    else if (m && m.kind !== 'free') out.push(`Now: ${gameName(m.flag?.assault ? 'assault' : m.kind)}${m.phase === 'done' ? ' · over' : m.ms ? ` · ${clock(m.ms)} left` : ''}`);
    else out.push('Now: free play');
    if (h.countdown) out.push(`Starting now: ${gameName(h.countdown.kind)}`);
    else {
      const next = Array.isArray(h.programme) ? h.programme[h.next] : null;
      if (next) out.push(`Next on the programme: ${gameName(next.kind)}`);
    }
    return out;
  }
  /** The host page's view (the game's admin session, which the panel's login also opens); left out when it can't be had, and asked for again within ten seconds. */
  async function loadHost() {
    if ($('app').hidden || tab !== 'night' || document.hidden) return;
    const r = await fetch('/api/host').catch(() => null);
    hostNow = r?.ok ? await r.json().catch(() => null) : null;
    drawNight();
  }
  setInterval(loadHost, 10_000);

  function drawNight() {
    const { together, alone } = playing;
    const n = together.length + alone.length;
    const parts = [...nowPlaying(), n ? `${count(n, 'player')} online now (${fmt(together.length)} together)` : 'Nobody is playing right now'];
    if (night.event) {
      const e = night.event;
      const all = night.entries;
      const pcs = (n) => all.filter((x) => x.part === n && x.status === 'confirmed' && x.role === 'player').length;
      parts.push(`${count(all.length, 'registration')}: ${fmt(pcs(1))} PCs confirmed in part 1, ${fmt(pcs(2))} in part 2`);
      parts.push(e.open === false ? 'Sign-ups closed' : 'Sign-ups open');
      const time = (v) => (/^\d{2}:\d{2}$/.test(v || '') ? v : '');
      const when = [/^\d{4}-\d{2}-\d{2}$/.test(e.date || '') ? dayLong(e.date) : '', time(e.doors) ? `doors ${e.doors}` : ''].filter(Boolean).join(', ');
      if (when) parts.push(when);
      if (e.place) parts.push(String(e.place));
    }
    parts.push(`Players join on ${location.host}`);
    $('night-status').replaceChildren(...parts.map((p) => el('span', '', p)));
    drawStatus();
  }
  /** The overview's status cards for the game night and the feedback (the players' card is drawPlaying's). */
  function drawStatus() {
    const e = night.event;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(e?.date || '') ? e.date : '';
    $('night-card-when').textContent = date ? dayFmt(date, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Not planned';
    const days = date ? Math.round((cal(date) - cal(beToday())) / 86400_000) : null;
    $('night-card-sub').textContent = !e ? '' : [days === null ? '' : days === 0 ? 'Tonight' : days === 1 ? 'Tomorrow' : days > 1 ? `In ${days} days` : 'Over',
      e.open === false ? 'sign-ups closed' : 'sign-ups open'].filter(Boolean).join(' · ');
    const all = night.entries.filter((x) => x.status !== 'cancelled');
    const todo = all.filter((x) => x.status === 'received').length;
    $('reg-card-n').textContent = fmt(all.length);
    $('reg-card-sub').textContent = todo ? `${fmt(todo)} to decide` : all.length ? 'All decided' : 'None yet';
    const rated = feedback.filter((f) => f.stars);
    $('fb-card-n').textContent = rated.length ? `${(rated.reduce((a, f) => a + f.stars, 0) / rated.length).toFixed(1)} ★` : '–';
    $('fb-card-sub').textContent = `${count(rated.length, 'rating')} · ${count(feedback.filter((f) => f.comment).length, 'comment')}`;
  }
  // A section of the console, from a link in the control panel.
  for (const a of document.querySelectorAll('#night [data-jump]')) {
    a.addEventListener('click', (ev) => {
      ev.preventDefault();
      openTab(a.dataset.jump, 'push');
    });
  }

  // ---- the tooltip: hover with a mouse, a tap on a phone (until the next tap elsewhere), or keyboard focus
  function hover(target, content) {
    const show = (e) => tip(e, ...content());
    target.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && show(e));
    target.addEventListener('pointermove', (e) => e.pointerType !== 'touch' && show(e));
    target.addEventListener('pointerleave', (e) => e.pointerType !== 'touch' && hideTip());
    target.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      for (const x of document.querySelectorAll('.hit.picked')) x.classList.remove('picked');
      target.classList.add('picked');
      show(e);
    });
    target.addEventListener('focus', show);
    target.addEventListener('blur', hideTip);
  }
  function hideTip() {
    $('tip').hidden = true;
    for (const x of document.querySelectorAll('.hit.picked')) x.classList.remove('picked');
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('.hit')) hideTip();
  });
  function tip(e, title, lines = []) {
    const t = $('tip');
    t.replaceChildren(el('b', '', title), ...lines.map(([text, strong]) => el('span', strong ? 'on' : '', text)));
    t.hidden = false;
    const r = e.target.getBoundingClientRect();
    const x = e.clientX || r.left + r.width / 2;
    const y = e.clientY || r.top + 24;
    t.style.left = `${Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, x + 12))}px`;
    t.style.top = `${Math.max(8, y - t.offsetHeight - 14)}px`;
  }

  // ---- sign-ups
  async function loadSignups() {
    const data = await load('/api/admin/interest', 'signups', loadSignups);
    if (!data) return;
    entries = data.entries;
    $('storage').textContent = data.storage === 'bucket' ? 'Plans are kept in the private Railway bucket.' : 'Plans are kept on this server (no bucket configured).';
    draw();
  }
  function signupStats() {
    const n = (f) => entries.filter(f).length;
    const items = [
      ['Sign-ups', entries.length],
      ['People in all', entries.reduce((a, e) => a + (e.party || 1), 0)],
      ['Want an email when planned', n((e) => e.updates)],
      ['Want their house in', n((e) => e.house)],
      ['Inside public (they chose it)', n((e) => e.house && e.inside === 'public')],
      ['Weekday evening', n((e) => e.when.includes('weekday'))],
      ['Saturday', n((e) => e.when.includes('saturday'))],
      ['Sunday', n((e) => e.when.includes('sunday'))],
    ];
    $('stats').replaceChildren(...items.map(([label, value]) => {
      const s = el('div', 'stat');
      s.append(el('b', '', String(value)), el('span', 'muted small', label));
      return s;
    }));
  }
  function draw() {
    signupStats();
    const q = $('search').value.trim().toLowerCase();
    const f = $('filter').value;
    const shown = entries.filter((e) =>
      (!q || [e.name, e.email, e.address, e.comments, e.note].some((v) => (v || '').toLowerCase().includes(q)))
      && (!f || (f === 'house' ? e.house : f === 'updates' ? e.updates : e.status === f)));
    $('empty').hidden = shown.length > 0;
    $('empty').textContent = entries.length ? 'No sign-ups match this search or filter.' : 'No sign-ups yet. They show here as people fill in brieltje.be/interested.';
    $('entries').replaceChildren(...shown.map(card));
  }
  function card(e) {
    const box = el('div', 'entry');
    const main = el('div');
    const meta = el('div', 'meta');
    meta.append('Signed up ', timeEl(Date.parse(e.at)), ` · ${e.lang === 'en' ? 'English' : 'Nederlands'}`);
    const mail = el('a', '', e.email);
    mail.href = `mailto:${encodeURIComponent(e.email).replace(/%40/g, '@')}`;
    const lines = el('div');
    lines.append(mail);
    if (e.address) lines.append(el('div', '', e.address));
    const tags = el('div', 'tags-row');
    tags.append(el('span', 'badge', `${e.party} ${e.party === 1 ? 'person' : 'people'}`));
    for (const w of e.when) tags.append(el('span', 'badge', WHEN[w] || w));
    if (e.updates) tags.append(el('span', 'badge mail', 'Email when planned'));
    if (e.house) tags.append(el('span', 'badge house', 'House in the game'));
    if (e.house) tags.append(el('span', e.inside === 'public' ? 'badge warn' : 'badge house', e.inside === 'public' ? 'Inside: public (their choice)' : 'Inside: private (locked with a code)'));
    main.append(el('h3', '', e.name), meta, lines, tags);
    if (e.comments) main.append(el('p', '', e.comments));
    if (e.house) {
      const plans = el('div', 'plans');
      if (e.consent) {
        plans.append(el('div', 'meta', `Consent given ${new Date(e.consent.at).toLocaleString('nl-BE')}: lives there or has permission, outside model public, plans never published${e.consent.ai ? ', plans may go to Claude (Anthropic).' : '.'}`));
        // Signed up before the AI question was asked: these plans may not go to Claude without asking first.
        if (!e.consent.ai) plans.append(el('div', 'meta warn', 'No consent for AI: ask before giving these plans to Claude.'));
      }
      e.files.forEach((f, i) => {
        const a = el('a', '', `⬇ ${f.name} (${(f.size / 1048576).toFixed(1)} MB)`);
        a.href = `/api/admin/interest/${e.id}/file/${i}`;
        a.rel = 'noopener noreferrer';
        plans.append(a);
      });
      if (!e.files.length) plans.append(el('div', 'meta', 'No plans arrived (the upload may have failed).'));
      main.append(plans);
    }
    const side = el('div', 'side-col');
    const status = el('select');
    status.setAttribute('aria-label', `Status of ${e.name}`);
    for (const s of STATUS) {
      const o = el('option', '', s[0].toUpperCase() + s.slice(1));
      o.value = s;
      status.append(o);
    }
    status.value = e.status;
    status.addEventListener('change', async () => {
      const was = e.status;
      const r = await call(`/api/admin/interest/${e.id}`, { status: status.value });
      if (r.ok) {
        e.status = status.value;
        toast(`${e.name}: status set to ${status.value}.`);
      } else {
        status.value = was;
        if (r.status) toast(`${e.name}: the status wasn't saved. Try again.`, 'bad');
      }
    });
    const del = el('button', 'btn danger sm', 'Delete');
    del.type = 'button';
    del.addEventListener('click', async () => {
      const files = e.files?.length ? ` and ${count(e.files.length, 'uploaded file')}` : '';
      if (!(await ask({ title: `Delete ${e.name}'s sign-up?`, text: [`Their details, your note${files} are deleted for good.`], ok: 'Delete sign-up', danger: true }))) return;
      await busy(del, async () => {
        const r = await call(`/api/admin/interest/${e.id}`, null, 'DELETE');
        if (!r.ok) return void (r.status && toast(`${e.name}'s sign-up wasn't deleted. Try again.`, 'bad'));
        entries = entries.filter((x) => x !== e);
        draw();
        toast(`${e.name}'s sign-up deleted.`);
      });
    });
    side.append(status, del);
    const note = el('textarea');
    note.placeholder = 'Your note (only you see it)';
    note.setAttribute('aria-label', `Your note on ${e.name}`);
    note.value = e.note || '';
    note.addEventListener('change', async () => {
      const r = await call(`/api/admin/interest/${e.id}`, { note: note.value });
      if (r.ok) {
        e.note = note.value;
        toast('Note saved.');
      } else if (r.status) toast("The note wasn't saved. Try again.", 'bad');
    });
    box.append(main, side, note);
    return box;
  }
  // Everyone shown who asked for an email, ready for Bcc (never To: they don't see each other).
  $('copy-emails').addEventListener('click', async () => {
    const q = $('search').value.trim().toLowerCase();
    const f = $('filter').value;
    const list = entries.filter((e) => e.updates
      && (!q || [e.name, e.email, e.address, e.comments, e.note].some((v) => (v || '').toLowerCase().includes(q)))
      && (!f || (f === 'house' ? e.house : f === 'updates' ? e.updates : e.status === f))).map((e) => e.email);
    await copyList(list, 'Nobody shown asked for an email.');
  });
  $('search').addEventListener('input', draw);
  $('filter').addEventListener('change', draw);

  // ---- the game night (server/gamenight.mjs): the night's details, then the registrations. Each one is
  // received until the organiser confirms it, puts it on the waiting list or declines it; "Send mails"
  // then mails everyone whose status changed, and three days before, the reminder asks the confirmed, one mail per address.
  const GN_STATUS = { received: 'Received', confirmed: 'Confirmed', waitlist: 'Waiting list', declined: 'Declined', cancelled: 'Cancelled' };
  const picked = new Set(); // ticked rows, by id
  // The night's details can be typed and saved once they are in: an empty form that was saved would wipe the night's place, date and times.
  let nightTyped = false; // something typed that isn't saved yet
  const nightOpen = (on) => { for (const x of $('gn-form').elements) x.disabled = !on; };
  nightOpen(false);
  $('gn-form').addEventListener('input', () => { nightTyped = true; });
  /** The registrations, and the night's details into the form unless `form` is false (they are being typed). */
  async function loadGamenight(form = true) {
    const data = await load('/api/admin/gamenight', 'gamenight', freshNight);
    if (!data) return;
    const first = !night.event;
    night = data;
    if (form || first) fillNight();
    if (first) nightOpen(true);
    drawGamenight();
  }
  function fillNight() {
    const e = night.event ?? {};
    $('gn-place').value = e.place || '';
    $('gn-date').value = e.date || '';
    $('gn-doors').value = e.doors || '';
    for (const n of [1, 2]) {
      const p = e.parts?.[n - 1] ?? {};
      $(`gn-from${n}`).value = p.from || '';
      $(`gn-until${n}`).value = p.until || '';
      $(`gn-pcs${n}`).value = p.pcs ? String(p.pcs) : '';
    }
    $('gn-open').checked = e.open !== false;
    nightTyped = false;
  }
  /** The PCs of a part: empty or a whole number from 0 to 999, said under the part when it isn't. */
  function checkPcs(n) {
    const box = $(`gn-pcs${n}`);
    const v = box.value.trim();
    const bad = v !== '' && !(/^\d+$/.test(v) && Number(v) <= 999);
    if (bad) box.setAttribute('aria-invalid', 'true');
    else box.removeAttribute('aria-invalid');
    $(`gn-err${n}`).textContent = bad ? 'PCs: a whole number from 0 to 999, or empty.' : '';
    $(`gn-err${n}`).hidden = !bad;
    return !bad;
  }
  for (const n of [1, 2]) $(`gn-pcs${n}`).addEventListener('input', () => checkPcs(n));
  $('gn-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (![1, 2].map(checkPcs).every(Boolean)) return void toast('Check the PCs of each part.', 'bad');
    await busy($('gn-save'), async () => {
      const parts = [1, 2].map((n) => ({ from: $(`gn-from${n}`).value, until: $(`gn-until${n}`).value, pcs: Math.max(0, Math.min(999, Math.round(Number($(`gn-pcs${n}`).value) || 0))) }));
      const r = await call('/api/admin/gamenight/event', { place: $('gn-place').value.trim(), date: $('gn-date').value, doors: $('gn-doors').value, parts, open: $('gn-open').checked });
      if (r.ok) {
        night.event = r.d;
        fillNight();
        drawGamenight();
        $('gn-saved').textContent = `Saved at ${new Date().toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' })}.`;
        toast('The night\'s details are saved. The sign-up page shows them now.');
      } else if (r.status) toast("The night's details weren't saved. Check the fields and try again.", 'bad');
    });
  });
  const gnShown = () => {
    const q = $('gn-search').value.trim().toLowerCase();
    const part = $('gn-part').value;
    const status = $('gn-status').value;
    return night.entries.filter((e) => (!q || [e.firstName, e.lastName, e.email].some((v) => (v || '').toLowerCase().includes(q)))
      && (!part || String(e.part) === part) && (!status || e.status === status));
  };
  /** Mails "Send mails" would send now: a status that gets a mail and changed since the last one. */
  // The mails still to send: one per address, for all its parts that changed (Yoshi, 8 Dec 2026).
  const gnDue = () => [...new Set(night.entries.filter((e) => e.part && e.role === 'player' && ['confirmed', 'waitlist', 'declined'].includes(e.status) && e.mailed !== e.status).map((e) => e.email))];
  function drawGamenight() {
    const all = night.entries;
    for (const id of [...picked]) if (!all.some((e) => e.id === id)) picked.delete(id);
    // Per part: the PCs confirmed against the PCs there are, what still waits for a decision, the waiting list.
    const kpis = [1, 2].map((n) => {
      const of = all.filter((e) => e.part === n);
      const pcs = night.event?.parts?.[n - 1]?.pcs || 0;
      const players = (s) => of.filter((e) => e.status === s && e.role === 'player').length;
      return [`Part ${n}: PCs confirmed`, `${fmt(players('confirmed'))}${pcs ? ` / ${fmt(pcs)}` : ''}`,
        `${fmt(of.filter((e) => e.status === 'received').length)} to decide, ${fmt(of.filter((e) => e.status === 'waitlist').length)} on the waiting list, ${fmt(of.filter((e) => e.reply === 'yes').length)} said they're coming`];
    });
    // Spectators choose no part, take no place and get no mail (Yoshi, 8 Dec 2026).
    const watchers = all.filter((e) => e.role === 'watcher' && e.status !== 'cancelled').length;
    const old = all.filter((e) => !e.part && e.role === 'player').length;
    kpis.push(['Spectators', fmt(watchers), old ? `${fmt(old)} players from before the two parts` : '']);
    // First, the one number (Yoshi, 19 Dec 2026): the people who signed up to play in either part, each counted once
    // (one email address is one player). A cancelled sign-up and one the bot trap caught don't count.
    const inPart = (n) => new Set(all.filter((e) => e.part === n && e.role === 'player' && e.status !== 'cancelled' && !e.suspect).map((e) => e.email));
    const [p1, p2] = [inPart(1), inPart(2)];
    const both = [...p1].filter((m) => p2.has(m)).length;
    kpis.unshift(['Unique players signed up', fmt(p1.size + p2.size - both), `${fmt(both)} in both parts, ${fmt(p1.size - both)} only part 1, ${fmt(p2.size - both)} only part 2`, 'lead']);
    $('gn-kpis').replaceChildren(...kpis.map(([label, value, note, cls]) => {
      const s = el('div', cls ? `stat ${cls}` : 'stat');
      s.append(el('b', '', value), el('span', 'muted small', label));
      if (note) s.append(el('span', 'muted small gn-note', note));
      return s;
    }));
    const open = night.event?.open !== false;
    $('gn-state').textContent = open ? 'Sign-ups open' : 'Sign-ups closed';
    $('gn-state').classList.toggle('closed', !open);
    $('gn-state').classList.toggle('house', open);
    const due = gnDue().length;
    $('gn-mail-state').textContent = night.mail
      ? `Mail is set up (Resend). ${due ? `${count(due, 'mail')} to send: everyone whose status changed since their last mail.` : 'No mails to send.'}`
      : 'Mail is not set up: add RESEND_API_KEY (and MAIL_FROM, on a domain verified in Resend) to the Railway variables.';
    // The invitation to the interest list: who ticked "mail me", hasn't signed up yet and hasn't had it.
    const inv = night.invite ?? { due: 0, sent: 0 };
    $('gn-invite-state').textContent = `People on the interest page who asked for a mail once the meetup is planned and haven't signed up for the night yet. ${inv.due ? `${addrs(inv.due)} to invite.` : 'Nobody left to invite.'}${inv.sent ? ` ${addrs(inv.sent)} invited already.` : ''}`;
    $('gn-invite').disabled = !night.mail || !inv.due;
    $('gn-invite').textContent = inv.due ? `Invite the interest list (${inv.due})` : 'Invite the interest list';
    $('gn-invite-test').disabled = !night.mail;
    $('gn-send').disabled = !night.mail || !due;
    $('gn-send').textContent = due ? `Send mails (${due})` : 'Send mails';
    for (const b of document.querySelectorAll('[data-remind]')) b.disabled = !night.mail;
    $('gn-picked').textContent = picked.size ? `${count(picked.size, 'row')} ticked:` : 'Tick rows, then:';
    for (const b of document.querySelectorAll('.gn-bulk [data-set]')) b.disabled = !picked.size;
    drawNight();
    const shown = gnShown();
    $('gn-empty').hidden = shown.length > 0;
    $('gn-empty').textContent = all.length ? 'No registrations match this search or filter.' : 'No registrations yet. They show here as people sign up on brieltje.be/inschrijven.';
    $('gn-clear').disabled = !all.length;
    $('gn-all').checked = shown.length > 0 && shown.every((e) => picked.has(e.id));
    $('gn-rows').dataset.total = String(all.length);
    $('gn-rows').replaceChildren(...shown.map((e) => {
      const tr = el('tr');
      const tick = el('input');
      tick.type = 'checkbox';
      tick.checked = picked.has(e.id);
      tick.setAttribute('aria-label', `Tick ${e.firstName} ${e.lastName}`);
      tick.addEventListener('change', () => {
        if (tick.checked) picked.add(e.id);
        else picked.delete(e.id);
        drawGamenight();
      });
      const tickTd = el('td', 'pick');
      tickTd.append(tick);
      const mail = el('a', '', e.email);
      mail.href = `mailto:${encodeURIComponent(e.email).replace(/%40/g, '@')}`;
      const email = el('td');
      email.append(mail);
      const who = `${e.firstName} ${e.lastName}`;
      const name = el('td', 'primary', who);
      name.append(el('span', 'tag', e.lang === 'en' ? 'English' : 'Nederlands'));
      const status = el('td');
      status.append(el('span', `gn-status ${e.status}`, GN_STATUS[e.status] || e.status));
      const notes = [];
      // No mail yet: the trap kept it (check it's a person), or the sign-up mail didn't go. The button sends it.
      const noMail = e.role === 'player' && e.part && !e.receivedMail && !e.mailed && e.status !== 'cancelled';
      if (e.suspect) notes.push('caught by the bot trap: check it is a real person');
      if (noMail) notes.push('no sign-up mail');
      if (e.receivedMail && !e.mailed) notes.push('sign-up mail sent');
      if (e.mailed && e.mailed !== e.status) notes.push(`mailed: ${GN_STATUS[e.mailed] || e.mailed}`);
      if (e.mailed && e.mailed === e.status) notes.push('mailed');
      if (e.asked && !e.reply) notes.push('asked, no answer yet');
      if (e.reply === 'yes') notes.push('coming');
      if (e.reply === 'no') notes.push("can't come");
      if (notes.length) status.append(el('span', 'street', notes.join(', ')));
      const del = el('button', 'btn danger sm', 'Delete');
      del.type = 'button';
      del.addEventListener('click', async () => {
        const what = e.part ? `part ${e.part}` : 'the night';
        if (!(await ask({ title: `Delete ${who}'s registration?`, text: [`Their registration for ${what} is deleted for good. They get no mail about it.`], ok: 'Delete registration', danger: true }))) return;
        await busy(del, async () => {
          const r = await call(`/api/admin/gamenight/${e.id}`, null, 'DELETE');
          if (!r.ok) return void (r.status && toast(`${who}'s registration wasn't deleted. Try again.`, 'bad'));
          night.entries = night.entries.filter((x) => x !== e);
          drawGamenight();
          toast(`${who}'s registration for ${what} deleted.`);
        });
      });
      const actions = el('td', 'acts');
      if (noMail && night.mail) {
        const send = el('button', 'btn sm', 'Send sign-up mail');
        send.type = 'button';
        send.addEventListener('click', async () => {
          await busy(send, async () => {
            const r = await call('/api/admin/gamenight/receipt', { id: e.id });
            if (r.ok) toast(`Sign-up mail sent to ${who}.`);
            else if (r.status) toast(`The sign-up mail to ${who} didn't go. Try again later.`, 'bad');
            await loadGamenight(false);
          });
        });
        actions.append(send);
      }
      actions.append(del);
      const part = el('td', 'num', e.part ? String(e.part) : e.role === 'watcher' ? '–' : '?');
      const role = el('td', '', e.role === 'watcher' ? 'Spectator' : 'Player');
      tr.append(tickTd, timeTd(Date.parse(e.at), e.at), name, email, part, role, status, actions);
      return tr;
    }));
  }
  $('gn-all').addEventListener('change', () => {
    for (const e of gnShown()) {
      if ($('gn-all').checked) picked.add(e.id);
      else picked.delete(e.id);
    }
    drawGamenight();
  });
  for (const b of document.querySelectorAll('.gn-bulk [data-set]')) {
    b.addEventListener('click', async () => {
      if (!picked.size) return;
      const n = picked.size;
      await busy(b, async () => {
        const r = await call('/api/admin/gamenight/status', { ids: [...picked], status: b.dataset.set });
        if (r.ok) {
          picked.clear();
          toast(`${count(n, 'registration')} set to ${GN_STATUS[b.dataset.set].toLowerCase()}. Press "Send mails" to tell them.`);
        } else if (r.status) toast('The status wasn\'t changed. Try again.', 'bad');
        await loadGamenight(false);
      });
      drawGamenight();
    });
  }
  /** A mailing's answer, as a toast (and the line under the buttons). */
  const mailed = async (r, what) => {
    const d = r ? await r.json().catch(() => ({})) : {};
    const say = (text, tone = 'good') => {
      $('gn-sent').hidden = false;
      $('gn-sent').textContent = text;
      toast(text, tone);
    };
    if (!r) return say('Sending failed: no connection.', 'bad');
    if (d.error === 'mail') return say('Mail is not set up.', 'bad');
    if (d.error === 'busy') return say('A mailing is still going. Try again in a moment.', 'bad');
    if (!r.ok) return say('Sending failed.', 'bad');
    if (!d.due) return say(`Nobody to mail: ${what}.`, 'info');
    say(d.sent === d.due ? `${count(d.sent, 'mail')} sent.` : `${fmt(d.sent)} of ${count(d.due, 'mail')} sent. Press again later for the rest.`, d.sent === d.due ? 'good' : 'info');
  };
  // The next on the waiting list of a part: whoever signed up first.
  const gnNext = (n) => night.entries.filter((e) => e.part === n && e.role === 'player' && e.status === 'waitlist').sort((a, b) => String(a.at).localeCompare(String(b.at)))[0];
  for (const b of document.querySelectorAll('[data-next]')) {
    b.addEventListener('click', async () => {
      const n = Number(b.dataset.next);
      const e = gnNext(n);
      if (!e) return void toast(`Nobody is waiting for part ${n}.`, 'info');
      if (!(await ask({ title: `Confirm ${e.firstName} ${e.lastName} for part ${n}?`, text: ['They waited longest for this part.', 'They hear it once you press "Send mails".'], ok: 'Confirm' }))) return;
      await busy(b, async () => {
        const r = await call('/api/admin/gamenight/status', { ids: [e.id], status: 'confirmed' });
        if (r.ok) toast(`${e.firstName} ${e.lastName} confirmed for part ${n}. Press "Send mails" to tell them.`);
        else if (r.status) toast('That failed. Try again.', 'bad');
        await loadGamenight(false);
      });
    });
  }
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  $('gn-test').addEventListener('click', async () => {
    const to = await ask({
      title: 'Send test mails',
      text: ['Every kind of game night mail, with made-up details. At most 5 test mailings an hour.'],
      input: { label: 'Send them to', type: 'email', placeholder: 'you@example.com', check: (v) => (EMAIL_RE.test(v.trim()) ? '' : 'Type an email address.') },
      ok: 'Send test mails',
    });
    if (!to) return;
    await busy($('gn-test'), async () => {
      const r = await post('/api/admin/gamenight/testmail', { to: to.trim() }).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      if (r?.ok && d.sent === d.due) toast(`${d.sent} test mails sent.`);
      else toast(!r ? 'Sending failed: no connection.' : d.error === 'email' ? 'That is not an email address.' : d.error === 'mail' ? 'Mail is not set up.' : d.error === 'busy' ? 'At most 5 test mailings an hour. Try again later.' : 'Sending failed.', 'bad');
    });
  });
  $('gn-invite-test').addEventListener('click', async () => {
    const to = await ask({
      title: 'Send the invitation to yourself',
      text: ['The mail the interest list gets, with "Sam" as the name, to see it in your mail program. At most 5 test mailings an hour.'],
      input: { label: 'Send it to', type: 'email', placeholder: 'you@example.com', check: (v) => (EMAIL_RE.test(v.trim()) ? '' : 'Type an email address.') },
      ok: 'Send the test',
    });
    if (!to) return;
    await busy($('gn-invite-test'), async () => {
      const r = await post('/api/admin/gamenight/invite/test', { to: to.trim() }).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      if (r?.ok && d.sent === 1) toast('Test invitation sent.');
      else toast(!r ? 'Sending failed: no connection.' : d.error === 'email' ? 'That is not an email address.' : d.error === 'mail' ? 'Mail is not set up.' : d.error === 'busy' ? 'At most 5 test mailings an hour. Try again later.' : 'Sending failed.', 'bad');
    });
  });
  $('gn-invite').addEventListener('click', async () => {
    const due = night.invite?.due ?? 0;
    if (!due || !(await ask({ title: `Send the invitation to ${addrs(due)}?`, text: ['Everyone on the interest page who asked for a mail once the meetup is planned and hasn\'t signed up for the night yet. Each address gets it once.', 'Send it to yourself first to check it.'], ok: `Send ${count(due, 'mail')}`, word: 'invite' }))) return;
    await busy($('gn-invite'), async () => {
      const r = await post('/api/admin/gamenight/invite', { expect: due }).catch(() => null);
      if (r?.status === 409) toast('The list changed in the meantime. Check the number and press again.', 'info');
      else await mailed(r, 'everyone was invited already');
      await loadGamenight(false);
    });
    drawGamenight();
  });
  $('gn-send').addEventListener('click', async () => {
    const due = gnDue().length;
    if (!due || !(await ask({ title: `Send ${count(due, 'mail')} now?`, text: ['Everyone confirmed, on the waiting list or declined since their last mail gets one.'], ok: `Send ${count(due, 'mail')}` }))) return;
    await busy($('gn-send'), async () => {
      await mailed(await post('/api/admin/gamenight/mail', {}).catch(() => null), 'every status was mailed already');
      await loadGamenight(false);
    });
    drawGamenight();
  });
  for (const b of document.querySelectorAll('[data-remind]')) {
    b.addEventListener('click', async () => {
      // One mail per address, with one button for both of its parts (Yoshi, 8 Dec 2026).
      const who = new Set(night.entries.filter((e) => e.part && e.role === 'player' && e.status === 'confirmed' && !e.reply).map((e) => e.email)).size;
      if (!(await ask({
        title: 'Ask whether they\'re still coming?',
        text: [`Everyone confirmed who hasn't answered yet gets one mail, for both parts. That is ${fmt(who)} ${who === 1 ? 'address' : 'addresses'} now.`, 'Meant for three days before the night. Whoever was asked in the last 12 hours isn\'t asked again.'],
        ok: 'Send the question',
      }))) return;
      await busy(b, async () => {
        await mailed(await post('/api/admin/gamenight/remind', {}).catch(() => null), 'everyone confirmed answered or was asked in the last 12 hours');
        await loadGamenight(false);
      });
      drawGamenight();
    });
  }
  // Everyone shown, ready for Bcc (never To: they don't see each other).
  $('gn-copy').addEventListener('click', () => copyList([...new Set(gnShown().map((e) => e.email))], 'Nobody shown to copy.'));
  $('gn-clear').addEventListener('click', async () => {
    const n = night.entries.length;
    if (!n) return;
    if (!(await ask({
      title: `Delete all ${count(n, 'registration')}?`,
      text: ['Every registration for the game night is deleted for good, with its name and email address. Nobody gets a mail about it.', 'Do this after the night.'],
      word: 'delete', ok: 'Delete all registrations', danger: true,
    }))) return;
    await busy($('gn-clear'), async () => {
      const r = await call('/api/admin/gamenight', null, 'DELETE');
      if (!r.ok) return void (r.status && toast("The registrations weren't deleted. Try again.", 'bad'));
      night.entries = [];
      picked.clear();
      drawGamenight();
      toast(`${count(r.d.deleted ?? n, 'registration')} deleted.`);
    });
    drawGamenight();
  });
  for (const id of ['gn-search', 'gn-part', 'gn-status']) $(id).addEventListener('input', drawGamenight);

  // ---- the login log
  // ---- the players' accounts (GET and POST /api/admin/accounts): a new password shown once, off or on,
  // delete (asked twice). Every name and email goes in as text.
  let accounts = [];
  async function loadAccounts() {
    const [data, homes] = await Promise.all(['/api/admin/accounts', '/api/admin/homes'].map((url) => load(url, 'accounts', loadAccounts)));
    if (homes) homeRows = homes.rows ?? [];
    if (!data) return;
    accounts = data.accounts ?? [];
    drawAccounts();
    drawReserved();
  }
  /**
   * Off the boards of the routes, the gnomes and the party games, all three at once (POST /api/admin/boards, one request,
   * logged): asked twice. `btn(text, fn, cls)` makes the button.
   */
  /** A small button that runs `fn(button)`. */
  const btn = (text, fn, cls = 'btn ghost sm') => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', () => fn(b));
    return b;
  };
  function clearScores(name) {
    return btn('Clear board scores', async (b) => {
      if (!(await ask({ title: `Clear ${name}'s board scores?`, text: [`${name}'s route times, gnomes found and party games won go off every board, for good. The account itself stays.`], ok: 'Clear board scores', danger: true }))) return;
      await busy(b, async () => {
        const r = await call('/api/admin/boards', { op: 'remove', name });
        if (!r.ok) return void (r.status && toast(`${name}: the board scores weren't cleared. Try again.`, 'bad'));
        const n = r.d.removed ?? 0;
        toast(`${name}: ${n} board ${n === 1 ? 'row' : 'rows'} cleared.`);
      });
    }, 'btn danger sm');
  }
  /** The admin's own reserved names (no account row of their own): a clear button each. Names as text only. */
  async function drawReserved() {
    const data = await load('/api/admin/boards', 'accounts', drawReserved);
    if (!data) return;
    const names = (data.reserved ?? []).filter((n) => typeof n === 'string');
    $('acct-reserved').replaceChildren(...names.map((n) => {
      const row = el('span', 'rname');
      row.append(el('b', '', n), clearScores(n));
      return row;
    }));
  }
  /** An action on an account (POST /api/admin/accounts): the answer, or null after saying what went wrong. */
  async function accountOp(op, name) {
    const r = await call('/api/admin/accounts', { op, name });
    if (!r.ok) {
      if (r.status) toast(r.d.error ? `${name}: ${r.d.error}` : `${name}: not done. Try again.`, 'bad');
      return null;
    }
    return r.d;
  }
  // ---- access to the code-locked homes, given by the admin (server/homes.mjs give): no code to pass on. Used by the
  // Accounts table (a button per home on each row) and the Homes table (Give access).
  let homeRows = [];
  // A home goes by the name its portal has in the game (the server sends it); these two have none of their own.
  const HOME_NAMES = { molenhoek_end: 'End house (Molenhoek)', kapellenhoek_home: 'Brick house (Kapellenhoek)' };
  const homeName = (id) => HOME_NAMES[id] ?? (homeRows.find((h) => h.id === id)?.name || id);
  /** Where a home stands, under its name in the Homes table. */
  const HOME_PLACES = { house: 'Main house, Briel', bungalow: 'Briel', friends_house: 'Pale grey house, west of Briel', molenhoek_home: 'Long brick house, Molenhoek' };
  /** Account `name`'s access to home `h` (a row of GET /api/admin/homes): null, or { by: 'admin' | 'code', at }. */
  const accessOf = (h, name) => (h.accounts ?? []).find((a) => a.username === name) ?? null;
  /** Both tables again after a change: they show the same access. */
  const reloadAccess = () => { loadHomes(); loadAccounts(); };
  /** Give account `name` access to home `h`, after asking; a home switched off is switched on with it. True when given. */
  async function giveHome(b, h, name) {
    const home = homeName(h.id);
    const text = [`${name} can go in on any device, without a code, until you withdraw it. A new code doesn't change that.`];
    if (!h.open) text.push(h.enabled ? 'The home is past its end date: change the expiry to let them in.' : `${home} is switched off now: giving access switches it on (for the accounts you chose${h.hasCode ? ' and the code' : ''}).`);
    if (!(await ask({ title: `Give ${name} access to ${home}?`, text, ok: 'Give access' }))) return false;
    return busy(b, async () => {
      if (!h.enabled) {
        const on = await call(`/api/admin/homes/${h.id}`, { enabled: true });
        if (!on.ok) return void (on.status && toast(`${home}: not switched on. Try again.`, 'bad'));
      }
      const r = await call(`/api/admin/homes/${h.id}/access/${encodeURIComponent(name)}`, {});
      if (!r.ok) return void (r.status && toast(r.status === 404 ? `There is no account called ${name}.` : `${name}: not given. Try again.`, 'bad'));
      toast(`${name} has access to ${home}. If they're playing, they can go in now.`);
      reloadAccess();
      return true;
    });
  }
  /** Withdraw account `name`'s access to home `h`, after asking. */
  async function withdrawHome(b, h, name) {
    const home = homeName(h.id);
    const a = accessOf(h, name);
    const text = [a?.by === 'code' ? `${name} got in with the code. They need the code again to go in.` : `${name} can no longer go in. Anyone inside now is put outside within a second.`];
    if (!(await ask({ title: `Withdraw ${name}'s access to ${home}?`, text, ok: 'Withdraw access', danger: true }))) return;
    await busy(b, async () => {
      const r = await call(`/api/admin/homes/${h.id}/access/${encodeURIComponent(name)}`, null, 'DELETE');
      if (r.ok) toast(`${name} no longer has access to ${home}.`);
      else if (r.status) toast(`${name}: not withdrawn. Try again.`, 'bad');
      reloadAccess();
    });
  }

  function drawAccounts() {
    const q = $('acct-search').value.trim().toLowerCase();
    const st = $('acct-state').value;
    const list = accounts.filter((a) => (!q || a.username.includes(q) || String(a.email).toLowerCase().includes(q))
      && (!st || (st === 'on' ? !a.disabled : st === 'off' ? a.disabled : a.online)));
    $('acct-rows').dataset.total = String(accounts.length);
    $('acct-empty').hidden = list.length > 0;
    $('acct-empty').textContent = accounts.length ? 'No accounts match this search or filter.' : 'No accounts yet. Players make their own in the game.';
    $('acct-count').textContent = count(accounts.length, 'account');
    $('acct-rows').replaceChildren(...list.map((a) => {
      const tr = el('tr');
      const name = a.username;
      const state = el('td');
      state.append(el('span', `pill ${a.disabled ? 'bad' : 'good'}`, a.disabled ? 'Off' : 'On'));
      if (a.online) state.append(' ', el('span', 'pill', 'Playing now'));
      const actions = el('td', 'acts');
      actions.append(
        btn('New password', async (b) => {
          if (!(await ask({ title: `Give ${name} a new password?`, text: ['Their old password stops working at once, and they are logged out everywhere.', 'You see the new one once, to give to them.'], ok: 'Make a new password' }))) return;
          const d = await busy(b, () => accountOp('reset', name));
          if (!d) return;
          // Shown once in the dialog, never kept in the page.
          await ask({ title: `${name}'s new password`, text: ["Give it to them. It isn't shown again."], secret: String(d.password ?? ''), ok: 'Done', cancel: null });
        }),
        btn(a.disabled ? 'Turn on' : 'Turn off', async (b) => {
          if (!a.disabled && !(await ask({ title: `Turn ${name}'s account off?`, text: ['They are logged out at once and can\'t log in until you turn it on again. Nothing is deleted.'], ok: 'Turn off', danger: true }))) return;
          if (await busy(b, () => accountOp(a.disabled ? 'on' : 'off', name))) {
            toast(`${name}'s account is ${a.disabled ? 'on' : 'off'}.`);
            loadAccounts();
          }
        }),
        btn('Delete', async (b) => {
          if (!(await ask({
            title: `Delete ${name}'s account?`,
            text: ['The account, its email address, its password and its scores are deleted for good. They are logged out at once.'],
            word: name, ok: 'Delete account', danger: true,
          }))) return;
          if (await busy(b, () => accountOp('delete', name))) {
            toast(`${name}'s account deleted.`);
            loadAccounts();
          }
        }, 'btn danger sm'),
        clearScores(name),
      );
      const email = el('td', '', a.email);
      // A button per home: filled when the account has access (a click withdraws it), plain when not (a click gives it).
      const homes = el('td', 'homes');
      for (const h of homeRows) {
        const has = accessOf(h, name);
        const label = `${has ? '\u2713 ' : '+ '}${homeName(h.id)}`;
        const b = btn(label, (x) => (has ? withdrawHome(x, h, name) : giveHome(x, h, name)), has ? 'btn sm' : 'btn ghost sm');
        b.title = has ? (has.by === 'admin' ? 'Given by you. Click to withdraw.' : 'Got in with the code. Click to withdraw.') : 'No access. Click to give access, no code needed.';
        b.setAttribute('aria-pressed', String(!!has));
        homes.append(b);
      }
      homes.dataset.sort = String(homeRows.filter((h) => accessOf(h, name)).length);
      tr.append(el('td', 'primary', name), email, sortTd('', a.created), sortTd('', a.seen), state, homes, actions);
      tr.cells[2].append(dayEl(a.created));
      tr.cells[3].append(dayEl(a.seen));
      return tr;
    }));
  }
  $('acct-search').addEventListener('input', drawAccounts);
  $('acct-state').addEventListener('change', drawAccounts);

  // ---- every table: click a heading to sort by that column (again: the other way round), and how many rows
  // show of how many there are. The order holds when a table is drawn again (a search, new data).
  const sortValue = (td) => (td ? (td.dataset.sort ?? td.textContent ?? '').trim() : '');
  const compare = (a, b) => {
    if (a === b) return 0;
    if (!a || a === '–') return 1; // empty last, whichever way
    if (!b || b === '–') return -1;
    const na = Number(a);
    const nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
  };
  // Long tables show a page of rows and a "Show more" (the feedback and the login log): how many each shows now.
  const limits = { 'fb-rows': 100, 'rp-rows': 100, log: 100 };
  const more = { 'fb-rows': () => drawFeedback(), 'rp-rows': () => drawReports(), log: () => drawLog() };
  function sortable(table) {
    const body = table.tBodies[0];
    const heads = [...table.tHead.rows[0].cells];
    const labels = heads.map((h) => h.textContent.trim());
    let by = -1;
    let dir = 1;
    const foot = el('div', 'table-foot');
    const count = el('p', 'muted small table-count');
    count.setAttribute('aria-live', 'polite');
    const moreBtn = el('button', 'btn ghost sm more', 'Show more');
    moreBtn.type = 'button';
    moreBtn.hidden = true;
    moreBtn.addEventListener('click', () => {
      limits[body.id] += 200;
      more[body.id]?.();
    });
    foot.append(count, moreBtn);
    table.closest('.tablewrap').after(foot);
    const apply = () => {
      if (by >= 0) {
        const rows = [...body.rows].sort((a, b) => dir * compare(sortValue(a.cells[by]), sortValue(b.cells[by])));
        body.append(...rows);
      }
      // Each cell's column name, for a phone, where a row is a card with labelled lines (admin.css).
      for (const row of body.rows) [...row.cells].forEach((td, i) => { if (labels[i] && !td.dataset.label) td.dataset.label = labels[i]; });
      watch.takeRecords(); // our own moves are no redraw
      const n = body.rows.length;
      const total = Number(body.dataset.total);
      count.textContent = !n ? '' : Number.isFinite(total) && total > n ? `${fmt(n)} of ${fmt(total)} shown` : count1(n);
      moreBtn.hidden = !(body.id in limits && Number.isFinite(total) && total > n);
    };
    const count1 = (n) => `${fmt(n)} shown`;
    const watch = new MutationObserver(apply);
    watch.observe(body, { childList: true });
    heads.forEach((th, i) => {
      if (!th.textContent.trim()) return; // the actions' column
      if (th.querySelector('input')) return; // the tick-all column
      const b = el('button', 'sort', th.textContent.trim());
      b.type = 'button';
      th.replaceChildren(b);
      b.addEventListener('click', () => {
        dir = by === i ? -dir : 1;
        by = i;
        heads.forEach((h, k) => (k === by ? h.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending') : h.removeAttribute('aria-sort')));
        apply();
      });
    });
  }
  document.querySelectorAll('.tablewrap table').forEach(sortable);

  // ---- the admin's two-step login (GET and POST /api/admin/mfa)
  const mfaErr = (text) => {
    $('mfa-err').textContent = text || '';
    $('mfa-err').hidden = !text;
  };
  const mfaShow = (part) => {
    for (const id of ['mfa-off', 'mfa-setup', 'mfa-codes', 'mfa-on']) $(id).hidden = id !== part;
  };
  async function loadMfa() {
    const v = await load('/api/admin/mfa', 'security', loadMfa);
    if (!v) return;
    if (!$('mfa-codes').hidden) return; // the recovery codes stay until "I have kept them"
    $('mfa-state').textContent = v.on ? `On · ${count(v.recoveryLeft, 'recovery code')} left` : 'Off';
    $('mfa-state').className = `pill ${v.on ? 'good' : 'bad'}`;
    mfaShow(v.on ? 'mfa-on' : 'mfa-off');
    mfaErr('');
  }
  const mfaPost = async (data) => {
    const r = await post('/api/admin/mfa', data).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) {
      mfaErr(d.error || 'That didn\'t work. Try again.');
      return null;
    }
    mfaErr('');
    return d;
  };
  function showCodes(codes) {
    $('mfa-code-list').replaceChildren(...codes.map((c) => el('li', '', c)));
    $('mfa-copied').textContent = '';
    mfaShow('mfa-codes');
  }
  $('mfa-start').addEventListener('click', async () => {
    const d = await busy($('mfa-start'), () => mfaPost({ op: 'start' }));
    if (!d) return;
    const svg = $('mfa-qr');
    svg.setAttribute('viewBox', `0 0 ${d.qr.size} ${d.qr.size}`);
    svg.querySelector('path').setAttribute('d', d.qr.d);
    $('mfa-link').href = d.uri;
    $('mfa-key').textContent = d.key;
    $('mfa-confirm-code').value = '';
    mfaShow('mfa-setup');
    $('mfa-confirm-code').focus();
  });
  $('mfa-cancel').addEventListener('click', loadMfa);
  $('mfa-confirm-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = await busy(e.submitter, () => mfaPost({ op: 'confirm', code: $('mfa-confirm-code').value }));
    $('mfa-confirm-code').value = '';
    if (!d) return;
    showCodes(d.recovery);
    toast('Two-step login is on. Keep your recovery codes now.');
  });
  $('mfa-copy').addEventListener('click', async () => {
    const text = [...$('mfa-code-list').children].map((li) => li.textContent).join('\n');
    await navigator.clipboard?.writeText(`Brieltje admin recovery codes\n${text}\n`).then(() => toast('Recovery codes copied.'), () => toast('Select and copy them by hand.', 'info'));
  });
  $('mfa-done').addEventListener('click', () => {
    $('mfa-code-list').replaceChildren(); // gone from the page
    $('mfa-codes').hidden = true;
    loadMfa();
  });
  const mfaChange = async (op) => {
    const code = $('mfa-change-code').value;
    if (!code.trim()) {
      mfaErr('Type a code from the app first.');
      $('mfa-change-code').focus();
      return;
    }
    if (op === 'off' && !(await ask({ title: 'Turn two-step login off?', text: ['Logging in as admin then asks only for the password. Your recovery codes stop working.'], ok: 'Turn off', danger: true }))) return;
    if (op === 'codes' && !(await ask({ title: 'Make new recovery codes?', text: ['Your old recovery codes stop working. You see the new ones once.'], ok: 'Make new codes' }))) return;
    const d = await busy($(op === 'off' ? 'mfa-turn-off' : 'mfa-new-codes'), () => mfaPost({ op, code }));
    $('mfa-change-code').value = '';
    if (!d) return;
    if (op === 'codes') showCodes(d.recovery);
    else {
      loadMfa();
      toast('Two-step login is off.');
    }
  };
  $('mfa-change-form').addEventListener('submit', (e) => e.preventDefault());
  $('mfa-new-codes').addEventListener('click', () => mfaChange('codes'));
  $('mfa-turn-off').addEventListener('click', () => mfaChange('off'));

  // ---- every other admin session ends (GET and POST /api/admin/sessions); with two-step login on, with a code
  const sessErr = (text) => {
    $('sess-err').textContent = text || '';
    $('sess-err').hidden = !text;
  };
  async function loadSessions() {
    const v = await load('/api/admin/sessions', 'security', loadSessions);
    if (!v) return;
    $('sess-count').textContent = v.others ? `${count(v.others, 'other session')}` : 'No other sessions';
    $('sess-code').hidden = !v.mfa;
  }
  $('sess-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('sess-code').value;
    if (!$('sess-code').hidden && !code.trim()) {
      sessErr('Type a code from the app first.');
      $('sess-code').focus();
      return;
    }
    if (!(await ask({ title: 'Log out every other admin session?', text: ['Every admin session but this browser\'s ends, on the panel and in the game. This browser stays logged in.'], ok: 'Log out the others', danger: true }))) return;
    const r = await busy($('sess-out'), () => post('/api/admin/sessions', { op: 'logout-others', ...(code ? { code } : {}) }).catch(() => null));
    const d = r ? await r.json().catch(() => ({})) : {};
    $('sess-code').value = '';
    if (!r || !r.ok) return sessErr(d.error || 'That didn\'t work. Try again.');
    sessErr('');
    toast(`${count(d.ended, 'admin session')} logged out.`);
    loadSessions();
  });

  // ---- passkeys (server/adminPasskeys.mjs): logging in with one, and adding, listing and removing them under Security.
  // The browser's own navigator.credentials API asks the device; the server sends and takes its options and answers as
  // base64url text (WebAuthn's JSON form), so these helpers turn that into bytes and back.
  const canPasskey = !!(window.PublicKeyCredential && navigator.credentials?.create && navigator.credentials?.get);
  const toBytes = (s) => {
    const t = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4));
    return Uint8Array.from(t, (c) => c.charCodeAt(0)).buffer;
  };
  const toText = (buf) => {
    let t = '';
    for (const b of new Uint8Array(buf)) t += String.fromCharCode(b);
    return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const credList = (list) => (list ?? []).map((c) => ({ ...c, id: toBytes(c.id) }));
  const getOptions = (o) => ({ ...o, challenge: toBytes(o.challenge), allowCredentials: credList(o.allowCredentials) });
  const createOptions = (o) => ({ ...o, challenge: toBytes(o.challenge), user: { ...o.user, id: toBytes(o.user.id) }, excludeCredentials: credList(o.excludeCredentials) });
  const assertionJson = (c) => ({
    id: c.id, rawId: toText(c.rawId), type: c.type,
    response: { clientDataJSON: toText(c.response.clientDataJSON), authenticatorData: toText(c.response.authenticatorData), signature: toText(c.response.signature), userHandle: c.response.userHandle ? toText(c.response.userHandle) : null },
  });
  const attestationJson = (c) => ({
    id: c.id, rawId: toText(c.rawId), type: c.type,
    response: { clientDataJSON: toText(c.response.clientDataJSON), attestationObject: toText(c.response.attestationObject), transports: c.response.getTransports?.() ?? [] },
  });
  /** What the device's refusal means, in plain words. */
  const deviceSays = (e, creating) => {
    if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return creating ? 'No passkey was made: cancelled, or the device did not answer in time.' : 'Cancelled, or no passkey for this site was picked in time.';
    if (e?.name === 'InvalidStateError') return 'This device has a passkey for this panel already.';
    if (e?.name === 'SecurityError') return 'Passkeys are not allowed on this address. Use brieltje.be.';
    if (e?.name === 'NotSupportedError') return 'This device cannot make a passkey of the kind asked for.';
    return 'The passkey did not work on this device. Try again, or use the password.';
  };
  /** A passkey call: { ok, status, d }. Never sends you back to the login (a wrong password here is not a lost session). */
  const pkCall = async (url, data, method = 'POST') => {
    const r = await post(url, data, method).catch(() => null);
    return { ok: !!r?.ok, status: r?.status ?? 0, d: r ? await r.json().catch(() => ({})) : { error: 'No connection to the server. Try again.' } };
  };

  // Logging in: no name needed, the device offers the passkeys it holds for this site (discoverable).
  const loginSays = (text) => {
    $('login-err').textContent = text;
    $('login-err').hidden = false;
    toast(text, 'bad');
  };
  async function passkeyLogin() {
    $('login-err').hidden = true;
    const o = await pkCall('/api/admin/passkey/options', {});
    if (!o.ok) return loginSays(o.d.error || 'Logging in with a passkey failed. Try again.');
    let cred;
    try {
      cred = await navigator.credentials.get({ publicKey: getOptions(o.d) });
    } catch (e) {
      return loginSays(deviceSays(e, false));
    }
    if (!cred) return loginSays(deviceSays(null, false));
    const r = await pkCall('/api/admin/passkey/login', { response: assertionJson(cred) });
    if (!r.ok) return loginSays(r.d.error || 'That passkey was not accepted.');
    $('pass').value = $('code').value = '';
    $('code-box').hidden = true;
    toast('Logged in with a passkey.');
    start();
  }
  $('passkey-login').hidden = !canPasskey;
  $('passkey-btn').addEventListener('click', () => busy($('passkey-btn'), passkeyLogin));

  // Under Security: the list, adding one (after a re-check), removing one.
  let passkeys = { passkeys: [], fresh: false, mfa: false };
  const pkErr = (text) => {
    $('pk-err').textContent = text || '';
    $('pk-err').hidden = !text;
    if (text) toast(text, 'bad');
  };
  async function loadPasskeys() {
    const data = await load('/api/admin/passkeys', 'security', loadPasskeys);
    if (!data) return;
    passkeys = data;
    const list = passkeys.passkeys;
    $('pk-count').textContent = list.length ? count(list.length, 'passkey') : 'None yet';
    $('pk-count').className = `pill ${list.length ? 'good' : ''}`;
    $('pk-wrap').hidden = !list.length;
    $('pk-unsupported').hidden = canPasskey;
    $('pk-add').disabled = !canPasskey;
    $('pk-rows').replaceChildren(...list.map((p) => {
      const tr = el('tr');
      const acts = el('td', 'acts');
      const del = el('button', 'btn danger sm', 'Remove');
      del.type = 'button';
      del.addEventListener('click', () => removePasskey(p, del));
      acts.append(del);
      tr.append(el('td', '', p.name), timeTd(Date.parse(p.created)), p.lastUsed ? timeTd(Date.parse(p.lastUsed)) : sortTd('Never', 0, 'when'), acts);
      return tr;
    }));
  }
  /** Confirms it is the admin before a passkey is added: a passkey already added, else the password (and the app's code). */
  async function recheck() {
    if (passkeys.passkeys.length) {
      const o = await pkCall('/api/admin/passkeys', { op: 'reauth-options' });
      if (o.ok) {
        try {
          const cred = await navigator.credentials.get({ publicKey: getOptions(o.d.options) });
          const r = cred && (await pkCall('/api/admin/passkeys', { op: 'reauth-passkey', response: assertionJson(cred) }));
          if (r?.ok) return true;
          if (r) pkErr(r.d.error || 'That passkey was not accepted.');
        } catch (e) {
          toast(`${deviceSays(e, false)} Confirm with the password instead.`, 'info');
        }
      } else if (o.status === 429) {
        pkErr(o.d.error);
        return false;
      }
    }
    const password = await ask({ title: 'Confirm it is you', text: ['Adding a passkey lets a device log in as admin on its own. Type the admin password first.'], ok: 'Next', input: { label: 'Admin password', type: 'password', check: (v) => (v ? '' : 'Type the password.') } });
    if (password === null) return false;
    let code = '';
    if (passkeys.mfa) {
      code = await ask({ title: 'Confirm it is you', text: ['Type the 6 digits your authenticator app shows now.'], ok: 'Confirm', input: { label: 'Code from your authenticator app', check: (v) => (v.trim() ? '' : 'Type the code.') } });
      if (code === null) return false;
    }
    const r = await pkCall('/api/admin/passkeys', { op: 'reauth', password, code });
    if (!r.ok) pkErr(r.d.error || 'That was not right.');
    return r.ok;
  }
  async function addPasskey() {
    pkErr('');
    if (!canPasskey) return pkErr('This browser cannot make passkeys.');
    const name = $('pk-name').value.trim();
    if (!name) {
      $('pk-name').focus();
      return pkErr('Give the passkey a name first, like "iPhone" or "Laptop".');
    }
    let o = await pkCall('/api/admin/passkeys', { op: 'register-options', name });
    if (!o.ok && o.d.code === 'reauthNeeded') {
      if (!(await recheck())) return;
      o = await pkCall('/api/admin/passkeys', { op: 'register-options', name });
    }
    if (!o.ok) return pkErr(o.d.error || 'Adding a passkey failed. Try again.');
    let cred;
    try {
      cred = await navigator.credentials.create({ publicKey: createOptions(o.d.options) });
    } catch (e) {
      return pkErr(deviceSays(e, true));
    }
    if (!cred) return pkErr(deviceSays(null, true));
    const r = await pkCall('/api/admin/passkeys', { op: 'register', response: attestationJson(cred) });
    if (!r.ok) return pkErr(r.d.error || 'The passkey was not accepted.');
    $('pk-name').value = '';
    toast(`Passkey "${r.d.passkey.name}" added. It logs you in on its own from now on.`);
    loadPasskeys();
  }
  async function removePasskey(p, btn) {
    if (!(await ask({ title: `Remove the passkey "${p.name}"?`, text: ['It can no longer log in as admin. The sessions it opened end now, this one too if it opened it.', 'Remove it from the device as well, in its passwords or passkeys settings.'], ok: 'Remove passkey', danger: true }))) return;
    const r = await busy(btn, () => pkCall('/api/admin/passkeys', { op: 'remove', id: p.id }));
    if (!r.ok) return pkErr(r.d.error || 'Removing it failed. Try again.');
    toast(`Passkey "${p.name}" removed.`);
    if (r.d.self) return start(); // this session was its own: back to the login
    loadPasskeys();
    loadSessions();
  }
  $('pk-form').addEventListener('submit', (e) => {
    e.preventDefault();
    busy($('pk-add'), addPasskey);
  });

  // ---- the Zombies rooms (GET and POST /api/admin/rooms): the admin closes one
  async function loadRooms() {
    const data = await load('/api/admin/rooms', 'online', loadRooms);
    if (!data) return;
    const { rooms } = data;
    $('room-empty').hidden = rooms.length > 0;
    $('room-list').replaceChildren(...rooms.map((room) => {
      const li = el('li');
      const close = el('button', 'btn danger sm', 'Close room');
      close.type = 'button';
      close.addEventListener('click', async () => {
        if (!(await ask({ title: `Close ${room.owner}'s room?`, text: [`The Zombies game at ${room.place} ends for the ${count(room.players, 'player')} in it.`], ok: 'Close room', danger: true }))) return;
        const c = await busy(close, () => call('/api/admin/rooms', { id: room.id }));
        if (c.ok) toast(`${room.owner}'s room closed.`);
        else if (c.status) toast('That room is gone already.', 'info');
        loadRooms();
      });
      li.append(el('span', '', `${room.owner} · ${room.place}`), el('span', 'muted small', `${room.players} of ${room.max} · ${room.playing ? `wave ${room.wave}` : 'waiting'}`), close);
      return li;
    }));
  }

  // ---- the code-locked homes (server/homes.mjs): a code for each, shown once, and the accounts given access
  async function loadHomes() {
    const data = await load('/api/admin/homes', 'homes', loadHomes);
    if (!data) return;
    homeRows = data.rows ?? [];
    drawHomes(data);
    loadPrivate();
  }

  // The sealed private data (server/privateData.mjs): how many files the server could open.
  async function loadPrivate() {
    const s = await load('/api/admin/private', 'homes', loadPrivate);
    if (!s) return;
    $('private-status').textContent = s.expectedKeyId && s.keyId !== s.expectedKeyId
      ? "The private data key changed: the insides can't be opened. An agent runs `node tools/private_data.mjs reseal`."
      : `Private data: ${s.opened.length} files open${s.failed.length ? `, ${s.failed.length} failed` : ''}`;
  }

  function drawHomes(data) {
    $('homes-empty').hidden = data.rows.length > 0;
    const ymd = (v) => (v ? String(v).slice(0, 10) : '');
    /** A cell with a day ('–' when none), sorting by it. */
    const dayTd = (v, extra = '') => {
      const td = sortTd(extra, ymd(v));
      if (v) td.prepend(dayEl(ymd(v)));
      else if (!extra) td.textContent = '–';
      return td;
    };
    $('homes-rows').replaceChildren(...data.rows.map((h) => {
      const tr = el('tr');
      const home = homeName(h.id);
      const state = el('td', 'state');
      const shown = !h.enabled ? 'Switched off' : h.hasCode ? 'Opens with the code' : 'Only the accounts you chose';
      state.append(el('span', `pill${h.enabled ? ' good' : ''}`, shown));
      const actions = el('td', 'acts');
      actions.append(
        btn(h.hasCode ? 'New code' : 'Make a code', async (b) => {
          if (h.hasCode && !(await ask({ title: `Make a new code for ${home}?`, text: ['The old code stops working. Everyone who used it loses access, accounts too. The accounts you gave access keep it.', 'You see the new code once.'], ok: 'Make a new code', danger: true }))) return;
          const r = await busy(b, () => call(`/api/admin/homes/${h.id}/code`, {}));
          if (!r.ok) return void (r.status && toast(`${home}: no code made. Try again.`, 'bad'));
          // Shown once in the dialog, never kept in the page.
          await ask({ title: `The code for ${home}`, text: ["Give it to whoever may go in. It isn't shown again."], secret: String(r.d.code ?? ''), ok: 'Done', cancel: null });
          loadHomes();
        }, h.hasCode ? 'btn ghost sm' : 'btn sm'),
      );
      actions.append(btn('Give access', async (b) => {
        if (!accounts.length) await loadAccounts();
        const names = accounts.filter((a) => !a.disabled && !accessOf(h, a.username)).map((a) => a.username);
        const v = await ask({
          title: `Give an account access to ${home}`,
          text: ['They go in on any device, without a code, until you withdraw it.'],
          input: { label: 'Account name', placeholder: 'Start typing a name', list: names, check: (x) => (names.includes(x.trim().toLowerCase()) ? '' : 'Pick an account from the list.') },
          ok: 'Next',
        });
        if (v === null) return;
        await giveHome(b, h, v.trim().toLowerCase());
      }, 'btn sm'));
      if (h.hasCode || h.enabled) {
        actions.append(
          btn(h.enabled ? 'Switch off' : 'Switch on', async (b) => {
            if (h.enabled && !(await ask({ title: `Switch ${home} off?`, text: ['Nobody but you goes in, the accounts you gave access neither, until you switch it on again.', 'Everyone who used the code loses that access. The access you gave comes back when you switch it on.'], ok: 'Switch off', danger: true }))) return;
            const r = await busy(b, () => call(`/api/admin/homes/${h.id}`, { enabled: !h.enabled }));
            if (r.ok) toast(`${home}: switched ${h.enabled ? 'off' : 'on'}.`);
            else if (r.status) toast(`${home}: not changed. Try again.`, 'bad');
            loadHomes();
          }),
        );
      }
      if (h.hasCode) {
        actions.append(
          btn('Expiry', async (b) => {
            const v = await ask({
              title: `Until when does ${home}'s code work?`,
              text: ['Leave it empty for no end. Changing it ends the access of everyone who used the code.'],
              input: { label: 'Works until', type: 'date', value: ymd(h.expiresAt), check: (x) => (!x || /^\d{4}-\d{2}-\d{2}$/.test(x) ? '' : 'Pick a date, or leave it empty.') },
              ok: 'Save expiry',
            });
            if (v === null) return;
            const r = await busy(b, () => call(`/api/admin/homes/${h.id}`, { expiresAt: v.trim() || null }));
            if (r.ok) toast(v ? `${home}: the code works until ${dayFmt(v, { day: 'numeric', month: 'long', year: 'numeric' })}.` : `${home}: the code has no end date.`);
            else if (r.status) toast('That is not a date the server accepts.', 'bad');
            loadHomes();
          }),
          btn('Revoke', async (b) => {
            if (!(await ask({ title: `Revoke ${home}'s code?`, text: ['The code is deleted. Everyone who used it loses access, accounts too.', 'The accounts you gave access keep it.'], ok: 'Revoke code', danger: true }))) return;
            const r = await busy(b, () => call(`/api/admin/homes/${h.id}/code`, null, 'DELETE'));
            if (r.ok) toast(`${home}: code revoked.`);
            else if (r.status) toast(`${home}: not revoked. Try again.`, 'bad');
            loadHomes();
          }, 'btn danger sm'),
        );
      }
      // The accounts that keep access (server/homes.mjs, home_grants): names as text only, each with its own remove.
      const kept = h.accounts ?? [];
      const access = el('td', 'access', kept.length ? '' : '–');
      for (const a of kept) {
        const line = el('span', 'acc');
        line.append(el('span', '', `${a.username} · ${a.by === 'admin' ? 'given by you' : 'with the code'} · ${ymd(a.at)} `), btn('Withdraw', (b) => withdrawHome(b, h, a.username)));
        access.append(line);
      }
      if (kept.length > 1) {
        access.append(btn('Withdraw all', async (b) => {
          if (!(await ask({ title: `Withdraw every account's access to ${home}?`, text: [`${count(kept.length, 'account')} can no longer go in, the ones you gave access too.`], ok: 'Withdraw all access', danger: true }))) return;
          const r = await busy(b, () => call(`/api/admin/homes/${h.id}/access`, null, 'DELETE'));
          if (r.ok) toast(`Every account's access to ${home} withdrawn.`);
          reloadAccess();
        }, 'btn danger sm'));
      }
      const opened = dayTd(h.lastUnlockAt, `${fmt(h.unlocks)}${h.lastUnlockAt ? ' · last ' : ''}`);
      const wrong = dayTd(h.lastFailAt, `${fmt(h.fails)}${h.lastFailAt ? ' · last ' : ''}`);
      // The count first, then the day of the last one.
      for (const td of [opened, wrong]) if (td.firstChild?.nodeType === 1) td.append(td.firstChild);
      const named = el('td', 'primary', home);
      if (HOME_PLACES[h.id]) named.append(el('span', 'where', HOME_PLACES[h.id]));
      tr.append(named, state, dayTd(h.setAt), dayTd(h.expiresAt), opened, wrong, access, actions);
      return tr;
    }));
  }
  // ---- feedback
  async function loadFeedback() {
    const data = await load('/api/admin/feedback', 'feedback', loadFeedback);
    if (!data) return;
    feedback = data.rows;
    drawFeedback();
  }
  const starText = (n) => (n ? '\u2605'.repeat(n) + '\u2606'.repeat(5 - n) : '\u2013');
  function drawFeedback() {
    const rated = feedback.filter((f) => f.stars);
    const week = Date.now() - 7 * 86400_000;
    const avg = rated.length ? rated.reduce((a, f) => a + f.stars, 0) / rated.length : 0;
    const kpis = [
      ['Average rating', rated.length ? `${avg.toFixed(1)} \u2605` : '\u2013'],
      ['Ratings', fmt(rated.length)],
      ['Comments', fmt(feedback.filter((f) => f.comment).length)],
      ['Last 7 days', fmt(feedback.filter((f) => Date.parse(String(f.time).replace(' ', 'T')) >= week).length)],
    ];
    $('fb-kpis').replaceChildren(...kpis.map(([label, value]) => {
      const s = el('div', 'stat');
      s.append(el('b', '', value), el('span', 'muted small', label));
      return s;
    }));
    const most = Math.max(1, ...[1, 2, 3, 4, 5].map((n) => rated.filter((f) => f.stars === n).length));
    $('fb-spread').replaceChildren(...[5, 4, 3, 2, 1].map((n) => {
      const count = rated.filter((f) => f.stars === n).length;
      const row = el('div');
      const bar = el('i');
      bar.style.width = `${(count / most) * 100}%`;
      const track = el('span');
      track.append(bar);
      row.append(el('span', '', `${n} \u2605`), track, el('span', '', String(count)));
      return row;
    }));
    drawStatus();
    const f = $('fb-filter').value;
    const q = $('fb-search').value.trim().toLowerCase();
    const shown = feedback.filter((x) => (!f || (f === 'comment' ? !!x.comment : x.stars === Number(f)))
      && (!q || [x.name, x.ip, x.comment].some((v) => String(v || '').toLowerCase().includes(q))));
    $('fb-empty').hidden = shown.length > 0;
    $('fb-empty').textContent = feedback.length ? 'No feedback matches this search or filter.' : 'No feedback yet. Players are asked after two minutes of play.';
    $('fb-rows').dataset.total = String(shown.length);
    $('fb-rows').replaceChildren(...shown.slice(0, limits['fb-rows']).map((x) => {
      const tr = el('tr');
      const name = el('td', '', x.name || 'No name');
      name.append(el('span', 'tag', x.typed ? 'alone, as typed' : 'together'));
      const del = el('button', 'btn danger sm', 'Delete');
      del.type = 'button';
      del.addEventListener('click', async () => {
        if (!(await ask({ title: 'Delete this feedback?', text: [`${x.stars ? `${x.stars} stars` : 'No stars'}${x.comment ? `, "${x.comment.slice(0, 80)}${x.comment.length > 80 ? '…' : ''}"` : ''}, from ${x.name || 'no name'}.`, 'It is deleted for good and no longer counts in the rating.'], ok: 'Delete feedback', danger: true }))) return;
        await busy(del, async () => {
          const r = await call(`/api/admin/feedback/${x.id}`, null, 'DELETE');
          if (!r.ok) return void (r.status && toast("The feedback wasn't deleted. Try again.", 'bad'));
          feedback = feedback.filter((y) => y !== x);
          drawFeedback();
          toast('Feedback deleted.');
        });
      });
      const actions = el('td', 'acts');
      actions.append(del);
      const mode = { explore: 'Explore', action: 'Action', paintball: 'Paintball' }[x.mode] ?? '';
      tr.append(timeTd(beEpoch(x.time), x.time), sortTd(starText(x.stars), x.stars ?? '', 'stars primary'), el('td', 'comment', x.comment || ''), name,
        el('td', '', x.ip || ''), el('td', '', [mode, x.lang?.toUpperCase()].filter(Boolean).join(' \u00b7 ')), actions);
      return tr;
    }));
  }
  $('fb-filter').addEventListener('change', drawFeedback);
  $('fb-search').addEventListener('input', drawFeedback);

  // ---- reports from the game (server/feedback.mjs report): a note, a picture and the game's state. Everything drawn
  // as text; a picture only from this site's own admin path, as an <img>.
  let reports = [];
  const rpPicked = new Set();
  async function loadReports() {
    const data = await load('/api/admin/feedback/reports', 'feedback', loadReports);
    if (!data) return;
    reports = data.rows;
    for (const id of [...rpPicked]) if (!reports.some((x) => x.id === id)) rpPicked.delete(id);
    drawReports();
  }
  const RP_ON = { foot: 'on foot', flying: 'flying', car: 'in a car', passenger: 'riding along', horse: 'on a horse', bike: 'on a bike', helicopter: 'in a helicopter', parachute: 'on a parachute' };
  /** The state in a few words: where, doing what, on what. */
  function rpSummary(s = {}) {
    const where = [s.place ? `${s.place}${Number.isFinite(s.placeM) ? ` (${s.placeM} m)` : ''}` : '', Number.isFinite(s.x) ? `x ${s.x} z ${s.z}` : ''].filter(Boolean).join(' · ');
    const doing = [s.mode, s.game && s.game !== 'free' ? s.game : '', RP_ON[s.on] ?? '', s.together ? 'together' : s.together === false ? 'alone' : ''].filter(Boolean).join(', ');
    const how = [s.quality, s.device, s.input, s.screenW ? `${s.screenW}×${s.screenH}` : '', s.lang?.toUpperCase(), Number.isFinite(s.frameAvg) ? `${s.frameAvg} ms avg, ${s.frameMax} worst` : ''].filter(Boolean).join(' · ');
    const world = [s.weather, s.day, ...(s.season ?? [])].filter(Boolean).join(' · ');
    return [where, doing, world, how, s.aim ? `prompt: ${s.aim}` : '', ...(s.errors ?? []).map((e) => `error: ${e}`), s.build ? `build ${s.build}` : ''].filter(Boolean);
  }
  const rpShown = () => {
    const f = $('rp-filter').value;
    const q = $('rp-search').value.trim().toLowerCase();
    return reports.filter((x) => (!f || (x.status || 'new') === f)
      && (!q || [x.name, x.ip, x.text, x.state?.place].some((v) => String(v || '').toLowerCase().includes(q))));
  };
  function drawReports() {
    const open = reports.filter((x) => (x.status || 'new') !== 'done').length;
    $('rp-count').textContent = `${count(open, 'open report')} · ${fmt(reports.length)} in all`;
    const shown = rpShown();
    $('rp-empty').hidden = shown.length > 0;
    $('rp-empty').textContent = reports.length ? 'No reports match this search or filter.' : 'No reports yet. Players send them with F1 or from the menu; the game sends one by itself when it fails.';
    $('rp-all').checked = shown.length > 0 && shown.every((x) => rpPicked.has(x.id));
    $('rp-download').textContent = rpPicked.size ? `Download ${count(rpPicked.size, 'ticked report')}` : 'Download open';
    $('rp-rows').dataset.total = String(shown.length);
    $('rp-rows').replaceChildren(...shown.slice(0, limits['rp-rows']).map((x) => {
      const tr = el('tr');
      const tick = el('input');
      tick.type = 'checkbox';
      tick.checked = rpPicked.has(x.id);
      tick.setAttribute('aria-label', `Tick report ${x.id}`);
      tick.addEventListener('change', () => {
        if (tick.checked) rpPicked.add(x.id);
        else rpPicked.delete(x.id);
        drawReports();
      });
      const pick = el('td', 'pick');
      pick.append(tick);
      const picTd = el('td', 'rp-pic');
      if (x.pic) {
        const b = el('button', 'rp-thumb');
        b.type = 'button';
        b.title = 'Open the picture at full size';
        const img = el('img');
        img.loading = 'lazy';
        img.alt = `Picture of report ${x.id}`;
        img.src = `/api/admin/feedback/reports/${Number(x.id)}/picture`;
        b.append(img);
        b.addEventListener('click', () => {
          $('rp-view-img').src = img.src;
          $('rp-view-img').alt = img.alt;
          $('rp-view').showModal();
        });
        picTd.append(b);
      } else picTd.append(el('span', 'muted', '–'));
      const note = el('td', 'comment', x.text || '');
      note.append(el('span', 'tag', { typed: 'typed', spoken: 'spoken', both: 'spoken and typed', auto: 'automatic' }[x.how] ?? ''));
      const game = el('td', 'rp-state');
      for (const line of rpSummary(x.state)) game.append(el('span', 'tag', line));
      const name = el('td', '', x.name || 'No name');
      name.append(el('span', 'tag', x.how === 'auto' ? 'sent by the game, no name or address kept' : x.typed ? 'alone, as typed' : 'session'), el('span', 'tag', x.ip || ''));
      const done = (x.status || 'new') === 'done';
      const status = sortTd(done ? 'Done' : 'New', done ? 1 : 0, done ? 'muted' : 'primary');
      const toggle = el('button', 'btn ghost sm', done ? 'Open again' : 'Mark done');
      toggle.type = 'button';
      toggle.addEventListener('click', () => busy(toggle, async () => {
        const r = await call(`/api/admin/feedback/reports/${Number(x.id)}`, { status: done ? 'new' : 'done' });
        if (!r.ok) return void (r.status && toast("The report wasn't changed. Try again.", 'bad'));
        x.status = done ? 'new' : 'done';
        drawReports();
      }));
      const del = el('button', 'btn danger sm', 'Delete');
      del.type = 'button';
      del.addEventListener('click', async () => {
        if (!(await ask({ title: 'Delete this report?', text: [`"${(x.text || 'No note').slice(0, 80)}${(x.text || '').length > 80 ? '…' : ''}", from ${x.name || 'no name'}.`, 'The note and its picture are deleted for good.'], ok: 'Delete report', danger: true }))) return;
        await busy(del, async () => {
          const r = await call(`/api/admin/feedback/reports/${Number(x.id)}`, null, 'DELETE');
          if (!r.ok) return void (r.status && toast("The report wasn't deleted. Try again.", 'bad'));
          reports = reports.filter((y) => y !== x);
          rpPicked.delete(x.id);
          drawReports();
          toast('Report deleted.');
        });
      });
      const actions = el('td', 'acts');
      actions.append(toggle, del);
      tr.append(pick, timeTd(beEpoch(x.time), x.time), picTd, note, game, name, status, actions);
      return tr;
    }));
  }
  $('rp-filter').addEventListener('change', drawReports);
  $('rp-search').addEventListener('input', drawReports);
  $('rp-all').addEventListener('change', () => {
    for (const x of rpShown()) {
      if ($('rp-all').checked) rpPicked.add(x.id);
      else rpPicked.delete(x.id);
    }
    drawReports();
  });
  $('rp-view').addEventListener('close', () => $('rp-view-img').removeAttribute('src'));
  // One JSON file of the ticked reports (or the open ones, the oldest first), pictures inside, for
  // tools/dev/feedback-unpack.mjs. Made in this page from the answer: nothing is opened, only saved.
  $('rp-download').addEventListener('click', () => busy($('rp-download'), async () => {
    const ids = [...rpPicked];
    const r = await post('/api/admin/feedback/reports/download', ids.length ? { ids } : {}).catch(() => null);
    if (!r?.ok) return void toast("The download didn't work. Try again.", 'bad');
    const data = await r.json();
    if (!data.reports?.length) return void toast('There are no open reports to download.', 'info');
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `brieltje-reports-${beToday()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    toast(`${count(data.reports.length, 'report')} downloaded.${data.more ? ' There are more open: mark these done, then download again.' : ''}`);
  }));

  async function loadLog() {
    const data = await load('/api/admin/audit?limit=1000', 'logins', loadLog);
    if (!data) return;
    log = data.log;
    drawLog();
  }
  function drawLog() {
    const week = Date.now() - 7 * 86400_000;
    const recent = log.filter((e) => Date.parse(String(e.time).replace(' ', 'T')) >= week);
    const kind = (e) => EVENTS[e.event]?.[2] ?? '';
    const kpis = [
      ['Logins and joins, 7 days', recent.filter((e) => kind(e) === 'in').length],
      ['Failed attempts, 7 days', recent.filter((e) => kind(e) === 'failed').length],
      ['Different addresses, 7 days', new Set(recent.map((e) => e.ip).filter(Boolean)).size],
    ];
    $('login-kpis').replaceChildren(...kpis.map(([label, value]) => {
      const s = el('div', 'stat');
      s.append(el('b', '', fmt(value)), el('span', 'muted small', label));
      return s;
    }));
    const f = $('log-filter').value;
    const q = $('log-search').value.trim().toLowerCase();
    const shown = log.filter((e) => (!f || kind(e) === f) && (!q || [e.username, e.ip, e.detail].some((v) => String(v || '').toLowerCase().includes(q))));
    $('log').dataset.total = String(shown.length);
    $('log').replaceChildren(...shown.slice(0, limits.log).map((e) => {
      const [label, tone] = EVENTS[e.event] ?? [e.event, ''];
      const tr = el('tr');
      const what = el('td', 'primary');
      what.append(el('span', `ev${tone ? ` ${tone}` : ''}`, label));
      tr.append(timeTd(beEpoch(e.time), e.time), what, el('td', '', e.username || ''), el('td', '', e.ip || ''), el('td', '', e.detail || ''));
      return tr;
    }));
  }
  $('log-filter').addEventListener('change', drawLog);
  $('log-search').addEventListener('input', drawLog);

  // ---- in and out
  $('login-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('login-err').hidden = true;
    // With two-step login on, the right password asks for the code: the password stays in its field until then.
    const code = $('code-box').hidden ? undefined : $('code').value.trim();
    const r = await busy($('login-btn'), () => post('/api/login', { username: $('user').value.trim(), password: $('pass').value, ...(code ? { code } : {}) }).catch(() => null));
    if (r?.ok) {
      $('pass').value = $('code').value = '';
      $('code-box').hidden = true;
      const me = await r.json();
      if (me.role === 'admin') return start();
      $('login-err').textContent = 'This account is not the admin.';
    } else {
      const d = r ? await r.json().catch(() => ({})) : {};
      $('code').value = '';
      if (d.code === 'mfaNeeded' || d.code === 'wrongCode') {
        $('code-box').hidden = false;
        $('code').focus();
        if (d.code === 'mfaNeeded') {
          $('login-err').hidden = true;
          return;
        }
      } else {
        $('pass').value = '';
        $('code-box').hidden = true;
      }
      $('login-err').textContent = d.error || 'Logging in failed.';
    }
    $('login-err').hidden = false;
  });
  $('logout').addEventListener('click', async () => {
    live?.close();
    live = null;
    await busy($('logout'), () => post('/api/admin/logout', {}).catch(() => null));
    entries = [];
    log = [];
    feedback = [];
    reports = [];
    rpPicked.clear();
    night = { event: null, entries: [] };
    nightOpen(false);
    start();
  });
  start();
})();
