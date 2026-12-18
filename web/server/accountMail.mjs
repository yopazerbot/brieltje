// The account's emails (server/accounts.mjs sends them through server/mailer.mjs; Yoshi, 18 Dec 2026: "enable email for
// the sign up and password lost processes ... make it a great experience"), in the account's language (English or
// Dutch), in the game night mails' look (server/gamenightMail.mjs shell). Every value goes into the HTML escaped, and
// the plain text part carries the same words.
//
// Kinds: welcome (the address to confirm), confirm (again, or a new address), reset (a link for a new password, one
// per account on the address), changed (the password was changed), moved (the address was changed: to the old one),
// deleted (the account is gone), unused (the warning a month before an unused account is deleted).

import { buttonsHtml, factsHtml, noteHtml, pHtml, shell } from './gamenightMail.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SKY = '#38c6f4';

/** The words of every mail, per language. `{name}` and the like are filled in by fill(). */
const W = {
  en: {
    badge: 'YOUR ACCOUNT', ask: 'Questions? Just reply to this mail.', sign: 'Brieltje', hi: 'Hi {name},', hiAll: 'Hi,',
    hint: "Button not working? Open this link:", name: 'Name', email: 'Email', link: 'Link',
    welcomeSubject: 'Welcome to Brieltje, {name}', welcomeHead: 'Welcome, {name}!',
    welcomeLead: 'Your account is ready. You can play together with the others right away.',
    welcomeConfirm: 'One more thing: confirm your email address. Then a link for a new password always reaches you, should you ever forget yours.',
    welcomeButton: 'Confirm my email address',
    welcomeGives: 'With your account you play together and chat with the others, your Zombies runs go on the board on the church square, you can open your own Zombies room, and your name is yours.',
    welcomeNotYou: "Didn't make an account on Brieltje? Then someone typed your address by mistake. Ignore this mail, or reply and we delete the account.",
    linkWeek: 'The link works for 7 days.',
    confirmSubject: 'Confirm your email address for Brieltje', confirmHead: 'Is this your address?',
    confirmLead: 'Confirm that this is the email address of your Brieltje account {name}. Then a link for a new password always reaches you.',
    confirmNotYou: "Not you? Then ignore this mail: nothing changes until the address is confirmed.",
    resetSubject: 'Your link for a new password', resetHead: 'A new password',
    resetLead: 'Someone, hopefully you, asked for a new password for Brieltje.',
    resetLeadMany: 'Someone, hopefully you, asked for a new password for Brieltje. These accounts use this email address: choose the one you mean.',
    resetButton: 'New password for {name}', resetHour: 'The link works for 1 hour, and only once.', resetHourMany: 'Each link works for 1 hour, and only once.',
    resetNotYou: "Didn't ask for this? Then ignore this mail: your password stays as it is, and nobody gets in without this link.",
    changedSubject: 'Your Brieltje password was changed', changedHead: 'Your password was changed',
    changedLead: 'The password of your account {name} was changed on {when}.', changedAdmin: 'The admin set a new password for your account {name} on {when}.',
    changedOut: 'Every other device was logged out.', changedYou: 'Was that you? Then all is well, and you need to do nothing.',
    changedNotYou: "Wasn't you? Choose a new password straight away:", changedButton: 'Choose a new password',
    movedSubject: 'The email address of your Brieltje account was changed', movedHead: 'A new email address',
    movedLead: 'The email address of your account {name} was changed on {when}. From now on we mail {to}.',
    movedNotYou: "Wasn't you? Reply to this mail straight away, and we put it right.",
    deletedSubject: 'Your Brieltje account is deleted', deletedHead: 'Goodbye, {name}',
    deletedLead: 'Your account {name} is deleted, with your email address, your password and your scores. We keep no copy.',
    deletedLast: 'This is the last mail you get from us about it. You can always play alone as a guest, or make a new account.',
    deletedButton: 'Play Brieltje',
    unusedSubject: 'Your Brieltje account will be deleted on {date}', unusedHead: 'Still playing?',
    unusedLead: "You haven't played as {name} for almost two years. We keep no data longer than needed, so we delete accounts nobody uses after two years.",
    unusedKeep: 'Want to keep your account and your scores? Log in once before {date}.', unusedButton: 'Log in to Brieltje',
    unusedGo: 'Otherwise do nothing: on {date} your account, your email address and your scores are deleted.',
  },
  nl: {
    badge: 'JE ACCOUNT', ask: 'Vragen? Antwoord gerust op deze mail.', sign: 'Brieltje', hi: 'Dag {name},', hiAll: 'Dag,',
    hint: 'Werkt de knop niet? Open deze link:', name: 'Naam', email: 'E-mail', link: 'Link',
    welcomeSubject: 'Welkom in Brieltje, {name}', welcomeHead: 'Welkom, {name}!',
    welcomeLead: 'Je account is klaar. Je kunt meteen samen spelen met de anderen.',
    welcomeConfirm: 'Nog één ding: bevestig je e-mailadres. Dan bereikt een link voor een nieuw wachtwoord je altijd, mocht je het ooit vergeten.',
    welcomeButton: 'Bevestig mijn e-mailadres',
    welcomeGives: 'Met je account speel en chat je samen met de anderen, komen je Zombies-rondes op het scorebord op het kerkplein, kun je je eigen zombiekamer openen, en is je naam van jou.',
    welcomeNotYou: 'Geen account gemaakt op Brieltje? Dan typte iemand je adres per vergissing. Negeer deze mail, of antwoord en we verwijderen het account.',
    linkWeek: 'De link werkt 7 dagen.',
    confirmSubject: 'Bevestig je e-mailadres voor Brieltje', confirmHead: 'Is dit je adres?',
    confirmLead: 'Bevestig dat dit het e-mailadres is van je Brieltje-account {name}. Dan bereikt een link voor een nieuw wachtwoord je altijd.',
    confirmNotYou: 'Niet jij? Negeer dan deze mail: er verandert niets zolang het adres niet bevestigd is.',
    resetSubject: 'Je link voor een nieuw wachtwoord', resetHead: 'Een nieuw wachtwoord',
    resetLead: 'Iemand, hopelijk jij, vroeg een nieuw wachtwoord voor Brieltje.',
    resetLeadMany: 'Iemand, hopelijk jij, vroeg een nieuw wachtwoord voor Brieltje. Deze accounts gebruiken dit e-mailadres: kies het juiste.',
    resetButton: 'Nieuw wachtwoord voor {name}', resetHour: 'De link werkt 1 uur, en maar één keer.', resetHourMany: 'Elke link werkt 1 uur, en maar één keer.',
    resetNotYou: 'Niet gevraagd? Negeer dan deze mail: je wachtwoord blijft zoals het is, en zonder deze link komt niemand binnen.',
    changedSubject: 'Je wachtwoord voor Brieltje is gewijzigd', changedHead: 'Je wachtwoord is gewijzigd',
    changedLead: 'Het wachtwoord van je account {name} is gewijzigd op {when}.', changedAdmin: 'De beheerder gaf je account {name} een nieuw wachtwoord op {when}.',
    changedOut: 'Je bent op elk ander toestel uitgelogd.', changedYou: 'Was jij dat? Dan is alles in orde, en hoef je niets te doen.',
    changedNotYou: 'Was jij het niet? Kies meteen een nieuw wachtwoord:', changedButton: 'Kies een nieuw wachtwoord',
    movedSubject: 'Het e-mailadres van je Brieltje-account is gewijzigd', movedHead: 'Een nieuw e-mailadres',
    movedLead: 'Het e-mailadres van je account {name} is gewijzigd op {when}. Voortaan mailen we naar {to}.',
    movedNotYou: 'Was jij het niet? Antwoord dan meteen op deze mail, en we zetten het recht.',
    deletedSubject: 'Je Brieltje-account is verwijderd', deletedHead: 'Tot ziens, {name}',
    deletedLead: 'Je account {name} is verwijderd, met je e-mailadres, je wachtwoord en je scores. We houden geen kopie.',
    deletedLast: 'Dit is de laatste mail die je hierover van ons krijgt. Je kunt altijd alleen spelen als gast, of een nieuw account maken.',
    deletedButton: 'Speel Brieltje',
    unusedSubject: 'Je Brieltje-account wordt verwijderd op {date}', unusedHead: 'Speel je nog?',
    unusedLead: 'Je speelde al bijna twee jaar niet meer als {name}. We bewaren gegevens niet langer dan nodig, dus verwijderen we accounts die niemand gebruikt na twee jaar.',
    unusedKeep: 'Wil je je account en je scores houden? Log dan één keer in voor {date}.', unusedButton: 'Log in op Brieltje',
    unusedGo: 'Anders hoef je niets te doen: op {date} worden je account, je e-mailadres en je scores verwijderd.',
  },
};

export const mailLang = (l) => (l === 'en' ? 'en' : 'nl');
const fill = (s, args) => s.replace(/\{(\w+)\}/g, (m, k) => (k in args ? String(args[k]) : m));

/** A moment as "18 December 2026 at 14:05" / "18 december 2026 om 14:05", in Belgian time. */
export function when(ms, lang) {
  const d = new Date(ms);
  const loc = lang === 'en' ? 'en-GB' : 'nl-BE';
  const day = d.toLocaleDateString(loc, { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long', year: 'numeric' });
  const time = d.toLocaleTimeString(loc, { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' });
  return `${day} ${lang === 'en' ? 'at' : 'om'} ${time}`;
}
/** A day as "17 January 2027" / "17 januari 2027", in Belgian time. */
export function day(ms, lang) {
  return new Date(ms).toLocaleDateString(lang === 'en' ? 'en-GB' : 'nl-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long', year: 'numeric' });
}
/** An address shown half: "y•••@example.com", for the mail to the old address about the new one. */
export function masked(email) {
  const [user, domain] = String(email).split('@');
  return `${user.slice(0, 1)}•••@${domain ?? ''}`;
}

/**
 * One mail from its parts: `parts` is a list of { p } (a paragraph), { note, color } (a coloured note), { facts }
 * (rows of label and value), { buttons: [{ label, link }], link } (buttons, the plain link under them when `link`).
 */
function mail(lang, site, { subject, head, preheader, parts }) {
  const w = W[lang];
  const html = shell({
    preheader, head, lang, site, badge: w.badge, privacy: `${lang}-accounts`, askText: w.ask, sign: esc(w.sign),
    body: parts.map((x) => {
      if (x.p) return pHtml(esc(x.p));
      if (x.note) return noteHtml(esc(x.note), x.color);
      if (x.facts) return factsHtml(x.facts);
      if (x.buttons) return buttonsHtml(x.buttons, x.link ?? '', w.hint);
      return '';
    }).join(''),
  });
  const text = [
    ...parts.flatMap((x) => {
      if (x.p || x.note) return [x.p ?? x.note, ''];
      if (x.facts) return [...x.facts.map(([k, v]) => `${k}: ${v}`), ''];
      if (x.buttons) return [...x.buttons.flatMap((b) => [`${b.label}:`, b.link]), ''];
      return [];
    }),
    w.ask, w.sign, '', `Privacy: ${site}/legal/privacy.html?lang=${lang}#${lang}-accounts`,
  ].join('\n');
  return { subject, text, html };
}

/** Right after signing up: welcome, and the address to confirm (`link`). */
export function welcomeMail({ name, email, link, lang, site }) {
  const w = W[lang];
  return mail(lang, site, {
    subject: fill(w.welcomeSubject, { name }), head: fill(w.welcomeHead, { name }), preheader: w.welcomeLead,
    parts: [
      { p: fill(w.hi, { name }) }, { p: w.welcomeLead }, { facts: [[w.name, name], [w.email, email]] },
      { p: w.welcomeConfirm }, { buttons: [{ label: w.welcomeButton, link }], link }, { note: w.linkWeek, color: SKY },
      { p: w.welcomeGives }, { note: w.welcomeNotYou },
    ],
  });
}

/** The address to confirm again, or a new one (`link`). */
export function confirmMail({ name, link, lang, site }) {
  const w = W[lang];
  return mail(lang, site, {
    subject: w.confirmSubject, head: w.confirmHead, preheader: fill(w.confirmLead, { name }),
    parts: [{ p: fill(w.hi, { name }) }, { p: fill(w.confirmLead, { name }) }, { buttons: [{ label: w.welcomeButton, link }], link }, { note: w.linkWeek, color: SKY }, { note: w.confirmNotYou }],
  });
}

/** Links for a new password: `links` [{ name, link }], one per account on the address (one mail for them all). */
export function resetMail({ links, lang, site }) {
  const w = W[lang];
  const one = links.length === 1;
  return mail(lang, site, {
    subject: w.resetSubject, head: w.resetHead, preheader: one ? w.resetLead : w.resetLeadMany,
    parts: [
      { p: one ? fill(w.hi, { name: links[0].name }) : w.hiAll }, { p: one ? w.resetLead : w.resetLeadMany },
      ...links.map(({ name, link }) => ({ buttons: [{ label: fill(w.resetButton, { name }), link }], link })),
      { note: one ? w.resetHour : w.resetHourMany, color: SKY }, { note: w.resetNotYou },
    ],
  });
}

/** The password was changed (`admin`: by the admin), at `at`. `link`: where to ask for a new one. */
export function changedMail({ name, at, admin = false, link, lang, site }) {
  const w = W[lang];
  const lead = fill(admin ? w.changedAdmin : w.changedLead, { name, when: when(at, lang) });
  return mail(lang, site, {
    subject: w.changedSubject, head: w.changedHead, preheader: lead,
    parts: [{ p: fill(w.hi, { name }) }, { p: lead }, { p: w.changedOut }, { p: w.changedYou }, { note: w.changedNotYou }, { buttons: [{ label: w.changedButton, link }], link }],
  });
}

/** To the old address: the account's address is now `to` (shown half). */
export function movedMail({ name, to, at, lang, site }) {
  const w = W[lang];
  const lead = fill(w.movedLead, { name, when: when(at, lang), to: masked(to) });
  return mail(lang, site, { subject: w.movedSubject, head: w.movedHead, preheader: lead, parts: [{ p: fill(w.hi, { name }) }, { p: lead }, { note: w.movedNotYou }] });
}

/** The account is gone. */
export function deletedMail({ name, lang, site }) {
  const w = W[lang];
  return mail(lang, site, {
    subject: w.deletedSubject, head: fill(w.deletedHead, { name }), preheader: fill(w.deletedLead, { name }),
    parts: [{ p: fill(w.hi, { name }) }, { p: fill(w.deletedLead, { name }) }, { p: w.deletedLast }, { buttons: [{ label: w.deletedButton, link: `${site}/` }] }],
  });
}

/** A month before an unused account is deleted (on `on`). */
export function unusedMail({ name, on, lang, site }) {
  const w = W[lang];
  const date = day(on, lang);
  return mail(lang, site, {
    subject: fill(w.unusedSubject, { date }), head: w.unusedHead, preheader: fill(w.unusedKeep, { date }),
    parts: [{ p: fill(w.hi, { name }) }, { p: fill(w.unusedLead, { name }) }, { p: fill(w.unusedKeep, { date }) }, { buttons: [{ label: w.unusedButton, link: `${site}/` }] }, { note: fill(w.unusedGo, { date }) }],
  });
}
