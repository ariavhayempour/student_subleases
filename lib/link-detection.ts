// Allowlist keeps abbreviations like "St.Paul" or "a.m." from reading as domains.
const LINK_TLDS = [
  'com',
  'net',
  'org',
  'io',
  'co',
  'me',
  'ly',
  'app',
  'xyz',
  'info',
  'biz',
  'site',
  'online',
  'link',
  'us',
  'gg',
  'to',
  'store',
  'shop',
  'club',
  'live',
  'top',
  'ee',
  'gl',
  'gle',
  'gd',
  'ai',
  'ca',
  'ru',
  'cc',
  'tv',
];

// TLDs that are also English words; only these are exempted when Title-case.
const WORD_TLDS = new Set([
  'me',
  'to',
  'us',
  'top',
  'live',
  'info',
  'shop',
  'store',
  'club',
  'link',
  'site',
  'online',
  'app',
]);

const LABEL = '[a-z0-9](?:[a-z0-9-]*[a-z0-9])?';
// Bare hosts can't follow a word char, "@", ".", "%" or "-": no emails or percent-encoded URLs.
const NOT_AFTER = '(?<![\\w@.%-])';

const LINK_SOURCE = [
  'https?://\\S+',
  `${NOT_AFTER}www\\.${LABEL}(?:\\.${LABEL})*(?:/\\S*)?`,
  `${NOT_AFTER}(?:${LABEL}\\.)+(?:${LINK_TLDS.join('|')})(?![\\w@-])(?:/\\S*)?`,
].join('|');

function hostOf(link: string): string {
  const authority = link.replace(/^https?:\/\//i, '').split(/[/?#\\]/)[0];
  const host = authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d*$/, '');
  return host.toLowerCase().replace(/^www\./, '');
}

// A Title-case TLD on a bare domain ("Thanks.Me") is a sentence missing its space.
function isSentenceTypo(link: string): boolean {
  if (/^(https?:\/\/|www\.)/i.test(link) || link.includes('/')) return false;
  const tld = link.split('.').pop() ?? '';
  return /^[A-Z][a-z]+$/.test(tld) && WORD_TLDS.has(tld.toLowerCase());
}

function scan(text: string, own: string, seen: Set<string>, links: string[]): void {
  for (const match of text.matchAll(new RegExp(LINK_SOURCE, 'gi'))) {
    const link = match[0].replace(/[.,;:!?)"']+$/, '');
    const host = hostOf(link);
    if (!link) continue;
    if (host === own || host.endsWith(`.${own}`)) {
      // An own-host match swallows text glued after the host, so rescan what follows it.
      const rest = link.replace(/^https?:\/\//i, '');
      scan(rest.slice(rest.search(/[/?#\\]|$/)), own, seen, links);
      continue;
    }
    if (isSentenceTypo(link)) continue;
    const key = link.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    links.push(link);
  }
}

export function findLinks(body: string, ownHost: string): string[] {
  const own = ownHost.toLowerCase().replace(/^www\./, '');
  const links: string[] = [];
  scan(body, own, new Set(), links);
  return links;
}
