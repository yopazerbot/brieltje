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

/** A yellow button to a link; the link as text under it too, for programs that drop buttons. */
export const buttonHtml = (label, link, hint = 'Werkt de knop niet? Open deze link:') => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 6px"><tr><td bgcolor="${C.sun}" style="background:${C.sun};border-radius:999px;border-bottom:4px solid #d99a0e"><a href="${esc(link)}" style="display:inline-block;padding:13px 26px;color:${C.ink};${FONT};font-size:16px;font-weight:bold;text-decoration:none;text-transform:uppercase;letter-spacing:0.5px">${esc(label)}</a></td></tr></table><p style="margin:8px 0 20px;font-size:11px;line-height:1.4;color:${C.soft};word-break:break-all">${esc(hint)} <a href="${esc(link)}" style="color:${C.soft}">${esc(link)}</a></p>`;

export const pHtml = (html) => `<p style="margin:0 0 16px;color:${C.chalk};font-size:16px;line-height:1.55">${html}</p>`;

/** The whole mail around `body` (HTML already escaped). `head`: the big line under the title. */
export function shell({ preheader, head, body, sign, lang = 'nl' }) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(head)}</title></head>`
    + `<body style="margin:0;padding:0;background:${C.night};${FONT}">`
    + `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.night}">${esc(preheader)}</div>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.night}" style="background:${C.night}"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:${C.card};border-radius:22px;border:1px solid ${C.line}">`
    + `<tr><td align="center" bgcolor="${C.top}" style="padding:28px 24px 22px;background:${C.top};background-image:linear-gradient(180deg,${C.top},${C.card});border-radius:22px 22px 0 0">`
    + `<div style="color:${C.chalk};font-size:34px;font-weight:bold;letter-spacing:3px;line-height:1">BRIELTJE</div>`
    + `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px auto 0"><tr><td bgcolor="${C.sun}" style="background:${C.sun};border-radius:12px;border-bottom:4px solid #d99a0e;padding:6px 18px;color:${C.ink};font-size:26px;font-weight:bold;letter-spacing:1px;line-height:1.1">GAME NIGHT</td></tr></table>`
    + `<div style="margin-top:18px;color:${C.sun};font-size:22px;font-weight:bold;line-height:1.25">${esc(head)}</div>`
    + `</td></tr><tr><td style="padding:22px 26px 8px">${body}</td></tr>`
    + `<tr><td style="padding:6px 26px 24px;border-top:1px solid ${C.line};color:${C.soft};font-size:13px;line-height:1.5"><p style="margin:14px 0 0">${sign}</p></td></tr>`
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
  confirmed: ['Je plaats op de game night is bevestigd', 'Je plaats is bevestigd!', 'Goed nieuws: je deelname aan de game night is bevestigd.', 'Kun je toch niet komen? Laat het weten via de knop. Dan geven we je plaats aan iemand op de wachtlijst.', 'bevestigd'],
  promoted: ['Er is een plaats vrijgekomen: je komt naar de game night', 'Er is een plaats vrij: je mag komen!', 'Er is een plaats vrijgekomen. Je stond op de wachtlijst, en je deelname is nu bevestigd.', 'Kun je toch niet komen? Laat het weten via de knop. Dan geven we je plaats aan iemand anders.', 'bevestigd, er kwam een plaats vrij'],
  waitlist: ['Je staat op de wachtlijst voor de game night', 'Je staat op de wachtlijst', 'Bedankt voor je inschrijving. Er waren meer inschrijvingen dan plaatsen, en je staat op de wachtlijst.', 'Komen er plaatsen vrij, dan laten we je dat ten laatste 3 dagen voor het evenement weten.', 'wachtlijst'],
  declined: ['Over je inschrijving voor de game night', 'Geen plaats meer', 'Bedankt voor je inschrijving. Jammer genoeg hebben we geen plaats meer voor je.', 'We hopen je een volgende keer te zien.', 'geen plaats'],
};

/**
 * The mail about a status: one per address, for all of its parts that changed (Yoshi, 8 Dec 2026: "1 mail,
 * niet 1 per deel"). `items`: [{ part, kind }], kind one of confirmed, promoted (a place came free after
 * the waiting list), waitlist, declined. The parts may differ: each row says how its part stands.
 */
export function statusMail(e, items, night, link) {
  const kinds = [...new Set(items.map((x) => x.kind))];
  const one = kinds.length === 1 ? STATUS[kinds[0]] : null;
  const subject = one ? one[0] : 'Nieuws over je inschrijving voor de game night';
  const head = one ? one[1] : 'Nieuws over je inschrijving';
  const lead = one ? one[2] : 'Er is nieuws over je inschrijving. Hieronder zie je hoe het per deel zit.';
  const after = kinds.map((k) => STATUS[k][3]);
  const state = new Map(items.map((x) => [`Deel ${x.part}`, STATUS[x.kind][4]]));
  const coming = kinds.some((k) => k !== 'declined');
  const rows = nightRows(items.map((x) => x.part), night)
    .filter(([k]) => coming || k.startsWith('Deel'))
    .map(([k, v]) => (state.has(k) ? [k, `${v.split(' \u00b7 ')[0]} \u00b7 ${state.get(k)}`] : [k, v]));
  const lines = [`Dag ${e.firstName},`, '', lead, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', ...after, '', 'Je inschrijving bekijken of annuleren:', link, '', SIGN];
  const html = shell({
    preheader: lead,
    head,
    body: [pHtml(esc(`Dag ${e.firstName},`)), pHtml(esc(lead)), factsHtml(rows), ...after.map((a) => pHtml(esc(a))), buttonHtml('Bekijk of annuleer', link)].join(''),
    sign: esc(SIGN),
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
      return [`Deel ${part}`, `${p.from && p.until ? `${p.from} – ${p.until} · ` : ''}${part === 1 ? 'kindvriendelijke spellen' : 'eerder voor volwassenen'}`];
    }),
    ['Locatie', night.place],
  ].filter(([, v]) => v);
}
const SIGN = `Brieltje, in samenwerking met ${PARTNER}`;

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
    'Je inschrijving bekijken of annuleren:', link, '', 'Tot binnenkort!', SIGN];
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
  });
  return { subject, text: lines.join('\n'), html };
}

/**
 * Three days before: are you still coming? One mail per address, with one button for all its parts
 * (Yoshi, 8 Dec 2026); the page behind it asks per part. Dutch only.
 */
export function remindMail(e, parts, night, link) {
  const subject = 'Kom je zeker naar de game night?';
  const lead = 'Binnenkort is het zover. Laat ons met de knop weten of je komt.';
  const after = 'Kun je niet meer komen? Dan geven we je plaats aan iemand op de wachtlijst.';
  const rows = nightRows(parts, night);
  const lines = [`Dag ${e.firstName},`, '', lead, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', after, '', 'Laat het weten:', link, '', 'Tot dan!', SIGN];
  const html = shell({
    preheader: lead,
    head: 'Kom je zeker?',
    body: [pHtml(esc(`Dag ${e.firstName},`)), pHtml(esc(lead)), factsHtml(rows), pHtml(esc(after)), buttonHtml('Ik laat het weten', link)].join(''),
    sign: esc(SIGN),
  });
  return { subject, text: lines.join('\n'), html };
}
