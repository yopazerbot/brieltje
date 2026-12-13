// Emails through Resend's HTTP API (Yoshi, 8 Dec 2026: "ik ga de mails versturen met een mailprovider
// zijnde Resend"). No npm package: one fetch to the batch endpoint, at most 100 mails a call. Railway
// blocks outbound SMTP on its smaller tiers, an HTTPS API is not blocked.
//
// RESEND_API_KEY: the key (a Railway variable, never in the repository or a log). Without it, nothing
// is sent and the admin page says mail is not set up. MAIL_FROM: the sender, on a domain verified in
// Resend (default "Brieltje <gamenight@brieltje.be>"). MAIL_REPLY_TO: where answers go (default the
// address in the pages' footer).

const API = 'https://api.resend.com/emails/batch';
const BATCH = 100;

export class Mailer {
  constructor(env = process.env, fetchFn = globalThis.fetch) {
    this.key = String(env.RESEND_API_KEY || '');
    // A bare address gets the name in front, so a mail program shows "Brieltje" and not the address's first letter.
    const from = String(env.MAIL_FROM || 'Brieltje <gamenight@brieltje.be>').trim();
    this.from = from.includes('<') ? from : `Brieltje <${from}>`;
    this.replyTo = String(env.MAIL_REPLY_TO || 'yoshi@brieltje.be');
    this.fetch = fetchFn;
    this.pause = 300; // ms between single mails after a refused batch
  }

  get ready() {
    return this.key.length > 0;
  }

  /**
   * Sends each message ({ to, subject, text, html }) and says which went: an array of booleans in the
   * same order. A batch that fails leaves its messages unsent; the caller may try them again later.
   */
  async send(messages) {
    const sent = messages.map(() => false);
    if (!this.ready) return sent;
    for (let i = 0; i < messages.length; i += BATCH) {
      const part = messages.slice(i, i + BATCH);
      const body = part.map((m) => ({ from: this.from, to: [m.to], reply_to: this.replyTo, subject: m.subject, text: m.text, html: m.html }));
      let ok = false;
      let status = 0;
      try {
        const r = await this.fetch(API, {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(20_000),
        });
        ok = r.ok;
        status = r.status;
        // The status only: the answer may echo addresses, and the key must never reach a log.
        if (!ok) console.log(JSON.stringify({ event: 'mail_failed', status: r.status, n: part.length }));
      } catch (e) {
        console.log(JSON.stringify({ event: 'mail_failed', error: e?.name || 'error', n: part.length }));
      }
      if (ok) for (let k = 0; k < part.length; k++) sent[i + k] = true;
      // A batch is refused whole for one address the provider won't take (a typo, a dead domain: 400 or 422): then
      // each mail of it goes on its own, so the others still arrive, a little apart to stay under the provider's
      // rate. Not on an outage, a timeout or a rate limit: the batch may have gone, and a retry would send twice.
      else if (part.length > 1 && (status === 400 || status === 422)) {
        for (let k = 0; k < part.length; k++) {
          await new Promise((r) => setTimeout(r, this.pause));
          [sent[i + k]] = await this.send([part[k]]);
        }
      }
    }
    return sent;
  }
}
