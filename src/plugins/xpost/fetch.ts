// Reads a post from the endpoint X's own embed widget uses, or else from X's
// oEmbed API. The first has all a card shows but is not documented: since
// 2026-12-19 it answers 403 to anything but the widget. The second is
// documented, with less in it (oembed.ts). Posts already in the cache keep
// their cards. Network only here.
import { expandLinks, parseOembed } from './oembed';
import { parseTweet, type Tweet } from './parse';

export type Fetch = typeof fetch;

// The token the widget sends along with the id (any value derived this way is
// accepted).
export function token(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

type Options = { fetch?: Fetch; timeout?: number };

async function fromWidget(id: string, { fetch: get = fetch, timeout = 10_000 }: Options): Promise<Tweet | null> {
  const url = `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(id)}&lang=en&token=${token(id)}`;
  const res = await get(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok) return null;
  return parseTweet(await res.json());
}

async function fromOembed(id: string, { fetch: get = fetch, timeout = 10_000 }: Options): Promise<Tweet | null> {
  // the user name in the URL is not looked at, so "i" stands in for it
  const url = `https://publish.x.com/oembed?url=${encodeURIComponent(`https://x.com/i/status/${id}`)}&omit_script=1&dnt=true`;
  const res = await get(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok) return null;
  const tweet = parseOembed(id, await res.json());
  if (!tweet) return null;
  const links = tweet.text.flatMap((s) => (s.href?.startsWith('https://t.co/') ? [s.href] : []));
  // a link that cannot be followed stays as it is
  const follow = async (link: string) => {
    const answer = await get(link, { redirect: 'manual', signal: AbortSignal.timeout(timeout) }).catch(() => null);
    return [link, answer?.headers.get('location') ?? ''] as const;
  };
  return { ...tweet, text: expandLinks(tweet.text, new Map(await Promise.all(links.map(follow)))) };
}

export async function fetchTweet(id: string, options: Options = {}): Promise<Tweet | null> {
  return (await fromWidget(id, options).catch(() => null)) ?? fromOembed(id, options);
}
