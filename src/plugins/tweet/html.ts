// The card for a post, as hast. Pure.
//
//   <figure class="tweet-card tweet-card-side not-prose">
//     <div class="tweet-card-body">
//       <div class="tweet-card-head"><img avatar><span name><span @handle></span><svg X></div>
//       <p class="tweet-card-text">…</p>
//       <div class="tweet-card-media">…</div>      (stack and quote: under the text)
//       <div class="tweet-card-meta"><a><time></a> likes replies</div>
//     </div>
//     <div class="tweet-card-media">…</div>        (side: beside the text)
//   </figure>
//
// Pictures are the saved copies (cache.ts), never X's own URLs. Only the date
// links to the post, so links in the text stay links.
import type { Card, SavedImage } from './cache';

export const LAYOUTS = ['side', 'stack', 'quote'] as const;
export type Layout = (typeof LAYOUTS)[number];

export type Labels = {
  /** "{n} likes"; {n} is the count */
  likes: string;
  /** "{n} replies" */
  replies: string;
};

export type HtmlOptions = {
  layout: Layout;
  /** show the counts (as they were when the post was read) */
  stats: boolean;
  /** the URL the saved pictures are served under, ending in "/" */
  imageBase: string;
  /** how dates are written: a BCP 47 language tag */
  locale: string;
  timeZone: string;
  labels: Labels;
};

const el = (tagName: string, properties: Record<string, unknown>, children: any[] = []) => ({
  type: 'element',
  tagName,
  properties,
  children,
});
const text = (value: string) => ({ type: 'text', value });

// X's mark
const X_MARK =
  'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z';

export const postUrl = (user: string, id: string) => `https://x.com/${user}/status/${id}`;

const img = (className: string, image: SavedImage, base: string) =>
  el('img', { className: [className], src: base + image.file, alt: '', width: image.width, height: image.height, loading: 'lazy', decoding: 'async' });

function media(card: Card, base: string) {
  const shown = card.mediaImages.filter((m): m is SavedImage => !!m);
  if (!shown.length) return [];
  return [el('div', { className: ['tweet-card-media'], dataCount: shown.length }, shown.map((m) => img('tweet-card-photo', m, base)))];
}

export function tweetHast(card: Card, o: HtmlOptions) {
  const url = postUrl(card.user, card.id);
  const head = el('div', { className: ['tweet-card-head'] }, [
    ...(card.avatarImage ? [img('tweet-card-avatar', card.avatarImage, o.imageBase)] : []),
    el('span', { className: ['tweet-card-who'] }, [
      el('span', { className: ['tweet-card-name'] }, [text(card.name)]),
      text(' '),
      el('span', { className: ['tweet-card-handle'] }, [text(`@${card.user}`)]),
    ]),
    el('svg', { className: ['tweet-card-x'], viewBox: '0 0 24 24', ariaHidden: 'true' }, [el('path', { d: X_MARK })]),
  ]);
  const body = el(
    'p',
    { className: ['tweet-card-text'] },
    card.text.map((s) => (s.href ? el('a', { href: s.href, target: '_blank', rel: 'noopener noreferrer' }, [text(s.text)]) : text(s.text))),
  );
  const date = new Intl.DateTimeFormat(o.locale, { dateStyle: 'long', timeZone: o.timeZone }).format(new Date(card.date));
  const count = (label: string, n: number) => el('span', {}, [text(label.replace('{n}', n.toLocaleString(o.locale)))]);
  const meta = el('div', { className: ['tweet-card-meta'] }, [
    el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, [el('time', { dateTime: card.date }, [text(date)])]),
    ...(o.stats ? [count(o.labels.likes, card.likes), count(o.labels.replies, card.replies)] : []),
  ]);
  const pictures = media(card, o.imageBase);
  const className = ['tweet-card', `tweet-card-${o.layout}`, 'not-prose'];
  if (o.layout === 'side') {
    return el('figure', { className }, [el('div', { className: ['tweet-card-body'] }, [head, body, meta]), ...pictures]);
  }
  return el('figure', { className }, [el('div', { className: ['tweet-card-body'] }, [head, body, ...pictures, meta])]);
}

// A post that could not be read: a quote linking to it.
export function missingHast(user: string, id: string) {
  const url = postUrl(user, id);
  return el('blockquote', { className: ['tweet-missing'] }, [el('a', { href: url }, [text(url)])]);
}
