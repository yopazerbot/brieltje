// The slideshow of pictures from the game behind the start screen and the site's other pages, taken in the
// game itself (tools/dev/stills.mjs, all of them again with one command). Some fit part of the year only
// (`when` below): nobody sees a Christmas tree in March or a green wood in January. Any element with
// data-slides becomes one; class "bg" fills the window behind the page, class "hero" is a band at
// the top. Back, pause and next buttons and a dot per slide go into the element, or into
// [data-slides-controls] when the page has one (a footer, so they never cover the page on a phone).
// A slide shows for 7 seconds and fades into the next. It doesn't change by itself while the page is
// hidden, while the slideshow isn't shown (the game has started), or for people who asked their
// system for less motion; the buttons always work. Captions follow the page's language
// (<html lang>, also when it changes).
(() => {
  /**
   * `focus`: what stays in view where the screen is narrower than the picture. `when` it fits, else all year:
   *   market     the Christmas market on the church square: first Sunday of Advent up to and with 4 January
   *   christmas  the tree and the lights: up to and with 6 January (both as shared/calendar.mjs and season.ts have it)
   *   plain      the rest of the year: no tree, no lights
   *   winter     bare trees; quiet: the same, but not while Christmas is on
   *   green      leaves on the trees
   */
  const ALL = [
    { src: '/start/christmas-square', focus: '72% 50%', when: 'christmas', nl: 'De kerstboom op het kerkplein', en: 'The Christmas tree on the church square' },
    { src: '/start/square-dusk', focus: '68% 50%', when: 'quiet', nl: 'Het kerkplein na de regen', en: 'The church square after the rain' },
    { src: '/start/christmas-dusk', focus: '72% 50%', when: 'christmas', nl: 'Het kerkplein na de regen', en: 'The church square after the rain' },
    { src: '/start/market-night', focus: '80% 50%', when: 'market', nl: 'Een avond op de kerstmarkt', en: 'An evening at the Christmas market' },
    { src: '/start/heli-church', focus: '75% 45%', when: 'winter', nl: 'Met de helikopter boven de kerk', en: 'By helicopter over the church' },
    { src: '/start/christmas-church', focus: '66% 50%', when: 'christmas', nl: 'Kerstmis in de kerk', en: 'Christmas in the church' },
    { src: '/start/church', focus: '66% 50%', when: 'plain', nl: 'Binnen in de kerk', en: 'Inside the church' },
    { src: '/start/cafe', focus: '74% 50%', nl: 'Binnen in café Onder den Toren', en: 'Inside café Onder den Toren' },
    { src: '/start/parachute', focus: '68% 45%', when: 'winter', nl: 'Met de parachute boven Smetlede', en: 'By parachute over Smetlede' },
    { src: '/start/christmas-roofs', focus: '66% 50%', when: 'christmas', nl: 'Over de touwbrug, hoog boven het plein', en: 'Over the rope bridge, high above the square' },
    { src: '/start/roofs', focus: '66% 50%', when: 'quiet', nl: 'Over de touwbrug, hoog boven het plein', en: 'Over the rope bridge, high above the square' },
    { src: '/start/street-night', focus: '78% 50%', when: 'christmas', nl: 'Kerstlichtjes in de regen', en: 'Christmas lights in the rain' },
    { src: '/start/spirit', focus: '76% 50%', when: 'winter', nl: 'De Beekgeest tussen de bomen', en: 'The Brook Spirit among the trees' },
    { src: '/start/town', focus: '68% 50%', when: 'quiet', nl: 'Smetlede in het avondlicht', en: 'Smetlede in the evening light' },
    { src: '/start/party', focus: '64% 50%', nl: 'Feest in de zaal van café Sparrenhof', en: 'A party in the hall of café Sparrenhof' },
    { src: '/start/street-rain', focus: '66% 50%', when: 'quiet', nl: 'Molenhoek in de regen', en: 'Molenhoek in the rain' },
    { src: '/start/sparrenhof-dusk', focus: '66% 50%', when: 'winter', nl: 'Café Sparrenhof in de schemering', en: 'Café Sparrenhof at dusk' },
    { src: '/start/horse', focus: '70% 50%', when: 'quiet', nl: 'Te paard door het bos', en: 'On horseback through the wood' },
    { src: '/start/christmas-tower', focus: '64% 50%', when: 'christmas', nl: 'Het kerkplein vanaf de toren', en: 'The church square from the tower' },
    { src: '/start/town-night', focus: '70% 50%', when: 'christmas', nl: 'Smetlede bij nacht', en: 'Smetlede at night' },
    { src: '/start/school', focus: '68% 50%', when: 'winter', nl: 'Smetlede: de speelplaats van de school', en: "Smetlede: the school's playground" },
    { src: '/start/house', focus: '62% 50%', when: 'quiet', nl: 'Het nieuwe huis', en: 'The new house' },
  ];
  /** Today in Brussels, where the game's calendar is kept: the year, and the month and day as one number (1225). */
  function today() {
    const now = new Date();
    try {
      const [y, m, d] = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' }).split('-').map(Number);
      if (y && m && d) return [y, m * 100 + d];
    } catch {
      // no time zones here: the computer's own day
    }
    return [now.getFullYear(), (now.getMonth() + 1) * 100 + now.getDate()];
  }
  const [year, date] = today();
  // The first Sunday of Advent, counted in December's days: nought is 30 November.
  const sunday = 3 - new Date(Date.UTC(year, 11, 24)).getUTCDay();
  const advent = sunday > 0 ? 1200 + sunday : 1130 + sunday;
  const christmas = date >= advent || date <= 106;
  const winter = date >= 1110 || date < 420;
  const FITS = { market: date >= advent || date <= 104, christmas, plain: !christmas, winter, quiet: winter && !christmas, green: !winter };
  const SLIDES = ALL.filter((s) => !s.when || FITS[s.when]);
  const WORDS = {
    nl: { prev: 'Vorige', next: 'Volgende', pause: 'Pauzeren', play: 'Afspelen', go: 'Naar beeld {n}: {c}', label: 'Beelden uit het spel' },
    en: { prev: 'Previous', next: 'Next', pause: 'Pause', play: 'Play', go: 'Go to picture {n}: {c}', label: 'Pictures from the game' },
  };
  const SHOW_MS = 7000;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'nl');
  const el = (tag, cls) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  };

  for (const root of document.querySelectorAll('[data-slides]')) {
    const figures = SLIDES.map((s, i) => {
      const fig = el('figure', 'slide');
      const img = el('img');
      img.alt = '';
      img.decoding = 'async';
      img.sizes = '100vw';
      img.style.objectPosition = s.focus;
      // The first picture straight away, the others once it's there (they fade in later anyway).
      const set = `${s.src}-1280.webp 1280w, ${s.src}-2560.webp 2560w`;
      if (i === 0) {
        img.srcset = set;
        img.src = `${s.src}-1280.webp`;
      } else {
        img.dataset.srcset = set;
      }
      fig.append(img);
      root.append(fig);
      return fig;
    });
    const bar = el('div', 'slides-bar');
    const caption = el('span', 'slides-caption');
    caption.setAttribute('aria-live', 'polite');
    const prev = el('button', 'slides-btn');
    const pause = el('button', 'slides-btn');
    const next = el('button', 'slides-btn');
    for (const b of [prev, pause, next]) b.type = 'button';
    prev.textContent = '‹';
    next.textContent = '›';
    const dots = SLIDES.map((_, i) => {
      const d = el('button', 'slides-dot');
      d.type = 'button';
      d.addEventListener('click', () => show(i, true));
      return d;
    });
    const dotBox = el('span', 'slides-dots');
    dotBox.append(...dots);
    bar.append(prev, pause, next, dotBox, caption);
    (document.querySelector('[data-slides-controls]') || root).append(bar);
    root.setAttribute('role', 'region');
    root.setAttribute('aria-roledescription', 'carousel');

    let at = 0;
    let paused = still.matches;
    let timer = 0;
    const words = () => WORDS[lang()];
    function label() {
      const w = words();
      root.setAttribute('aria-label', w.label);
      prev.setAttribute('aria-label', w.prev);
      prev.title = w.prev;
      next.setAttribute('aria-label', w.next);
      next.title = w.next;
      pause.setAttribute('aria-label', paused ? w.play : w.pause);
      pause.title = paused ? w.play : w.pause;
      pause.textContent = paused ? '▶' : '❚❚';
      pause.setAttribute('aria-pressed', String(paused));
      dots.forEach((d, i) => d.setAttribute('aria-label', w.go.replace('{n}', i + 1).replace('{c}', SLIDES[i][lang()])));
      caption.textContent = SLIDES[at][lang()];
    }
    /** Load a picture before it's needed, so it never fades in half drawn. */
    function load(i) {
      const img = figures[i].firstChild;
      if (img.dataset.srcset) {
        img.srcset = img.dataset.srcset;
        delete img.dataset.srcset;
      }
    }
    function show(i, byHand = false) {
      at = (i + SLIDES.length) % SLIDES.length;
      load(at);
      if (figures[at].firstChild.complete) load((at + 1) % SLIDES.length); // else once it has (below)
      figures.forEach((f, k) => f.classList.toggle('on', k === at));
      dots.forEach((d, k) => d.setAttribute('aria-current', String(k === at)));
      label();
      if (byHand) schedule();
    }
    function schedule() {
      clearTimeout(timer);
      if (paused) return;
      timer = setTimeout(() => {
        // Only on screen and in view: the game behind the start screen needs the computer more.
        if (!document.hidden && root.getClientRects().length) show(at + 1); // getClientRects: also right for a fixed background
        schedule();
      }, SHOW_MS);
    }
    prev.addEventListener('click', () => show(at - 1, true));
    next.addEventListener('click', () => show(at + 1, true));
    pause.addEventListener('click', () => {
      paused = !paused;
      root.classList.toggle('paused', paused);
      label();
      schedule();
    });
    root.classList.toggle('paused', paused);
    new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    figures[0].firstChild.addEventListener('load', () => load(1), { once: true });
    show(0);
    schedule();
  }
})();
