// The game night's emails (server/gamenight.mjs sends them through server/mailer.mjs), in Dutch or
// English as the sign-up page was. Every value from a sign-up or from the admin goes into the HTML
// escaped; the plain text part carries the same words.
//
// Kinds: confirmed (your place is confirmed), promoted (a place came free: confirmed after all, Yoshi:
// "ze 3 dagen voor het evenement een melding krijgen indien er plekken vrijkomen"), waitlist, declined,
// remind (three days before: are you still coming?).

export const PARTNER = 'Gezinsbond Smetlede'; // as on the night's poster

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** 'YYYY-MM-DD' as "zaterdag 20 februari 2027", drawn at noon UTC so no time zone shifts it. */
export function longDate(d, lang) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return '';
  const [y, m, n] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, n, 12)).toLocaleDateString(lang === 'en' ? 'en-GB' : 'nl-BE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

const W = {
  nl: {
    hi: (n) => `Dag ${n},`,
    part: (p, f, u) => `deel ${p}${f && u ? ` (${f} tot ${u})` : ''}`,
    when: (d, part, place) => `Game night: ${[d, part, place].filter(Boolean).join(', ')}.`,
    doors: (t) => `Iedereen is welkom vanaf ${t}.`,
    player: 'Je reserveerde één pc. Je mag met meerdere personen om de beurt spelen, op die ene pc.',
    watcher: 'Je komt als toeschouwer.',
    link: 'Je inschrijving bekijken of annuleren:',
    bye: 'Tot dan!',
    sign: `Brieltje, in samenwerking met ${PARTNER}`,
    confirmed: ['Je plaats op de game night is bevestigd', 'Goed nieuws: je deelname aan de game night is bevestigd.', 'Kun je toch niet komen? Laat het weten via de link hieronder. Dan geven we je plaats aan iemand op de wachtlijst.'],
    promoted: ['Er is een plaats vrijgekomen: je komt naar de game night', 'Er is een plaats vrijgekomen. Je stond op de wachtlijst, en je deelname is nu bevestigd.', 'Kun je toch niet komen? Laat het weten via de link hieronder. Dan geven we je plaats aan iemand anders.'],
    waitlist: ['Je staat op de wachtlijst voor de game night', 'Bedankt voor je inschrijving. Er waren meer inschrijvingen dan plaatsen, en je staat op de wachtlijst.', 'Komen er plaatsen vrij, dan laten we je dat ten laatste 3 dagen voor het evenement weten.'],
    declined: ['Over je inschrijving voor de game night', 'Bedankt voor je inschrijving. Jammer genoeg hebben we geen plaats meer voor je.', 'We hopen je een volgende keer te zien.'],
    remind: ['Kom je zeker naar de game night?', 'Binnenkort is het zover. Kom je zeker? Laat het ons weten via de link hieronder, met "Ik kom zeker" of "Ik kan niet meer".', 'Kun je niet meer komen? Dan geven we je plaats aan iemand op de wachtlijst.'],
  },
  en: {
    hi: (n) => `Hi ${n},`,
    part: (p, f, u) => `part ${p}${f && u ? ` (${f} to ${u})` : ''}`,
    when: (d, part, place) => `Game night: ${[d, part, place].filter(Boolean).join(', ')}.`,
    doors: (t) => `Everyone is welcome from ${t}.`,
    player: 'You booked one PC. Several of you may take turns playing, on that one PC.',
    watcher: "You're coming as a spectator.",
    link: 'See or cancel your registration:',
    bye: 'See you there!',
    sign: `Brieltje, together with ${PARTNER}`,
    confirmed: ['Your place at the game night is confirmed', 'Good news: your place at the game night is confirmed.', "Can't make it after all? Let us know through the link below. Then we give your place to someone on the waiting list."],
    promoted: ['A place came free: you are coming to the game night', 'A place came free. You were on the waiting list, and your place is now confirmed.', "Can't make it after all? Let us know through the link below. Then we give your place to someone else."],
    waitlist: ["You're on the waiting list for the game night", 'Thank you for signing up. There were more registrations than places, and you are on the waiting list.', "If places come free, we'll let you know at the latest 3 days before the event."],
    declined: ['About your registration for the game night', "Thank you for signing up. Sadly we don't have a place for you.", 'We hope to see you another time.'],
    remind: ['Are you still coming to the game night?', 'It\'s nearly time. Are you still coming? Let us know through the link below, with "I\'m coming" or "I can\'t come".', "Can't come any more? Then we give your place to someone on the waiting list."],
  },
};

/** One mail: { subject, text, html }. `e`: the sign-up; `night`: the event's details; `link`: its own link. */
export function gamenightMail(kind, e, night, link) {
  const w = W[e.lang === 'en' ? 'en' : 'nl'];
  const [subject, lead, after] = w[kind];
  const p = night.parts?.[e.part - 1] ?? {};
  const when = w.when(longDate(night.date, e.lang), w.part(e.part, p.from, p.until), night.place);
  const role = e.role === 'watcher' ? w.watcher : w.player;
  const showWhen = kind !== 'declined';
  const lines = [w.hi(e.firstName), '', lead, ...(showWhen ? ['', when, ...(night.doors ? [w.doors(night.doors)] : []), ...(kind !== 'waitlist' ? [role] : [])] : []), '', after, '', w.link, link, '', w.bye, w.sign];
  const p_ = (s) => `<p style="margin:0 0 14px">${s}</p>`;
  const html = [
    '<!doctype html><html><body style="margin:0;padding:24px;background:#f4f1ea;font:16px/1.5 Arial,Helvetica,sans-serif;color:#1d2433">',
    '<div style="max-width:560px;margin:0 auto;padding:24px;background:#ffffff;border-radius:12px">',
    p_(esc(w.hi(e.firstName))),
    p_(esc(lead)),
    showWhen ? p_(`<b>${esc(when)}</b>${night.doors ? `<br>${esc(w.doors(night.doors))}` : ''}${kind !== 'waitlist' ? `<br>${esc(role)}` : ''}`) : '',
    p_(esc(after)),
    p_(`${esc(w.link)}<br><a href="${esc(link)}" style="color:#2554c7">${esc(link)}</a>`),
    p_(`${esc(w.bye)}<br>${esc(w.sign)}`),
    '</div></body></html>',
  ].join('');
  return { subject, text: lines.join('\n'), html };
}
