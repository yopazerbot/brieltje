// The game night's emails (server/gamenight.mjs sends them through server/mailer.mjs), in Dutch only
// as the sign-up page. Every value from a sign-up or from the admin goes into the HTML
// escaped; the plain text part carries the same words.
//
// Kinds: confirmed (your place is confirmed), promoted (a place came free: confirmed after all, Yoshi:
// "ze 3 dagen voor het evenement een melding krijgen indien er plekken vrijkomen"), waitlist, declined,
// remind (three days before: are you still coming?).

export const PARTNER = 'Gezinsbond Smetlede-Impe-Papegem'; // Yoshi, 8 Dec 2026: the branch's full name, as on its logo

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The look of every game night mail (Yoshi, 8 Dec 2026: "alle mails moeten mooi gestylt zijn", in the
// site's style): night blue, the title in a yellow pill, yellow buttons. Tables and inline styles only, as
// mail programs want; no pictures, since many programs block them and the site only answers Belgian visitors.
const C = { night: '#0d1430', card: '#18214a', top: '#3a2468', sun: '#f7b928', ink: '#0d1430', chalk: '#fbf6ea', soft: '#c3c9e2', sky: '#38c6f4', line: '#2c3768' };
const FONT = "font-family:'Trebuchet MS',Arial,Helvetica,sans-serif";

/** Rows of [label, value] as a small table: the night's facts. */
export const factsHtml = (rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;background:${C.night};border:1px solid ${C.line};border-radius:14px">${rows
  .map(([k, v], i) => `<tr><td style="padding:10px 14px;${i ? `border-top:1px solid ${C.line};` : ''}color:${C.sun};font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:10px 14px 10px 0;${i ? `border-top:1px solid ${C.line};` : ''}color:${C.chalk};font-size:15px;font-weight:bold">${esc(v)}</td></tr>`)
  .join('')}</table>`;

/** A note with a coloured edge: yellow for "mind this", blue for "good to know". */
export const noteHtml = (html, color = C.sun) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td style="padding:12px 16px;background:#1f2a52;border-left:4px solid ${color};border-radius:0 12px 12px 0;color:${C.chalk};font-size:15px;line-height:1.5">${html}</td></tr></table>`;

// Buttons: yellow for the main thing, green for "I'm coming", red for "I can't come" (Yoshi, 8 Dec 2026).
const BTN = { sun: [C.sun, '#d99a0e', C.ink], green: ['#3ccf7e', '#23995a', '#062514'], red: ['#e5484d', '#b0343a', '#ffffff'] };

/** Buttons side by side: [{ label, link, color }]. Under them the plain link, for programs that drop buttons. */
export const buttonsHtml = (buttons, link, hint = 'Werkt de knop niet? Open deze link:') => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 6px"><tr>${buttons
  .map(({ label, link: to, color = 'sun' }, i) => {
    const [bg, edge, ink] = BTN[color] ?? BTN.sun;
    return `${i ? '<td width="10" style="font-size:0;line-height:0">&nbsp;</td>' : ''}<td bgcolor="${bg}" style="background:${bg};border-radius:999px;border-bottom:4px solid ${edge}"><a href="${esc(to)}" style="display:inline-block;padding:13px 22px;color:${ink};${FONT};font-size:15px;font-weight:bold;text-decoration:none;text-transform:uppercase;letter-spacing:0.5px">${esc(label)}</a></td>`;
  })
  .join('')}</tr></table>${link ? `<p style="margin:8px 0 20px;font-size:11px;line-height:1.4;color:${C.soft};word-break:break-all">${esc(hint)} <a href="${esc(link)}" style="color:${C.soft}">${esc(link)}</a></p>` : '<div style="height:14px;line-height:14px;font-size:0">&nbsp;</div>'}`;
export const buttonHtml = (label, link) => buttonsHtml([{ label, link }], link);

export const pHtml = (html) => `<p style="margin:0 0 16px;color:${C.chalk};font-size:16px;line-height:1.55">${html}</p>`;

/**
 * The whole mail around `body` (HTML already escaped). `head`: the big line under the title. `badge`: the yellow pill
 * under BRIELTJE (the game night's, or the account mails': server/accountMail.mjs). `privacy`: the privacy policy's
 * part the footer links to; `askText`: the line above the signature, in the mail's language.
 */
export function shell({ preheader, head, body, sign, lang = 'nl', ask = true, site = '', badge = 'GAME NIGHT', privacy = 'nl-gamenight', askText = ASK }) {
  // The privacy policy and the terms, as under the pages (Yoshi, 9 Dec 2026).
  const legal = site ? `<p style="margin:10px 0 0;font-size:12px"><a href="${esc(site)}/legal/privacy.html?lang=${lang}#${esc(privacy)}" style="color:${C.soft}">Privacy</a> &middot; <a href="${esc(site)}/legal/terms.html?lang=${lang}" style="color:${C.soft}">${lang === 'en' ? 'Terms' : 'Voorwaarden'}</a></p>` : '';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(head)}</title></head>`
    + `<body style="margin:0;padding:0;background:${C.night};${FONT}">`
    + `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.night}">${esc(preheader)}</div>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.night}" style="background:${C.night}"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:${C.card};border-radius:22px;border:1px solid ${C.line}">`
    + `<tr><td align="center" bgcolor="${C.top}" style="padding:28px 24px 22px;background:${C.top};background-image:linear-gradient(180deg,${C.top},${C.card});border-radius:22px 22px 0 0">`
    + `<div style="color:${C.chalk};font-size:34px;font-weight:bold;letter-spacing:3px;line-height:1">BRIELTJE</div>`
    + `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px auto 0"><tr><td bgcolor="${C.sun}" style="background:${C.sun};border-radius:12px;border-bottom:4px solid #d99a0e;padding:6px 18px;color:${C.ink};font-size:26px;font-weight:bold;letter-spacing:1px;line-height:1.1">${esc(badge)}</td></tr></table>`
    + `<div style="margin-top:18px;color:${C.sun};font-size:22px;font-weight:bold;line-height:1.25">${esc(head)}</div>`
    + `</td></tr><tr><td style="padding:22px 26px 8px">${body}</td></tr>`
    + `<tr><td style="padding:6px 26px 24px;border-top:1px solid ${C.line};color:${C.soft};font-size:13px;line-height:1.5">${ask ? `<p style="margin:14px 0 0;color:${C.chalk};font-size:14px">${esc(askText)}</p><p style="margin:6px 0 0">${sign}</p>` : `<p style="margin:14px 0 0">${sign}</p>`}${legal}</td></tr>`
    + `</table></td></tr></table></body></html>`;
}

/** 'YYYY-MM-DD' as "zaterdag 20 februari 2027", drawn at noon UTC so no time zone shifts it. */
export function longDate(d, lang) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return '';
  const [y, m, n] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, n, 12)).toLocaleDateString(lang === 'en' ? 'en-GB' : 'nl-BE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

// What each status says, in Dutch only as the page (Yoshi, 8 Dec 2026): [subject, the big line, the lead, what follows, the word in the part's row].
const STATUS = {
  confirmed: ['Je plaats op de game night is bevestigd', 'Je plaats is bevestigd!', 'Goed nieuws: je deelname aan de game night is bevestigd.', 'Kun je toch niet komen? Laat het weten met de rode knop. Dan krijgt iemand op de wachtlijst je plaats.', 'bevestigd'],
  promoted: ['Er is een plaats vrijgekomen: je komt naar de game night', 'Er is een plaats vrij: je mag komen!', 'Er is een plaats vrijgekomen. Je stond op de wachtlijst, en je deelname is nu bevestigd.', 'Kun je toch niet komen? Laat het weten met de rode knop. Dan krijgt iemand anders je plaats.', 'bevestigd, er kwam een plaats vrij'],
  waitlist: ['Je staat op de wachtlijst voor de game night', 'Je staat op de wachtlijst', 'Bedankt voor je inschrijving. Er waren meer inschrijvingen dan plaatsen, en je staat op de wachtlijst.', 'Komt er een plaats vrij, dan mailen we je, ten laatste 3 dagen voor het evenement.', 'wachtlijst'],
  declined: ['Over je inschrijving voor de game night', 'Geen plaats meer', 'Bedankt voor je inschrijving. Jammer genoeg hebben we geen plaats meer voor je.', 'We hopen je een volgende keer te zien.', 'geen plaats'],
};

/**
 * The mail about a status: one per address, for all of its parts that changed (Yoshi, 8 Dec 2026: "1 mail,
 * niet 1 per deel"). `items`: [{ part, kind }], kind one of confirmed, promoted (a place came free after
 * the waiting list), waitlist, declined. The parts may differ: each row says how its part stands.
 */
export function statusMail(e, items, night, link, site = 'https://brieltje.be') {
  const kinds = [...new Set(items.map((x) => x.kind))];
  const coming = kinds.some((k) => k !== 'declined');
  const one = kinds.length === 1 ? STATUS[kinds[0]] : null;
  const subject = one ? one[0] : 'Nieuws over je inschrijving voor de game night';
  const head = one ? one[1] : 'Nieuws over je inschrijving';
  const lead = one ? one[2] : 'Er is nieuws over je inschrijving. Hieronder zie je hoe het per deel zit.';
  const after = [...new Set(kinds.map((k) => STATUS[k][3]))];
  const yes = items.filter((x) => x.kind === 'confirmed' || x.kind === 'promoted').map((x) => x.part);
  const calendar = `${site}/api/gamenight/calendar.ics?parts=${yes.join(',')}`;
  // Confirmed: the calendar and a red "I can't come". Waiting list: a look at it. No place: nothing to press.
  const buttons = yes.length ? [{ label: 'Zet in mijn agenda', link: calendar }, { label: 'Ik kan niet komen', link: `${link}&antwoord=nee`, color: 'red' }] : coming ? [{ label: 'Bekijk je inschrijving', link }] : [];
  const state = new Map(items.map((x) => [`Deel ${x.part}`, STATUS[x.kind][4]]));
  const rows = nightRows(items.map((x) => x.part), night)
    .filter(([k]) => coming || k.startsWith('Deel'))
    .map(([k, v]) => (state.has(k) ? [k, `${v.split(' \u00b7 ')[0]} \u00b7 ${state.get(k)}`] : [k, v]));
  const lines = [`Dag ${e.firstName},`, '', lead, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', ...after, '',
    ...(yes.length ? ['Zet in je agenda:', calendar, '', 'Ik kan niet komen:', `${link}&antwoord=nee`, ''] : coming ? ['Je inschrijving bekijken of annuleren:', link, ''] : []), '', ASK, SIGN, ...legalText(siteOf(link))];
  const html = shell({
    preheader: lead,
    head,
    body: [pHtml(esc(`Dag ${e.firstName},`)), pHtml(esc(lead)), factsHtml(rows), ...after.map((a) => pHtml(esc(a))), buttons.length ? buttonsHtml(buttons, yes.length ? '' : link) : ''].join(''),
    sign: esc(SIGN),
    site: siteOf(link),
  });
  return { subject, text: lines.join('\n'), html };
}

/** The rows of a mail about one address's parts: the date, the doors, each part, the place. */
function nightRows(parts, night) {
  return [
    ['Datum', longDate(night.date, 'nl')],
    ['Onthaal', night.doors ? `Welkom vanaf ${night.doors}` : ''],
    ...parts.map((part) => {
      const p = night.parts?.[part - 1] ?? {};
      return [`Deel ${part}`, `${p.from && p.until ? `${p.from} – ${p.until} · ` : ''}${part === 1 ? 'kindvriendelijke spellen' : '16+ (met geweren)'}`];
    }),
    ['Locatie', night.place],
  ].filter(([, v]) => v);
}
const SIGN = `Brieltje, in samenwerking met ${PARTNER}`;
// Under every mail to someone who signed up (Yoshi, 9 Dec 2026). An answer goes to MAIL_REPLY_TO (server/mailer.mjs).
const ASK = 'Vragen? Antwoord gerust op deze mail.';
/** The site a mail's own link starts with, for the footer's links. */
const siteOf = (link) => { try { return new URL(link).origin; } catch { return ''; } };
const legalText = (site) => (site ? [`Privacy: ${site}/legal/privacy.html?lang=nl#nl-gamenight`, `Voorwaarden: ${site}/legal/terms.html?lang=nl`] : []);

/**
 * The mail right after signing up (Yoshi, 8 Dec 2026): it came in, it isn't confirmed yet but will be
 * soon, with another mail then; signing up means we really count on you, and three days before a short
 * mail asks you to confirm. One mail and one link for both parts. `parts`: [1], [2] or [1, 2]; Dutch only.
 */
export function receivedMail(e, parts, night, link) {
  const subject = 'We ontvingen je inschrijving voor de game night';
  const lead = 'Bedankt voor je inschrijving voor de Brieltje game night.';
  const notYet = 'Let op: je inschrijving is nog niet bevestigd. Dat doen we zo snel mogelijk, en je krijgt dan een mail.';
  const count = 'We rekenen op je: schrijf je je in, dan rekenen we er echt op dat je komt. 3 dagen voor het evenement krijg je een kort mailtje om te bevestigen dat je komt.';
  const cancel = 'Kun je toch niet komen? Annuleer dan via de knop. Zo komt je plaats vrij voor iemand anders.';
  const rows = [...nightRows(parts, night), ['Je plaats', '1 laptop of pc. Om de beurt spelen mag.']];
  const lines = [`Dag ${e.firstName},`, '', lead, '', notYet, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', count, '', cancel, '',
    'Je inschrijving bekijken of annuleren:', link, '', 'Tot binnenkort!', '', ASK, SIGN, ...legalText(siteOf(link))];
  const strong = (t) => { const [a, ...b] = t.split(': '); return `<b>${esc(a)}:</b> ${esc(b.join(': '))}`; };
  const html = shell({
    preheader: notYet,
    head: 'We ontvingen je inschrijving',
    body: [
      pHtml(esc(`Dag ${e.firstName},`)),
      pHtml(esc(lead)),
      noteHtml(strong(notYet)),
      factsHtml(rows),
      noteHtml(strong(count), C.sky),
      pHtml(esc(cancel)),
      buttonHtml('Bekijk of annuleer', link),
    ].join(''),
    sign: esc(SIGN),
    site: siteOf(link),
  });
  return { subject, text: lines.join('\n'), html };
}

/**
 * Three days before: are you still coming? One mail per address, with one button for all its parts
 * (Yoshi, 8 Dec 2026); the page behind it asks per part. Dutch only.
 */
export function remindMail(e, parts, night, link) {
  const subject = 'Kom je zeker naar de game night?';
  const lead = 'Binnenkort is het zover. Kom je? Laat het ons met \u00e9\u00e9n klik weten.';
  const after = 'Kun je niet komen? Dan krijgt iemand op de wachtlijst je plaats.';
  const rows = nightRows(parts, night);
  const yes = `${link}&antwoord=ja`;
  const no = `${link}&antwoord=nee`;
  const lines = [`Dag ${e.firstName},`, '', lead, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', 'Ik kom zeker:', yes, '', 'Ik kan niet komen:', no, '', after, '', 'Tot dan!', '', ASK, SIGN, ...legalText(siteOf(link))];
  const html = shell({
    preheader: lead,
    head: 'Kom je zeker?',
    body: [pHtml(esc(`Dag ${e.firstName},`)), pHtml(esc(lead)), factsHtml(rows), buttonsHtml([{ label: 'Ik kom zeker', link: yes, color: 'green' }, { label: 'Ik kan niet komen', link: no, color: 'red' }], ''), pHtml(esc(after))].join(''),
    sign: esc(SIGN),
    site: siteOf(link),
  });
  return { subject, text: lines.join('\n'), html };
}

/** To the organiser: a player cancelled. `e`: the entry as it was just before. */
export function cancelledNotice(e, adminLink) {
  const who = `${e.firstName} ${e.lastName}`;
  const was = { confirmed: 'bevestigd', waitlist: 'op de wachtlijst', received: 'nog niet bevestigd', declined: 'geweigerd' }[e.status] ?? e.status;
  const freed = e.status === 'confirmed';
  const subject = freed ? `Game night: een plaats kwam vrij in deel ${e.part}` : `Game night: een inschrijving voor deel ${e.part} is geannuleerd`;
  const lead = `${who} kan niet meer komen naar deel ${e.part}. De inschrijving was ${was}.`;
  const after = freed ? 'Bevestig de volgende op de wachtlijst in de admin, en verstuur de mails.' : 'Je hoeft niets te doen.';
  const html = shell({
    preheader: lead,
    head: freed ? `Een plaats kwam vrij in deel ${e.part}` : 'Een inschrijving is geannuleerd',
    body: [pHtml(esc(lead)), pHtml(esc(after)), buttonsHtml([{ label: 'Open de admin', link: adminLink }], '')].join(''),
    sign: 'Deze mail gaat alleen naar de organisator.',
    ask: false,
  });
  return { subject, text: [lead, '', after, '', adminLink].join('\n'), html };
}

/**
 * To the organiser when the bot trap caught a sign-up (13 Dec 2026): it is kept without a mail, so a real person
 * waits until the admin looks. The name is as typed, escaped; the address stays in the admin page.
 */
export function suspectNotice(e, parts, adminLink) {
  const who = `${e.firstName} ${e.lastName}`;
  const which = parts.map((n) => `deel ${n}`).join(' en ');
  const subject = 'Game night: een inschrijving om na te kijken';
  const lead = `De botval ving een inschrijving van ${who} voor ${which}. Ze is bewaard, maar kreeg nog geen mail.`;
  const after = 'Ziet ze er echt uit? Klik in de admin op "Send sign-up mail". Een bot verwijder je.';
  const html = shell({
    preheader: lead,
    head: 'Een inschrijving om na te kijken',
    body: [pHtml(esc(lead)), pHtml(esc(after)), buttonsHtml([{ label: 'Open de admin', link: adminLink }], '')].join(''),
    sign: 'Deze mail gaat alleen naar de organisator.',
    ask: false,
  });
  return { subject, text: [lead, '', after, '', adminLink].join('\n'), html };
}

/**
 * The night as an iCalendar file for the given parts: from the first part's start to the last part's end,
 * in Belgian time. '' when the date or a time is missing. Only what the page shows: date, times, place.
 */
export function calendarFile(night, parts, site) {
  const ps = parts.map((n) => night.parts?.[n - 1]).filter((p) => p?.from && p?.until);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(night.date || '') || ps.length !== parts.length || !ps.length) return '';
  const day = night.date.replaceAll('-', '');
  const t = (hm) => `${hm.replace(':', '')}00`;
  const text = (v) => String(v).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const what = parts.map((n) => `Deel ${n}: ${night.parts[n - 1].from} tot ${night.parts[n - 1].until}`).join('\n');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Brieltje//Game night//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Brussels',
    'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'END:DAYLIGHT',
    'END:VTIMEZONE',
    'BEGIN:VEVENT', `UID:gamenight-${day}-${parts.join('')}@brieltje.be`, `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Europe/Brussels:${day}T${t(ps[0].from)}`, `DTEND;TZID=Europe/Brussels:${day}T${t(ps[ps.length - 1].until)}`,
    `SUMMARY:${text('Brieltje game night')}`,
    ...(night.place ? [`LOCATION:${text(night.place)}`] : []),
    `DESCRIPTION:${text(`${night.doors ? `Welkom vanaf ${night.doors}.\n` : ''}${what}\nBreng je laptop of pc en je oplader mee.\n${site}/inschrijven/`)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  // Lines of at most 75 bytes, the rest folded onto lines that start with a space (RFC 5545).
  const fold = (l) => {
    const out = [];
    let cur = '';
    for (const ch of l) {
      if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
      cur += ch;
    }
    out.push(cur);
    return out.join('\r\n ');
  };
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/**
 * The invitation to everyone who said on the interest page that they'd like to play together and ticked "Mail me
 * zodra de ontmoeting gepland is" (Yoshi, 18 Dec 2026: "inform them that the registrations are now open ... co-
 * organized with Gezinsbond ... thank them for expressing their interest before ... they should still register ...
 * be quick because the seats are limited"). Dutch only, as the sign-up page. `name`: as typed on the interest page;
 * only its first word is used. No own link: the interest page keeps only a hash of its secret.
 */
export function inviteMail({ name }, night, site = 'https://brieltje.be') {
  const first = String(name ?? '').trim().split(/\s+/)[0] || '';
  const hello = first ? `Dag ${first},` : 'Dag,';
  const link = `${site}/inschrijven/`;
  const subject = 'De inschrijvingen voor de Brieltje game night zijn open';
  const lead = 'Een tijdje geleden liet je ons weten dat je graag eens samen Brieltje wilt spelen. Bedankt daarvoor! Het is zover: de Brieltje game night komt eraan, samen met ' + PARTNER + '.';
  const register = 'Je interesse doorgeven was nog geen inschrijving. Wil je erbij zijn? Schrijf je dan nog in op brieltje.be/inschrijven.';
  const quick = 'Wees er snel bij: het aantal plaatsen is beperkt.';
  const parts = 'Deel 1 heeft kindvriendelijke spellen, deel 2 is voor 16 jaar en ouder. Bij het inschrijven kies je deel 1, deel 2 of allebei. Echt fanatiek? Schrijf je dan gewoon in voor beide delen. Deelnemen is gratis. Breng je eigen laptop of pc mee.';
  const why = 'Je krijgt deze mail omdat je op de interessepagina van brieltje.be aanvinkte dat we je mochten mailen zodra de ontmoeting gepland was. Liever geen mails meer van ons? Antwoord dan gewoon op deze mail.';
  const rows = nightRows([1, 2], night);
  const lines = [hello, '', lead, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', register, quick, '', parts, '', 'Inschrijven:', link, '', why, '', ASK, SIGN, `Privacy: ${site}/legal/privacy.html?lang=nl#nl-interest`, `Voorwaarden: ${site}/legal/terms.html?lang=nl`];
  const html = shell({
    preheader: `${longDate(night.date, 'nl')}. Schrijf je snel in: de plaatsen zijn beperkt.`,
    head: 'De inschrijvingen zijn open!',
    body: [
      pHtml(esc(hello)), pHtml(esc(lead)), factsHtml(rows),
      noteHtml(`<b>${esc(register)}</b><br>${esc(quick)}`),
      pHtml(esc(parts)),
      buttonHtml('Schrijf je in', link),
      `<p style="margin:0 0 4px;color:#c3c9e2;font-size:13px;line-height:1.5">${esc(why)}</p>`,
    ].join(''),
    sign: esc(SIGN),
    site,
    privacy: 'nl-interest',
  });
  return { subject, text: lines.join('\n'), html };
}
