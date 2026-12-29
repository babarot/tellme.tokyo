// ::xpost{id=2105225009363128796 user=b4b4r07} becomes a card drawn from the
// post as it was read at build time (fetch.ts, kept by cache.ts), with no
// script from X: the page does not move when it loads, and works without
// JavaScript. `layout=side` (the default; the picture beside the text, like a
// link card), `layout=stack` (the picture under the text) or `layout=quote`
// (the article's quote, with the name and date); `stats=true` adds the likes
// and replies, as they were when the post was read. A reply is drawn with the
// post it replies to, as `parent=` says (html.ts): `cards` (the default; two
// cards joined by a line, always side, so a layout fails the build), `thread`
// (one card, as X draws a thread; stack, the default, or quote), `snippet`
// (the reply's card with the other cut to two lines above it) or `false` (the
// reply alone). On a post that is not a reply, `parent=` does nothing. When only
// X's oEmbed answers (fetch.ts), the card has the text, name and date alone, and
// a reply is drawn as if it were not one. A post
// that cannot be read stays a quote linking to it. A missing id or user, or an unknown layout,
// fails the build, naming the line. Needs remark-directive before it.
import { memoryStore, type JsonStore } from '../shared/store';
import { createCache, type Entries, type ImageStore } from './cache';
import { fetchTweet as fetchFromX } from './fetch';
import { LAYOUTS, PARENTS, missingHast, pairHast, snippetHast, threadHast, xpostHast, type Labels, type Layout, type Parent } from './html';
import type { Tweet } from './parse';

export type XpostOptions = {
  /** where posts are cached: jsonFile(".embeds/xposts.json") (shared/json-file.ts)
   *  in a build. Default: in memory only */
  cache?: JsonStore<Entries>;
  /** where the pictures are saved: link-preview's imageFiles("public/xposts")
   *  in a build. Default: none, so cards have no pictures */
  images?: ImageStore;
  /** the URL the saved pictures are served under. Default "/xposts/" */
  imageBase?: string;
  /** days before a failed fetch is tried again. Default 30 */
  retryAfterDays?: number;
  /** how to read a post. Default: X's embed endpoint,
   *  then its oEmbed API */
  fetchTweet?: (id: string) => Promise<Tweet | null>;
  /** the time zone the dates are in. Default "UTC" */
  timeZone?: string;
  /** how dates and counts are written in a file (its path): a BCP 47 locale
   *  and the labels. One option rather than a plugin per language, so every
   *  file shares one cache. Default: English */
  localize?: (path: string | undefined) => { locale: string; labels: Labels };
};

const ENGLISH = { locale: 'en', labels: { likes: '{n} likes', replies: '{n} replies', replyingTo: 'Replying to {user}' } };

const NO_IMAGES: ImageStore = { has: () => false, save: async () => null };

class XpostError extends Error {}

export default function remarkXpost(options: XpostOptions = {}) {
  const cache = createCache({ store: options.cache ?? memoryStore({}), images: options.images ?? NO_IMAGES, retryAfterDays: options.retryAfterDays });
  const get = options.fetchTweet ?? ((id: string) => fetchFromX(id));
  const imageBase = options.imageBase ?? '/xposts/';
  const timeZone = options.timeZone ?? 'UTC';
  const localize = options.localize ?? (() => ENGLISH);

  return async (tree: any, file: any) => {
    const jobs: Promise<void>[] = [];
    const show = async (parent: any, i: number, node: any) => {
      const { id, user, layout: asked, stats, parent: how = 'cards' } = node.attributes ?? {};
      if (!id) throw new XpostError('::xpost needs id=...');
      if (!user) throw new XpostError('::xpost needs user=...');
      if (asked !== undefined && !LAYOUTS.includes(asked)) throw new XpostError(`::xpost layout= is one of ${LAYOUTS.join(', ')}: ${asked}`);
      if (!PARENTS.includes(how)) throw new XpostError(`::xpost parent= is one of ${PARENTS.join(', ')}: ${how}`);
      if (how === 'thread' && asked === 'side') throw new XpostError('::xpost parent=thread takes layout=stack or quote: side');
      const card = await cache.get(id, get);
      if (!card) console.warn(`[xpost] could not read ${user}/${id}; left as a link`);
      const reply = card?.replyTo && how !== 'false' ? card.replyTo : null;
      // whether it is a reply is known only now, from the post
      if (reply && how === 'cards' && asked !== undefined) {
        throw new XpostError(`::xpost ${user}/${id} is a reply, drawn as parent=cards, which takes no layout: ${asked} (use parent=thread, parent=snippet or parent=false)`);
      }
      const replied = reply ? await cache.get(reply.id, get) : null;
      if (reply && !replied) console.warn(`[xpost] could not read ${reply.user}/${reply.id}, replied to by ${user}/${id}`);
      const layout = (asked ?? (replied && how === 'thread' ? 'stack' : 'side')) as Layout;
      const o = { ...localize(file.path), imageBase, timeZone, layout, stats: stats === 'true' };
      const draw: Record<Exclude<Parent, 'false'>, typeof pairHast> = { cards: pairHast, thread: threadHast, snippet: snippetHast };
      const hast: any = !card ? missingHast(user, id) : replied ? draw[how as Exclude<Parent, 'false'>](replied, card, o) : xpostHast(card, o);
      parent.children[i] = { type: 'xpost', data: { hName: hast.tagName, hProperties: hast.properties, hChildren: hast.children } };
    };
    const walk = (node: any) => {
      node.children?.forEach((child: any, i: number) => {
        if (child.type === 'leafDirective' && child.name === 'xpost') {
          jobs.push(
            show(node, i, child).catch((e) => {
              if (e instanceof XpostError) throw new Error(`${file.path ?? 'post'}:${child.position?.start.line ?? '?'}: ${e.message}`);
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
