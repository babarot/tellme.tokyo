// Reads a post from the endpoint X's own embed widget uses. It needs no key,
// but it is not a documented API: if X changes it, fetching fails, and posts
// already in the cache keep their cards. Network only here.
import { parseTweet, type Tweet } from './parse';

export type Fetch = typeof fetch;

// The token the widget sends along with the id (any value derived this way is
// accepted).
export function token(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

export async function fetchTweet(id: string, { fetch: get = fetch, timeout = 10_000 } = {}): Promise<Tweet | null> {
  const url = `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(id)}&lang=en&token=${token(id)}`;
  const res = await get(url, { signal: AbortSignal.timeout(timeout) });
  if (!res.ok) return null;
  return parseTweet(await res.json());
}
