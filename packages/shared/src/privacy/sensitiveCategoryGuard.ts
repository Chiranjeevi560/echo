export type Domain = 'MUSIC' | 'VIDEO' | 'FILM_TV' | 'BOOKS' | 'GAMES';
export type GuardResult =
  | { allowed: true; domain: Domain; canonicalUrl: string; slug: string; title: string }
  | { allowed: false; reason: 'BAD_URL' | 'UNKNOWN_SOURCE' | 'PODCAST' | 'SENSITIVE_TITLE' | 'BAD_TITLE' };

/** Fail closed: a host that is not listed is never stored. */
const HOSTS: Readonly<Record<string, Domain>> = {
  'open.spotify.com': 'MUSIC', 'music.apple.com': 'MUSIC', 'music.youtube.com': 'MUSIC',
  'youtube.com': 'VIDEO', 'youtu.be': 'VIDEO',
  'netflix.com': 'FILM_TV', 'letterboxd.com': 'FILM_TV', 'imdb.com': 'FILM_TV',
  'goodreads.com': 'BOOKS', 'store.steampowered.com': 'GAMES',
};
const SENSITIVE =
  /\b(therap(y|ist)|rehab|hospital|clinic|diagnos(is|ed)|cancer|hiv|abortion|pregnan(t|cy)|depress(ion|ed)|suicid(e|al)|anxiety|bank(ing)?|loan|salary|credit card|tinder|bumble|hinge|grindr|dating|porn\w*|nsfw|xxx|erotic\w*|election|political|sermon|quran|bible)\b/iu;

/** The source domain comes from the URL, never from a category the client claims. */
export function guardCapture(input: { url: string; title: string }): GuardResult {
  let u: URL;
  try {
    u = new URL(input.url);
  } catch {
    return { allowed: false, reason: 'BAD_URL' };
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return { allowed: false, reason: 'BAD_URL' };
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const domain = Object.hasOwn(HOSTS, host) ? HOSTS[host] : undefined;
  if (!domain) return { allowed: false, reason: 'UNKNOWN_SOURCE' };
  const path = u.pathname.replace(/\/+$/, '');
  if (/(^|\/)(episode|show|podcasts?)(\/|$)/i.test(path)) return { allowed: false, reason: 'PODCAST' };
  const title = input.title.normalize('NFKC').replace(/[\u0000-\u001f\u007f​-‏⁠﻿]/g, '').trim();
  if (!title || title.length > 200) return { allowed: false, reason: 'BAD_TITLE' };
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return { allowed: false, reason: 'BAD_URL' };
  }
  if (SENSITIVE.test(title) || SENSITIVE.test(decoded.replace(/[-_/+.]/g, ' '))) return { allowed: false, reason: 'SENSITIVE_TITLE' };
  const v = host.endsWith('youtube.com') ? u.searchParams.get('v') : null;
  if (v !== null && !/^[\w-]{6,20}$/.test(v)) return { allowed: false, reason: 'BAD_URL' };
  const tail = v ? `${path}?v=${v}` : path;
  if (tail === '' || tail.length > 150) return { allowed: false, reason: 'BAD_URL' };
  return { allowed: true, domain, canonicalUrl: `https://${host}${tail}`, slug: `${host}${tail}`, title };
}
