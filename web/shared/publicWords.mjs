// The words that stay out of the public repository, and the uses that stay. publicClean.test.mjs reads every tracked file
// with them; tools/dev/before_push.mjs every commit that is about to go public, its message included.
//
// Prose and code: no word of a home's inside (the rooms, the fittings) and no word that gives the source of the main house away.
// Every match on every line is checked. A match passes only when an entry of ALLOWED names its file, a short phrase of its line
// and the word, with the reason: an allowed word never hides another word on the same line. Singular "plan" and "drawing" are
// everyday words of the map and drawing code, so only "plans", "drawings" and "floor plan" are looked for.
const WORDS = [
  /keuken|kitchen|badkamer|bathroom|slaapkamer|bedroom|zithoek|living ?room|eetplaats|dining|speelruimte|playroom|nachthal|wasplaats|\binkom\b|\bberging\b|bergruimte|sanitair|zolder\w*|\battic\b|\boffice\b|\bbureau\b|jacuzzi|book ?wall|storeroom|laundry|cloakroom/gi,
  /architect|offerte|onedrive|kadast|perceel|extract_plan|compare_plans|house\.manual|extracted\.json|supplier|window maker|lighting plan|plan pdf|vector pdf|floor ?plans?\b|\bplans\b|\bdrawings\b|swing arc|reference sheet|site survey|walkthrough video|\brenders? of the house|\bquotes?\b|pymupdf|\bfitz\b/gi,
  /\bWC\b/g, // case-sensitive: `wc` is a variable name in the tools
];
const OPEN_DATA = /GRB|open data|village\.json|the survey, and the plans? |and the plans tools\/molenhoek\.py|the houses' plans|on those plans|village's plans|the plans: the/;
const SIGN_UP = /plans?\b|floor ?plans?|PDF/i;
const ALLOWED = [
  { file: /^web\/shared\/public(Words|Clean\.test)\.mjs$/, why: 'the words looked for, by name' },
  { file: /^web\/shared\/terrain\.json$/, words: /^WC$/, why: 'a base64 height grid: two letters by chance, not a word' },
  // the game's furniture catalogue: generic pieces
  { file: /^web\/shared\/furniture\.json$/, line: /"id": "(dining200|dining160|oval220|chair|officechair|bookwall|jacuzzi)"/, words: /dining|office|book ?wall|jacuzzi/i, why: 'catalogue entries: generic pieces' },
  { file: /^web\/src\/i18n\.ts$/, line: /dining200: 'Eettafel|desk: 'Bureau 140|officechair: 'Bureaustoel|desksetup: 'Bureau 180|bookwall: 'Boekenwand|kidsdesk: 'Laag bureau/, words: /dining|bureau|book ?wall|jacuzzi/i, why: 'Dutch names of catalogue pieces' },
  { file: /^web\/src\/spawn\.ts$/, line: /jacuzzi: \['bubbelbad'\]/, words: /^jacuzzi$/, why: 'a /name alias of a catalogue piece' },
  { file: /^web\/src\/world\/furnishing\.ts$/, line: /case 'bookwall'|case 'jacuzzi'|case 'dining200'|The dining chair:|\(the dining chair\)|office chair/, words: /dining|office|book ?wall|jacuzzi/i, why: 'drawing code of catalogue pieces' },
  { file: /^tools\/interior\.py$/, line: /dining chair/, words: /^dining$/i, why: 'the model of a catalogue chair' },
  { file: /^(docs\/(CODEMAP|CREDITS|DETAILS)\.md|tools\/aeron\.py|web\/src\/world\/screens\.ts)$/, line: /office chair|office screens/, words: /^office$/, why: 'the office chair model and the screens of the catalogue pieces' },
  { file: /^(DECISIONS|PROGRESS)\.md$/, line: /office chair|dining chairs?\b|dining chair's/, words: /^(office|dining)$/, why: 'catalogue pieces and their models' },
  { file: /^web\/server\.mjs$|^web\/public\/legal\/(legal\.js|privacy\.html|terms\.html)$/, line: /registered office|office/, words: /^office$/, why: 'the company\'s registered office on the legal pages' },
  { file: /^DECISIONS\.md$/, line: /the office on the east side|the office's name/, words: /^office$/, why: 'a neighbouring building on the church square' },
  { file: /^tools\/toilet\.py$/, line: /wall-hung WC/, words: /^WC$/, why: 'a model of a wall-hung toilet, built from catalogue sizes' },
  { file: /^tools\/homestreet\/houses\.py$/, line: /living room's three tall windows/, words: /living ?room/i, why: 'another house, the one in the street, not one of the three homes' },
  { file: /^tools\/town\/town\.py$/, line: /small attic or toilet window/, words: /^attic$/, why: 'a window kind of the village houses' },
  { file: /^DECISIONS\.md$/, line: /No washing line: Yoshi doesn't want laundry|with the laundry and the shadows/, words: /^laundry$/, why: 'washing in the garden, not a room' },
  // the Sparrenhof's rooms (24 Dec 2026): a public café, its inside our own design, no home's
  { file: /^(tools\/sparrenhof\w*\.py|web\/shared\/sparrenhof(\.json|Rooms\.test\.mjs)|web\/server\/sparrenhof-doors\.test\.mjs|web\/src\/world\/cafeRooms(\w*\.ts|\.test\.mjs))$/, words: /^(kitchen|dining)$/i, why: 'the rooms of a public café, our own design (tools/sparrenhof_plan.py)' },
  { file: /^web\/src\/i18n\.ts$/, line: /'Café kitchen': 'Cafékeuken'|'door to the café kitchen'/, words: /^(kitchen|keuken)$/i, why: 'the same café\'s room and its doors, in Dutch' },
  // the hall beside the school (26 Dec 2026): a public hall, its inside our own design, no home's
  { file: /^(tools\/lan_hall_(plan|rooms|things|outside)\.py|web\/shared\/lan_hall\.json|web\/src\/world\/lanHall\.ts)$/, words: /^kitchen$/i, why: 'the serving room behind the bar of the hall beside the school, our own design of a public hall' },
  { file: /^web\/src\/i18n\.ts$/, line: /'Hall kitchen': |'store door': /, words: /^(kitchen|keuken|berging)$/i, why: 'the same hall\'s rooms, in Dutch' },
  { file: /^tools\/toy_seats\.py$/, line: /"table_dining": \(/, words: /^dining$/i, why: 'a table of that café, by its name in tools/sparrenhof_things.py' },
  { file: /^(web\/src\/i18n\.ts|DECISIONS\.md|PROGRESS\.md|docs\/CODEMAP\.md)$/, line: /café kitchen|Sparrenhof/i, words: /^(kitchen|keuken|dining)$/i, why: 'the same café, in the game\'s texts and the docs' },
  // plans of open data (outlines of the land registry, church drawings of 1896)
  { file: /^(data\/[\w.]+\.json|tools\/[\w/]+\.py|tools\/town\/houses\.json|docs\/(CODEMAP|CREDITS)\.md|DECISIONS\.md|PROGRESS\.md)$/, line: OPEN_DATA, words: /^plans$/i, why: 'the outlines of the open data, called plans in the survey tools' },
  { file: /^(tools\/church\.py|DECISIONS\.md|PROGRESS\.md)$/, line: /drawings (for|of) |design drawings|1896 drawings|enlargement drawings/, words: /^drawings$/, why: 'the 1896 design drawings of the church (heritage archive)' },
  // the floor plan as the map view of a floor
  { file: /^(docs\/CODEMAP\.md|web\/src\/ui\/minimap\.ts|web\/src\/world\/houseData\.ts)$/, line: /floor plan/, words: /^floor plan$/i, why: '"floor plan" as the map view of a floor, about any building' },
  { file: /^web\/src\/ui\/minimap\.ts$/, line: /this\.plans|private plans = |join the plans/, words: /^plans$/, why: 'the minimap\'s level images' },
  { file: /^web\/src\/world\/sprites\.ts$/, line: /so the drawings look the same/, words: /^drawings$/, why: 'pictures drawn on a canvas' },
  { file: /^web\/src\/controls\/input\.ts$/, line: /'Quote'/, words: /^quote$/i, why: 'a key name' },
  { file: /^web\/src\/ownKeys\.ts$/, line: /Semicolon\|Quote\|Comma/, words: /^Quote$/, why: 'a key name' },
  // the sign-up page: neighbours may upload plans of their own home, with their consent
  { file: /^(web\/server\/(interest|store)\.mjs|web\/public\/(interested\/[\w.]+|admin\/admin\.js|legal\/(privacy|terms)\.html))$/, line: SIGN_UP, words: /^(plans|floor ?plans?)$/i, why: 'the sign-up page: neighbours\' own plans, with consent' },
  { file: /^(DECISIONS|PROGRESS)\.md$/, line: /sign-up|sign up|their home|their house|neighbours' own plans|Plans in a private|house plans 18|of a house needs|plans stay private|plans never|plans go to|deletes the plans|plans as five-minute|aren't plans|their plan|plan whose delete|its plans after|the plans (and|stay)/, words: /^plans$/i, why: 'the sign-up page: neighbours\' own plans, with consent' },
  { file: /^web\/public\/legal\/credits\.html$/, line: /Landbouwgebruikspercelen/, words: /^perceel$/i, why: 'the open data of farm land' },
];
/** Files with no words to look for, by their ending or whole name. Not every .pdf: one of those is looked at before it goes in. npz: packed arrays of numbers (tools/assets/people). */
export const KINDS = ['.png', '.jpg', '.jpeg', '.webp', '.ktx2', '.glb', '.gltf', '.hdr', '.woff', '.woff2', '.wasm', '.br', '.ico', '.enc', '.lock', '.bin', '.npz', '.mp3', '.ogg', '.wav', '.mp4', '.ivf', '.svg', 'package-lock.json', 'lan/Start local game server.pdf', 'tools/assets/fps_arms.blend'];
export const NO_TEXT = { test: (file) => KINDS.some((k) => file.endsWith(k)) };

/** The words on `line` of `file` that may not be there. */
export function wordsIn(file, line) {
  const hits = [];
  for (const re of WORDS) {
    for (const m of line.matchAll(re)) {
      if (!ALLOWED.some((a) => a.file.test(file) && (!a.line || a.line.test(line)) && (!a.words || a.words.test(m[0])))) hits.push(m[0]);
    }
  }
  return hits;
}

/** In a commit's message: the source of the main house (WORDS' second row), and the names two friends' homes carry in the game only. */
export const wordsInMessage = (text) => [...text.matchAll(WORDS[1]), ...text.matchAll(/\b(Isa|Mike|Maxim|Ilse)\b/g)].map((m) => m[0]);
