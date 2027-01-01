// Lector de titulares RSS: guarda título, medio, fecha y enlace, nunca el texto completo.
import { json } from './db.mjs';

export const FEEDS = [
  ['BBC Mundo', 'es', 'https://feeds.bbci.co.uk/mundo/rss.xml'],
  ['El País', 'es', 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada'],
  ['France 24', 'es', 'https://www.france24.com/es/rss'],
  ['DW', 'es', 'https://rss.dw.com/rdf/rss-sp-all'],
  ['Infobae', 'es', 'https://www.infobae.com/arc/outboundfeeds/rss/category/america/mundo/'],
  ['Noticias ONU', 'es', 'https://news.un.org/feed/subscribe/es/news/all/rss.xml'],
  ['BBC News', 'en', 'https://feeds.bbci.co.uk/news/world/rss.xml'],
  ['Al Jazeera', 'en', 'https://www.aljazeera.com/xml/rss/all.xml'],
  ['France 24', 'en', 'https://www.france24.com/en/rss'],
  ['DW', 'en', 'https://rss.dw.com/rdf/rss-en-world'],
  ['The New York Times', 'en', 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml'],
  ['NPR', 'en', 'https://feeds.npr.org/1004/rss.xml'],
  ['UN News', 'en', 'https://news.un.org/feed/subscribe/en/news/topic/peace-and-security/feed/rss.xml'],
  ['Crisis Group', 'en', 'https://www.crisisgroup.org/rss.xml'],
  ['allAfrica', 'en', 'https://allafrica.com/tools/headlines/rdf/conflict/headlines.rdf'],
  ['SCMP', 'en', 'https://www.scmp.com/rss/91/feed'],
  ['CNA', 'en', 'https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6311'],
  ['Dawn', 'en', 'https://www.dawn.com/feeds/home'],
  ['The Hindu', 'en', 'https://www.thehindu.com/news/international/feeder/default.rss'],
  ['Kyiv Independent', 'en', 'https://kyivindependent.com/news-archive/rss/'],
  ['Meduza', 'en', 'https://meduza.io/rss/en/all'],
  ['Anadolu (estatal)', 'en', 'https://www.aa.com.tr/en/rss/default?cat=world'],
  ['TASS (estatal)', 'en', 'https://tass.com/rss/v2.xml'],
];

const KEEP_DAYS = 10;
// 3 = violencia, 2 = escalada o crisis, 1 = diplomacia y seguridad.
const LEX = [
  [3, /\b(kill(s|ed|ing)?|dead|deaths?|air ?strikes?|strikes? (on|in|hit|kill)|bomb\w*|shell(ed|ing)|missiles?|drones?|attack(s|ed)?|massacre|clash(es)?|offensive|gunmen|troops|fighting|war|muert[oe]s?|mata(n|ron)?|ataques?|ataca(n|ron)?|bombarde\w*|misil(es)?|dron(es)?|masacre|combates?|ofensiva|guerra)\b/i],
  [2, /\b(sanction\w*|threat\w*|warn(s|ed|ing)?|crisis|blockade|mobili[sz]\w*|coup|rebels?|militant\w*|insurgen\w*|nuclear|militar\w*|army|navy|siege|hostages?|refugees?|sanci[oó]n\w*|amenaza\w*|advierte\w*|bloqueo|golpe de estado|rebeldes?|ej[eé]rcito|asedio|rehenes|refugiados)\b/i],
  [1, /\b(cease-?fire|truce|peace|talks|treaty|alliance|nato|defen[cs]e|border|diplomat\w*|embassy|prisoners?|alto el fuego|tregua|paz|negociaci\w*|tratado|alianza|otan|defensa|frontera|diplom[aá]tic\w*|embajad\w*|prisioneros)\b/i],
];
// Desastres naturales y deportes comparten vocabulario con la guerra.
const OFF = /\b(avalanch\w*|avalanchas?|earthquake|terremoto|floods?|inundaci\w*|landslide|football|f[uú]tbol|cricket|world cup|mundial de)\b/i;
export const severity = (t) => OFF.test(t) ? 0 : LEX.find(([, re]) => re.test(t))?.[0] ?? 0;

const rules = json('data/conflicts.json').conflicts.map((c) => [c.id, c.match.map((m) => new RegExp(m, 'i'))]);
export const classify = (t) => rules.filter(([, r]) => r.some((re) => re.test(t))).map(([id]) => id);

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
const cp = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
export const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === '#' ? cp(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : NAMED[e] ?? m);
const clean = (s) => decode(decode(s.replace(/<!\[CDATA\[|\]\]>/g, ''))).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function parseFeed(xml) {
  return [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)].map(([, b]) => {
    const tag = (n) => clean(b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`))?.[1] ?? '');
    return { title: tag('title'), url: tag('link'), ts: Date.parse(tag('pubDate') || tag('dc:date')), desc: tag('description').slice(0, 400) };
  }).filter((i) => i.title && /^https?:\/\//.test(i.url) && Number.isFinite(i.ts));
}

export async function fetchNews(db) {
  const now = Date.now(), status = [];
  const add = db.prepare('INSERT OR REPLACE INTO news VALUES (?,?,?,?,?,?,?)');
  await Promise.all(FEEDS.map(async ([source, lang, url]) => {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; rss-reader)' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const items = parseFeed(await r.text());
      for (const i of items) {
        if (now - i.ts > KEEP_DAYS * 864e5) continue;
        // El titular manda; la bajada solo decide si el titular no nombra ningún conflicto.
        const byTitle = classify(i.title), ids = byTitle.length ? byTitle : classify(i.desc);
        const sev = OFF.test(i.title) ? 0 : severity(i.title) || (ids.length ? severity(i.desc) && 1 : 0);
        if (sev) add.run(i.url.replace(/[?&](at_medium|at_campaign|maca|utm_\w+)=[^&#]*/g, '').replace(/#\d+$/, ''), Math.min(i.ts, now), i.title, source, lang, sev, JSON.stringify(ids));
      }
      status.push({ source, lang, ok: true, items: items.length });
    } catch (e) { status.push({ source, lang, ok: false, error: e.message }); }
  }));
  db.prepare('DELETE FROM news WHERE ts < ?').run(now - KEEP_DAYS * 864e5);
  return status;
}
