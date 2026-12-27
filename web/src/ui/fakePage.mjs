// A page of the site (public/…) in node, for the tests of its script: the elements of its own index.html as far as such a
// script uses them, a server that the test plays (`answer`), an event stream it speaks through, and a clock it moves.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const VOID = new Set(['input', 'meta', 'link', 'br', 'img', 'hr', 'source', 'wbr', 'col']);
const FIELDS = new Set(['input', 'select', 'textarea', 'button', 'fieldset']);

/** One element. */
class El {
  constructor(tag, page) {
    Object.assign(this, { tag, page, children: [], parent: null, attrs: {}, listeners: {}, style: { setProperty() {} }, dataset: {}, hidden: false, disabled: false, value: '', checked: false, text: '' });
  }
  get id() { return this.attrs.id ?? ''; }
  get className() { return this.attrs.class ?? ''; }
  set className(v) { this.attrs.class = v; }
  get classList() {
    const all = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const keep = (set) => { this.className = [...set].join(' '); };
    return {
      contains: (c) => all().has(c),
      add: (...cs) => keep(new Set([...all(), ...cs])),
      remove: (...cs) => keep([...all()].filter((c) => !cs.includes(c))),
      toggle: (c, on = !all().has(c)) => keep(on ? new Set([...all(), c]) : [...all()].filter((x) => x !== c)),
    };
  }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this.text = String(v); }
  get isConnected() { return !!this.parent; }
  get firstElementChild() { return this.children[0] ?? null; }
  get elements() { return this.all().filter((e) => FIELDS.has(e.tag)); }
  get tBodies() { return this.querySelectorAll('tbody'); }
  get tHead() { return this.querySelector('thead'); }
  get rows() { return this.querySelectorAll('tr'); }
  get cells() { return this.children; }
  get options() { return this.all().filter((e) => e.tag === 'option'); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  add(more, at) {
    const list = more.map((m) => (m instanceof El ? m : Object.assign(new El('#text', this.page), { text: String(m) })));
    for (const m of list) { m.remove(); m.parent = this; }
    this.children.splice(at, 0, ...list);
  }
  append(...more) { this.add(more, this.children.length); }
  appendChild(m) { this.append(m); return m; }
  prepend(...more) { this.add(more, 0); }
  replaceChildren(...more) { this.text = ''; for (const c of this.children) c.parent = null; this.children = []; this.append(...more); }
  after(...more) { this.parent.add(more, this.parent.children.indexOf(this) + 1); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  is(part) {
    const [, tag, rest] = /^([\w#-]*?)((?:[.#[:].*)?)$/.exec(part);
    if (tag && tag !== this.tag) return false;
    return (rest.match(/\[[^\]]+\]|[.#:][\w-]+/g) ?? []).every((x) => {
      if (x[0] === '.') return this.classList.contains(x.slice(1));
      if (x[0] === '#') return this.id === x.slice(1);
      if (x[0] === ':') return x === ':checked' ? this.checked : true;
      const [, k, v] = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(x);
      return k in this.attrs && (v === undefined || this.attrs[k] === v);
    });
  }
  matches(sel) {
    return sel.split(',').some((one) => {
      const parts = one.trim().split(/\s+/);
      if (!this.is(parts.pop())) return false;
      let at = this.parent;
      while (parts.length && at) { if (at.is(parts.at(-1))) parts.pop(); at = at.parent; }
      return !parts.length;
    });
  }
  closest(sel) { return this.matches(sel) ? this : this.parent?.closest(sel) ?? null; }
  querySelectorAll(sel) { return this.all().filter((e) => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener() {}
  focus() { this.page.document.activeElement = this; }
  blur() { this.page.document.activeElement = null; }
  getClientRects() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }
  /** What a person does: `type` 'click', 'submit' or 'input', on this element and what it is in. */
  async act(type, more = {}) {
    if (this.disabled) return;
    for (let e = this; e; e = e.parent) for (const fn of e.listeners[type] ?? []) await fn({ target: this, currentTarget: e, preventDefault() {}, stopPropagation() {}, ...more });
  }
}

/**
 * The page in `dir` (under public/) with its `scripts` run. `answer(path, options)` plays the server: { status, body }, or
 * null for no network; `hash` the address's.
 */
export async function openPage(dir, scripts, { answer, hash = '', storage = {} }) {
  const file = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url), 'utf8');
  const page = { asked: [], streams: [], timers: [], answer };
  const root = new El('html', page);
  const document = (page.document = Object.assign(new El('#document', page), {
    documentElement: root, activeElement: null, hidden: false, title: '',
    createElement: (tag) => new El(tag, page), createElementNS: (_, tag) => new El(tag, page), createTextNode: (s) => Object.assign(new El('#text', page), { text: s }), createDocumentFragment: () => new El('#part', page),
    getElementById: (id) => root.all().find((e) => e.id === id) ?? null,
  }));
  document.append(root);
  let at = root;
  for (const [, close, tag, attrs, text] of file(`${dir}/index.html`).replace(/<!--[\s\S]*?-->|<!doctype[^>]*>|<html[^>]*>|<\/html>|<script[\s\S]*?<\/script>/gi, '').matchAll(/<(\/?)([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    if (text !== undefined) { if (text.trim()) at.append(text.trim()); continue; }
    if (close) { while (at.tag !== tag && at.parent) at = at.parent; at = at.parent ?? root; continue; }
    const e = new El(tag, page);
    for (const [, k, v = ''] of attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) e.setAttribute(k, v);
    Object.assign(e, { hidden: 'hidden' in e.attrs, disabled: 'disabled' in e.attrs, checked: 'checked' in e.attrs, value: e.attrs.value ?? '' });
    at.append(e);
    if (!VOID.has(tag)) at = e;
  }
  document.body = root.querySelector('body');
  class EventSource {
    static CLOSED = 2;
    constructor(url) { Object.assign(this, { url, readyState: 0, on: {} }); page.streams.push(this); }
    addEventListener(type, fn) { this.on[type] = fn; }
    close() { this.readyState = 2; }
    /** The server's word on the stream; 'refuse': it doesn't take it (any more). */
    say(type, data) { return this.on[type]?.({ data: JSON.stringify(data) }); }
    refuse() { this.readyState = 2; return this.on.error?.({}); }
  }
  const store = { ...storage };
  const window = {
    document, EventSource, URLSearchParams, URL, console, performance, Intl, innerWidth: 1280, innerHeight: 800, navigator: { language: 'nl' },
    location: { hash, search: '', pathname: `/${dir}/`, host: 'game', href: `http://game/${dir}/` }, history: { replaceState() {}, pushState() {} },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {}, scrollTo() {}, MutationObserver: class { observe() {} disconnect() {} takeRecords() {} },
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn, ms = 0) => page.timers.push({ fn, ms }), clearTimeout: (n) => { if (page.timers[n - 1]) page.timers[n - 1].fn = null; },
    fetch: async (path, options = {}) => {
      page.asked.push(`${options.method ?? 'GET'} ${path}`);
      const a = page.answer(String(path), options);
      if (!a) throw new TypeError('Failed to fetch');
      const status = a.status ?? 200;
      return { status, ok: status >= 200 && status < 300, json: async () => structuredClone(a.body ?? {}) };
    },
  };
  window.window = window;
  vm.createContext(window);
  for (const s of scripts) vm.runInContext(file(s), window, { filename: s });
  page.$ = (id) => document.getElementById(id);
  /** Until everything that was asked is answered. */
  page.still = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  /** The clock goes on: what was to happen within `ms` does. */
  page.wait = async (ms) => {
    const due = page.timers.filter((t) => t.fn && t.ms <= ms);
    for (const t of due) { const { fn } = t; t.fn = null; await fn(); }
    await page.still();
  };
  await page.still();
  return page;
}
