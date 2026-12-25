// The game night's date, hour and place for the words of a film, read from the sign-up page each time: a film made later never
// tells an old hour. The page and the server's own start (web/server/gamenight.mjs) have to say the same.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const WEB = new URL('../../../web/', import.meta.url), read = (p) => readFileSync(fileURLToPath(new URL(p, WEB)), 'utf8');
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

/** { date: 'Zaterdag 20 februari 2027', hour: 'Vanaf 17:00', place: 'Veerleheem, Smetlede' } */
export function facts(page = read('public/inschrijven/index.html'), server = read('server/gamenight.mjs')) {
  const said = /name="description" content="([A-Z][a-z]+) (\d+) ([a-z]+) (\d{4}) in het (\S+) in (\S+?)\./.exec(page);
  const hour = /class="gn-time">[\s\S]*?<\/svg>([\s\S]*?)<\/p>/.exec(page)?.[1].replace(/<[^>]+>/g, '').trim();
  const own = /DEFAULTS = \{ place: '([^']+)', date: '([\d-]+)', doors: '([\d:]+)'/.exec(server);
  if (!said || !hour || !own) throw new Error('the date, the place or the hour is not where it was on the sign-up page: look at facts.mjs');
  const [, day, d, month, y, place, village] = said, date = `${y}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
  if (date !== own[2] || !hour.includes(own[3]) || !own[1].startsWith(`${place} ${village}`)) throw new Error(`the sign-up page says ${date}, ${hour}, ${place} ${village}; the server ${own.slice(1).join(', ')}`);
  return { date: `${day} ${d} ${month} ${y}`, hour, place: `${place}, ${village}` };
}
