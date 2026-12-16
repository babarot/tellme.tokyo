// ::tweet{id=2105225009363128796 user=b4b4r07} becomes a card drawn from the
// post as it was read at build time (fetch.ts, kept by cache.ts), with no
// script from X: the page does not move when it loads, and works without
// JavaScript. `layout=side` (the default; the picture beside the text, like a
// link card), `layout=stack` (the picture under the text) or `layout=quote`
// (the article's quote, with the name and date); `stats=true` adds the likes
// and replies, as they were when the post was read. A post that cannot be read
// stays a quote linking to it. A missing id or user, or an unknown layout,
// fails the build, naming the line. Needs remark-directive before it.
import { memoryStore, type JsonStore } from '../shared/store';
import { createCache, type Entries, type ImageStore } from './cache';
import { fetchTweet as fetchFromX } from './fetch';
import { LAYOUTS, missingHast, tweetHast, type Labels, type Layout } from './html';
import type { Tweet } from './parse';

export type TweetOptions = {
  /** where posts are cached: jsonFile(".cache/tweets.json") (shared/json-file.ts)
   *  in a build. Default: in memory only */
  cache?: JsonStore<Entries>;
  /** where the pictures are saved: link-preview's imageFiles("public/tweets")
   *  in a build. Default: none, so cards have no pictures */
  images?: ImageStore;
  /** the URL the saved pictures are served under. Default "/tweets/" */
  imageBase?: string;
  /** days before a failed fetch is tried again. Default 30 */
  retryAfterDays?: number;
  /** how to read a post. Default: X's embed endpoint */
  fetchTweet?: (id: string) => Promise<Tweet | null>;
  /** the time zone the dates are in. Default "UTC" */
  timeZone?: string;
  /** how dates and counts are written in a file (its path): a BCP 47 locale
   *  and the labels. One option rather than a plugin per language, so every
   *  file shares one cache. Default: English */
  localize?: (path: string | undefined) => { locale: string; labels: Labels };
};

const ENGLISH = { locale: 'en', labels: { likes: '{n} likes', replies: '{n} replies' } };

const NO_IMAGES: ImageStore = { has: () => false, save: async () => null };

class TweetError extends Error {}

export default function remarkTweet(options: TweetOptions = {}) {
  const cache = createCache({ store: options.cache ?? memoryStore({}), images: options.images ?? NO_IMAGES, retryAfterDays: options.retryAfterDays });
  const get = options.fetchTweet ?? ((id: string) => fetchFromX(id));
  const imageBase = options.imageBase ?? '/tweets/';
  const timeZone = options.timeZone ?? 'UTC';
  const localize = options.localize ?? (() => ENGLISH);

  return async (tree: any, file: any) => {
    const jobs: Promise<void>[] = [];
    const show = async (parent: any, i: number, node: any) => {
      const { id, user, layout = 'side', stats } = node.attributes ?? {};
      if (!id) throw new TweetError('::tweet needs id=...');
      if (!user) throw new TweetError('::tweet needs user=...');
      if (!LAYOUTS.includes(layout)) throw new TweetError(`::tweet layout= is one of ${LAYOUTS.join(', ')}: ${layout}`);
      const card = await cache.get(id, get);
      if (!card) console.warn(`[tweet] could not read ${user}/${id}; left as a link`);
      const hast: any = card
        ? tweetHast(card, { ...localize(file.path), imageBase, timeZone, layout: layout as Layout, stats: stats === 'true' })
        : missingHast(user, id);
      parent.children[i] = { type: 'tweet', data: { hName: hast.tagName, hProperties: hast.properties, hChildren: hast.children } };
    };
    const walk = (node: any) => {
      node.children?.forEach((child: any, i: number) => {
        if (child.type === 'leafDirective' && child.name === 'tweet') {
          jobs.push(
            show(node, i, child).catch((e) => {
              if (e instanceof TweetError) throw new Error(`${file.path ?? 'post'}:${child.position?.start.line ?? '?'}: ${e.message}`);
              throw e;
            }),
          );
        } else {
          walk(child);
        }
      });
    };
    walk(tree);
    await Promise.all(jobs);
  };
}
