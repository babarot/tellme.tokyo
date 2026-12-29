// What a card shows of a post, read from X's oEmbed answer (publish.x.com,
// documented and open), for when the embed widget's endpoint refuses
// (fetch.ts). It holds less: no avatar, photos, counts or post replied to. The
// text comes as HTML, with links in it as t.co. Pure.
import type { Segment, Tweet } from './parse';

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014' };
const decode = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (NAMED[name] ?? all),
  );

const plain = (html: string) => decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));

// The answer has only the day a post was made, but an id holds the time (in
// ms, above its low 22 bits). null: an id from before X made them so
// (November 2010), which are all shorter.
export function dateOf(id: string): string | null {
  if (!/^\d{14,19}$/.test(id)) return null;
  return new Date(Number((BigInt(id) >> 22n) + 1288834974657n)).toISOString();
}

export function htmlSegments(html: string): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  for (const m of html.matchAll(/<a\s[^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/gis)) {
    const before = plain(html.slice(at, m.index));
    if (before) out.push({ text: before });
    const href = decode(m[1]!);
    out.push({ text: plain(m[2]!).replace(/^https?:\/\//, ''), ...(/^https?:\/\//.test(href) ? { href } : {}) });
    at = m.index + m[0].length;
  }
  const rest = plain(html.slice(at));
  if (rest) out.push({ text: rest });
  return out;
}

// The text with its t.co links as what they lead to (`targets`, by t.co URL),
// written as X writes them. One at the end that leads to a post is dropped: X
// adds it for a quoted post and shows that as a card, not as a link. A photo's
// (pic.twitter.com) stays, the only sign of the photo here.
export function expandLinks(text: Segment[], targets: Map<string, string>): Segment[] {
  const out = text.map((s): Segment => {
    const target = s.href && targets.get(s.href);
    if (!target || s.text.startsWith('pic.')) return s;
    const shown = target.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '');
    return { text: shown.length > 40 ? `${shown.slice(0, 39)}…` : shown, href: target };
  });
  const last = out.at(-1);
  if (last?.href && /^https?:\/\/(?:x|twitter)\.com\/\w+\/status\/\d+$/.test(last.href)) {
    out.pop();
    const before = out.at(-1);
    if (before && !before.href) before.text = before.text.trimEnd();
  }
  return out;
}

/** null: not an answer a card can be drawn from */
export function parseOembed(id: string, json: any): Tweet | null {
  const date = dateOf(id);
  const user = /^https?:\/\/(?:x|twitter)\.com\/(\w+)$/.exec(json?.author_url ?? '')?.[1];
  const body = /<p[^>]*>(.*?)<\/p>/is.exec(json?.html ?? '')?.[1];
  if (!date || !user || body === undefined) return null;
  return { id, user, name: json.author_name || user, avatar: '', date, text: htmlSegments(body), media: [] };
}
