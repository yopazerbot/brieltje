/**
 * The account card (Yoshi, 7 Nov 2026; server/accounts.mjs): logging in, making an account, and your own
 * account (a new password, deleting it). One native dialog for the start screen and the menu alike: any
 * button with `data-acct="login"`, `"signup"` or `"account"` opens it at that view. It works before the
 * world exists (src/start.ts makes it), since it is all HTTP.
 *
 * Mails (server/accounts.mjs, Yoshi, 18 Dec 2026): a link for a new password (the forgot view, by name or address),
 * the new password through the link (reset), a new address (email), and what a link from a mail did (notice). A
 * link from a mail arrives in the address's fragment (#reset=..., #confirm=..., #forgot=name): fromLink() takes it
 * out of the address bar at once, so it is not kept in the history, a bookmark or a shared screen.
 *
 * Passwords are typed into real password fields of a form, so a browser's password manager can fill and
 * keep them; they go to the server only, never into storage or the page's text. What the server says goes
 * in with textContent only.
 */
import { t, lang, onLang, type PlainKey } from '../i18n';
import { api, errorText, type Me } from '../net/client';
import { keepLogin } from './keepLogin';
import { PhonePair } from './phonePair';

type View = 'login' | 'signup' | 'account' | 'password' | 'delete' | 'phone' | 'forgot' | 'reset' | 'email' | 'notice';

const TITLES: Record<Exclude<View, 'notice'>, PlainKey> = {
  login: 'acct.titleLogin', signup: 'acct.titleSignup', account: 'acct.titleAccount', password: 'acct.titlePassword', delete: 'acct.titleDelete',
  phone: 'acct.titlePhone', forgot: 'acct.titleForgot', reset: 'acct.titleReset', email: 'acct.titleEmail',
};
const GO: Partial<Record<View, PlainKey>> = {
  login: 'acct.goLogin', signup: 'acct.goSignup', password: 'acct.goPassword', delete: 'acct.goDelete', forgot: 'acct.goForgot', reset: 'acct.goReset', email: 'acct.goEmail',
};
/** A link's token: 32 random bytes in base64url (server/accounts.mjs LINK_RE). */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
/** What the notice view says: its title, its text, and its button (which view it opens; null: it closes). */
interface Notice { title: () => string; text: () => string; button: () => string; then: View | null; act?: () => void }

export interface AccountHooks {
  /** Who plays now (null: alone). */
  me: () => Me | null;
  /** The name typed on the start screen or in the menu, to start the form with. */
  typedName: () => string;
  /** "I'm 13 or older" ticked on this device (src/start.ts). */
  ageOk: () => boolean;
  /**
   * A login or sign-up (`signup`: a welcome to say) is on its way: the returned function takes its answer,
   * and says whether it still counts (false when the player left meanwhile: src/start.ts logs it out again).
   */
  begin: (signup: boolean) => (account: Me) => boolean;
  /** The account is gone (deleted): playing alone, with this message. */
  ended: (message: () => string) => void;
}

export class AccountCard {
  private dlg = document.getElementById('acct-dlg') as HTMLDialogElement;
  private form = document.getElementById('acct-form') as HTMLFormElement;
  private name = document.getElementById('acct-name') as HTMLInputElement;
  private email = document.getElementById('acct-email-in') as HTMLInputElement;
  private pass = document.getElementById('acct-pass') as HTMLInputElement;
  private old = document.getElementById('acct-old') as HTMLInputElement;
  private pass2 = document.getElementById('acct-pass2') as HTMLInputElement;
  private who = document.getElementById('acct-who') as HTMLInputElement;
  /** The link for a new password being used, and whose it is (reset view); never stored. */
  private token = '';
  private resetName = '';
  private notice: Notice | null = null;
  /** The eyes: every password in the card shown as text (true) or hidden; hidden again whenever the view changes. */
  private reveal = false;
  private msg = document.getElementById('acct-msg')!;
  private go = document.getElementById('acct-go') as HTMLButtonElement;
  private view: View = 'login';
  /** The message under the form, as a function: drawn again in another language. */
  private note: (() => string) | null = null;
  private bad = false;
  private busy = false;
  private mine: { username: string; email: string; confirmed: boolean; created: string } | null = null;
  /** Logging in with the phone (server/pairing.mjs, src/ui/phonePair.ts): this screen's pairing while it waits. */
  private pair = new PhonePair(
    {
      qr: document.getElementById('acct-qr') as unknown as SVGSVGElement,
      url: document.getElementById('acct-pair-url')!,
      code: document.getElementById('acct-pair-code')!,
      check: document.getElementById('acct-pair-check')!,
      state: document.getElementById('acct-pair-state')!,
    },
    {
      live: () => this.view === 'phone',
      done: (username, role) => {
        const finish = this.hooks.begin(false);
        if (finish({ username, role })) this.close();
      },
    },
  );

  constructor(private hooks: AccountHooks) {
    document.querySelectorAll<HTMLButtonElement>('[data-acct]').forEach((b) => b.addEventListener('click', () => this.open(b.dataset.acct as View)));
    this.dlg.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.view as View)));
    this.dlg.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.go as View)));
    document.getElementById('acct-close')!.addEventListener('click', () => this.close());
    document.getElementById('acct-pair-new')!.addEventListener('click', () => void this.pair.start());
    document.getElementById('acct-notice-go')!.addEventListener('click', () => (this.notice?.act ? this.notice.act() : this.notice?.then ? this.show(this.notice.then) : this.close()));
    document.getElementById('acct-confirm-again')!.addEventListener('click', async () => {
      try {
        const r = await api.confirmAgain();
        if (r.already) void this.loadMine();
        else this.say(() => t('acct.confirmSent'), false);
      } catch (e) {
        this.say(errorText(e));
      }
    });
    // Every session of this account ends, here too: a screen logged in by mistake is out within a second.
    document.getElementById('acct-out-all')!.addEventListener('click', async () => {
      try {
        await api.logoutAll();
        this.close();
        this.hooks.ended(() => t('acct.outAllDone'));
      } catch (e) {
        this.say(errorText(e));
      }
    });
    this.dlg.addEventListener('close', () => this.pair.stop());
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.submit();
    });
    // Keys typed here are the card's: the game's shortcuts (the menu on Escape, walking, chat) never see them.
    for (const type of ['keydown', 'keyup'] as const) this.dlg.addEventListener(type, (e) => e.stopPropagation());
    // A click on the dimmed backdrop closes it, as the ✕ does.
    this.dlg.addEventListener('click', (e) => e.target === this.dlg && this.close());
    for (const input of [this.name, this.email, this.pass, this.pass2, this.old, this.who]) input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
    for (const input of [this.pass, this.name]) input.addEventListener('input', () => this.passTip());
    // The eye in a password field shows or hides what is typed, in every password field of the card at once.
    this.dlg.querySelectorAll<HTMLButtonElement>('[data-eye]').forEach((b) => b.addEventListener('click', () => {
      this.reveal = !this.reveal;
      this.draw();
      (b.previousElementSibling as HTMLInputElement | null)?.focus();
    }));
    onLang(() => this.draw());
  }

  /** Open at `view`: logging in or signing up when not logged in to an account, your account when you are. */
  open(view: View): void {
    const me = this.hooks.me();
    if (me?.role === 'player') view = view === 'login' || view === 'signup' || view === 'phone' || view === 'forgot' ? 'account' : view;
    else if (view === 'account' || view === 'password' || view === 'delete' || view === 'email') view = 'login';
    if (!this.name.value) this.name.value = this.hooks.typedName();
    this.show(view);
    if (!this.dlg.open) this.dlg.showModal();
    this.firstField()?.focus();
  }

  /**
   * A link from a mail in the address's fragment: #reset=TOKEN (a new password), #confirm=TOKEN (the address
   * confirmed), #forgot=NAME (from "Wasn't you?": the forgot view with the name). Taken out of the address bar
   * first. True when there was one.
   */
  fromLink(): boolean {
    const m = /^#(reset|confirm|forgot)=([^&]*)$/.exec(location.hash);
    if (!m) return false;
    history.replaceState(null, '', location.pathname + location.search);
    const [, kind, value] = m;
    if (kind === 'forgot') {
      this.who.value = /^[a-z0-9_-]{2,20}$/.test(value) ? value : '';
      this.openAt('forgot');
    } else if (!TOKEN_RE.test(value)) {
      this.noticeOld(kind === 'reset');
    } else if (kind === 'reset') {
      void this.checkReset(value);
    } else {
      // A button first: a mail scanner that opens the link (and runs its page) confirms nothing by itself.
      this.notice = { title: () => t('acct.confirmHead'), text: () => t('acct.confirmAsk'), button: () => t('acct.confirmGo'), then: null, act: () => void this.confirmLink(value) };
      this.openAt('notice');
    }
    return true;
  }

  private openAt(view: View): void {
    this.show(view);
    if (!this.dlg.open) this.dlg.showModal();
    this.firstField()?.focus();
  }

  private noticeOld(reset: boolean): void {
    this.notice = {
      title: () => t('acct.titleLinkOld'), text: () => t(reset ? 'acct.linkOldReset' : 'acct.linkOldConfirm'),
      button: () => t(reset ? 'acct.askNew' : 'acct.play'), then: reset ? 'forgot' : null,
    };
    this.openAt('notice');
  }

  private async checkReset(token: string): Promise<void> {
    this.notice = { title: () => t('acct.titleReset'), text: () => t('acct.checking'), button: () => t('acct.play'), then: null };
    this.openAt('notice');
    try {
      const r = await api.resetCheck(token);
      this.token = token;
      this.resetName = r.username;
      this.openAt('reset');
    } catch (e) {
      if ((e as { code?: unknown }).code === 'linkOld') return this.noticeOld(true);
      this.say(errorText(e));
    }
  }

  private async confirmLink(token: string): Promise<void> {
    try {
      const r = await api.confirmEmail(token);
      this.notice = { title: () => t('acct.titleConfirmed'), text: () => t('acct.confirmedText', { name: r.username }), button: () => t('acct.play'), then: null };
      this.openAt('notice');
    } catch (e) {
      if ((e as { code?: unknown }).code === 'linkOld') return this.noticeOld(false);
      this.notice = { title: () => t('acct.titleLinkOld'), text: errorText(e), button: () => t('acct.play'), then: null };
      this.openAt('notice');
    }
  }

  close(): void {
    this.pass.value = this.pass2.value = this.old.value = ''; // never left lying in the page
    this.token = '';
    this.reveal = false;
    this.pair.stop();
    if (this.dlg.open) this.dlg.close();
  }

  private show(view: View): void {
    this.view = view;
    this.note = null;
    this.bad = false;
    this.reveal = false;
    this.pass.value = this.pass2.value = this.old.value = '';
    if (view === 'account') void this.loadMine();
    if (view !== 'reset') this.token = '';
    if (view === 'email') this.email.value = '';
    if (view === 'phone') void this.pair.start();
    else this.pair.stop();
    this.draw();
    this.firstField()?.focus();
  }

  private firstField(): HTMLInputElement | null {
    if (this.view === 'login' || this.view === 'signup') return this.name.value ? (this.view === 'signup' ? this.email : this.pass) : this.name;
    if (this.view === 'password' || this.view === 'delete' || this.view === 'email') return this.old;
    if (this.view === 'forgot') return this.who;
    if (this.view === 'reset') return this.pass;
    return null;
  }

  private async loadMine(): Promise<void> {
    try {
      this.mine = await api.account();
    } catch {
      this.mine = null;
    }
    this.draw();
  }

  /** Every text and which parts show, for the view and the language. */
  /**
   * A new password under 6 (the server's hard minimum): that it needs 6. Short (under 8) or with the name in it: a word
   * under the field that it is easy to guess, only advice (Yoshi, 18 Dec 2026: recommend a strong password, enforce only 6).
   */
  private passTip(): void {
    const tip = document.getElementById('acct-pass-tip')!;
    const fresh = this.view === 'signup' || this.view === 'password' || this.view === 'reset';
    const p = this.pass.value.toLowerCase();
    const name = (this.view === 'signup' ? this.name.value : this.view === 'reset' ? this.resetName : '').trim().toLowerCase();
    const say = !fresh || !p ? null : name.length > 1 && p.includes(name) ? 'acct.passTipName' : p.length < 6 ? 'acct.passTipMin' : p.length < 8 ? 'acct.passTipShort' : null;
    tip.hidden = say === null;
    tip.textContent = say ? t(say) : '';
  }

  private draw(): void {
    const v = this.view;
    this.dlg.querySelectorAll<HTMLElement>('[data-show]').forEach((el) => (el.hidden = !el.dataset.show!.split(' ').includes(v)));
    this.dlg.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.classList.toggle('selected', b.dataset.view === v));
    document.getElementById('acct-title')!.textContent = v === 'notice' ? (this.notice?.title() ?? '') : t(TITLES[v]);
    document.getElementById('acct-notice')!.textContent = v === 'notice' ? (this.notice?.text() ?? '') : '';
    document.getElementById('acct-notice-go')!.textContent = this.notice?.button() ?? '';
    document.getElementById('acct-reset-for')!.textContent = t('acct.resetFor', { name: this.resetName });
    document.getElementById('acct-email-label')!.textContent = t(v === 'email' ? 'acct.newEmail' : 'acct.email');
    const go = GO[v];
    if (go) this.go.textContent = this.busy ? t('acct.busy') : t(go);
    this.go.classList.toggle('danger', v === 'delete');
    // The password field: the one you have (logging in), or a new one (signing up, a new password).
    document.getElementById('acct-pass-label')!.textContent = t(v === 'password' || v === 'reset' ? 'acct.newPass' : 'acct.pass');
    this.pass.autocomplete = v === 'login' ? 'current-password' : 'new-password';
    this.passTip();
    this.email.autocomplete = 'email';
    for (const input of [this.pass, this.pass2, this.old]) input.type = this.reveal ? 'text' : 'password';
    this.dlg.querySelectorAll<HTMLButtonElement>('[data-eye]').forEach((b) => {
      b.setAttribute('aria-pressed', String(this.reveal));
      b.setAttribute('aria-label', t(this.reveal ? 'acct.hidePass' : 'acct.showPass'));
    });
    const me = this.hooks.me();
    document.getElementById('acct-me')!.textContent = t('acct.me', { name: this.mine?.username ?? me?.username ?? '' });
    document.getElementById('acct-email')!.textContent = this.mine ? t('acct.emailIs', { email: this.mine.email }) : '';
    const chip = document.getElementById('acct-email-state')!;
    chip.textContent = this.mine ? t(this.mine.confirmed ? 'acct.confirmed' : 'acct.unconfirmed') : '';
    chip.classList.toggle('ok', !!this.mine?.confirmed);
    document.getElementById('acct-confirm-row')!.hidden = v !== 'account' || !this.mine || this.mine.confirmed;
    document.getElementById('acct-since')!.textContent = this.mine ? t('acct.since', { date: this.mine.created }) : '';
    this.msg.textContent = this.note?.() ?? '';
    this.msg.classList.toggle('bad', this.bad);
  }

  private say(note: (() => string) | null, bad = true, field?: HTMLInputElement): void {
    this.note = note;
    this.bad = bad;
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
    this.draw();
  }

  private async submit(): Promise<void> {
    if (this.busy) return;
    const v = this.view;
    const name = this.name.value.trim();
    // What is missing, said here before anything goes to the server.
    if ((v === 'login' || v === 'signup') && !name) return this.say(() => t('err.nameFirst'), true, this.name);
    if (v === 'signup' && !this.email.value.trim()) return this.say(() => t('err.email'), true, this.email);
    if (v === 'forgot' && !this.who.value.trim()) return this.say(() => t('srv.forgotEmpty'), true, this.who);
    if (v === 'email' && !this.email.value.trim()) return this.say(() => t('err.email'), true, this.email);
    if ((v === 'password' || v === 'delete' || v === 'email') && !this.old.value) return this.say(() => t('err.passFirst'), true, this.old);
    if (v !== 'delete' && v !== 'forgot' && v !== 'email' && !this.pass.value) return this.say(() => t('err.passFirst'), true, this.pass);
    // A new password, typed twice: the same both times, or nothing is sent.
    if ((v === 'signup' || v === 'password' || v === 'reset') && this.pass.value !== this.pass2.value) return this.say(() => t('err.passMatch'), true, this.pass2);
    if (v === 'signup' && !this.hooks.ageOk()) return this.say(() => t('err.age'));
    this.busy = true;
    this.say(null, false);
    try {
      if (v === 'login' || v === 'signup') {
        const finish = this.hooks.begin(v === 'signup');
        const account = v === 'login' ? await api.accountLogin(name, this.pass.value, keepLogin()) : await api.register(name, this.email.value.trim(), this.pass.value, lang());
        this.pass.value = this.pass2.value = '';
        if (finish(account)) this.close();
      } else if (v === 'password') {
        await api.changePassword(this.old.value, this.pass.value);
        this.show('account');
        this.say(() => t('acct.saved'), false);
      } else if (v === 'forgot') {
        const who = this.who.value.trim();
        await api.forgot(who, lang());
        this.say(() => t('acct.forgotSent', { who }), false);
      } else if (v === 'reset') {
        const finish = this.hooks.begin(false);
        const r = await api.reset(this.token, this.pass.value);
        this.token = '';
        this.name.value = r.username;
        if (r.login) {
          if (finish({ username: r.username, role: r.role })) this.close();
        } else {
          // Saved, but no session came with it (the server's sessions were full): logging in is left to the player.
          this.show('login');
          this.say(() => t('acct.resetSaved'), false);
        }
      } else if (v === 'email') {
        const email = this.email.value.trim();
        await api.changeEmail(this.old.value, email);
        this.show('account');
        this.say(() => t('acct.emailSaved', { email }), false);
      } else if (v === 'delete') {
        await api.deleteAccount(this.old.value);
        this.close();
        this.hooks.ended(() => t('acct.deleted'));
      }
    } catch (e) {
      const c = String((e as { code?: unknown }).code ?? '');
      if (v === 'reset' && c === 'linkOld') return this.noticeOld(true);
      const field = v === 'delete' || v === 'password' || v === 'email' ? this.old : this.pass;
      this.say(errorText(e), true, /password|login/i.test(c) ? field : undefined);
    } finally {
      this.busy = false;
      this.pass.value = this.pass2.value = this.old.value = '';
      this.draw();
    }
  }
}
