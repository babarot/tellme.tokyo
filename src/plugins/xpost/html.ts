// The card for a post, as hast. Pure.
//
//   <figure class="xpost-card xpost-card-side not-prose">
//     <div class="xpost-card-body">
//       <div class="xpost-card-head"><img avatar><span name><span @handle></span><svg X></div>
//       <p class="xpost-card-text">…</p>
//       <div class="xpost-card-media">…</div>      (stack and quote: under the text)
//       <div class="xpost-card-meta"><a><time></a> likes replies</div>
//     </div>
//     <div class="xpost-card-media">…</div>        (side: beside the text)
//   </figure>
//
// A reply is drawn with the post it replies to: pairHast, threadHast or
// snippetHast.
//
// Pictures are the saved copies (cache.ts), never X's own URLs. Only the date
// links to the post, so links in the text stay links.
import type { Card, SavedImage } from './cache';

export const LAYOUTS = ['side', 'stack', 'quote'] as const;
export const PARENTS = ['cards', 'thread', 'snippet', 'false'] as const;
export type Parent = (typeof PARENTS)[number];
export type Layout = (typeof LAYOUTS)[number];

export type Labels = {
  /** "{n} likes"; {n} is the count */
  likes: string;
  /** "{n} replies" */
  replies: string;
  /** "Replying to {user}", over the snippet of the post replied to; {user} is
   *  the link to it */
  replyingTo: string;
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
  return [el('div', { className: ['xpost-card-media'], dataCount: shown.length }, shown.map((m) => img('xpost-card-photo', m, base)))];
}

// The parts of a card
function head(card: Card, o: HtmlOptions, avatar = true) {
  return el('div', { className: ['xpost-card-head'] }, [
    ...(avatar && card.avatarImage ? [img('xpost-card-avatar', card.avatarImage, o.imageBase)] : []),
    el('span', { className: ['xpost-card-who'] }, [
      el('span', { className: ['xpost-card-name'] }, [text(card.name)]),
      text(' '),
      el('span', { className: ['xpost-card-handle'] }, [text(`@${card.user}`)]),
    ]),
    el('svg', { className: ['xpost-card-x'], viewBox: '0 0 24 24', ariaHidden: 'true' }, [el('path', { d: X_MARK })]),
  ]);
}

const body = (card: Card) =>
  el(
    'p',
    { className: ['xpost-card-text'] },
    card.text.map((s) => (s.href ? el('a', { href: s.href, target: '_blank', rel: 'noopener noreferrer' }, [text(s.text)]) : text(s.text))),
  );

function meta(card: Card, o: HtmlOptions) {
  const date = new Intl.DateTimeFormat(o.locale, { dateStyle: 'long', timeZone: o.timeZone }).format(new Date(card.date));
  const count = (label: string, n?: number) => (n === undefined ? [] : [el('span', {}, [text(label.replace('{n}', n.toLocaleString(o.locale)))])]);
  return el('div', { className: ['xpost-card-meta'] }, [
    el('a', { href: postUrl(card.user, card.id), target: '_blank', rel: 'noopener noreferrer' }, [el('time', { dateTime: card.date }, [text(date)])]),
    ...(o.stats ? [...count(o.labels.likes, card.likes), ...count(o.labels.replies, card.replies)] : []),
  ]);
}

// `above`: what goes over the head, inside the body (the snippet of the post
// replied to, for parent=snippet)
export function xpostHast(card: Card, o: HtmlOptions, above: any[] = []) {
  const pictures = media(card, o.imageBase);
  const className = ['xpost-card', `xpost-card-${o.layout}`, 'not-prose'];
  if (o.layout === 'side') {
    return el('figure', { className }, [el('div', { className: ['xpost-card-body'] }, [...above, head(card, o), body(card), meta(card, o)]), ...pictures]);
  }
  return el('figure', { className }, [el('div', { className: ['xpost-card-body'] }, [...above, head(card, o), body(card), ...pictures, meta(card, o)])]);
}

// How a reply shows the post it replies to (`parent=`):
//
// cards (the default): two cards, the reply under the other, indented and
// joined to it by a line. Always side.
//
//   <div class="xpost-pair not-prose">
//     <figure class="xpost-card xpost-card-side …">…</figure>
//     <div class="xpost-pair-reply"><figure class="xpost-card xpost-card-side …">…</figure></div>
//   </div>
export function pairHast(replied: Card, reply: Card, o: HtmlOptions) {
  const side = { ...o, layout: 'side' as const };
  return el('div', { className: ['xpost-pair', 'not-prose'] }, [
    xpostHast(replied, side),
    el('div', { className: ['xpost-pair-reply'] }, [xpostHast(reply, side)]),
  ]);
}

// thread: one card holding both, one under the other, their avatars joined by
// a line, as X draws a thread. stack or quote.
//
//   <figure class="xpost-card xpost-card-stack xpost-card-thread not-prose"><div class="xpost-card-body">
//     <div class="xpost-entry">
//       <div class="xpost-entry-rail"><img avatar><span class="xpost-entry-line"></span></div>
//       <div class="xpost-entry-main">head text media meta</div>
//     </div>
//     <div class="xpost-entry">…</div>                (the reply: no line)
//   </div></figure>
export function threadHast(replied: Card, reply: Card, o: HtmlOptions) {
  const entry = (card: Card, last: boolean) =>
    el('div', { className: ['xpost-entry'] }, [
      el('div', { className: ['xpost-entry-rail'] }, [
        ...(card.avatarImage ? [img('xpost-card-avatar', card.avatarImage, o.imageBase)] : []),
        ...(last ? [] : [el('span', { className: ['xpost-entry-line'] })]),
      ]),
      el('div', { className: ['xpost-entry-main'] }, [head(card, o, false), body(card), ...media(card, o.imageBase), meta(card, o)]),
    ]);
  return el('figure', { className: ['xpost-card', `xpost-card-${o.layout}`, 'xpost-card-thread', 'not-prose'] }, [
    el('div', { className: ['xpost-card-body'] }, [entry(replied, false), entry(reply, true)]),
  ]);
}

// snippet: the reply's card, with the post it replies to cut to two lines
// above its head. `label` is "Replying to {user}"; {user} becomes the link.
//
//   <div class="xpost-card-replyto"><span>Replying to <a>@user</a></span><span class="xpost-card-replyto-text">…</span></div>
export function snippetHast(replied: Card, reply: Card, o: HtmlOptions) {
  const [before, after = ''] = o.labels.replyingTo.split('{user}');
  const link = el('a', { href: postUrl(replied.user, replied.id), target: '_blank', rel: 'noopener noreferrer' }, [text(`@${replied.user}`)]);
  const snippet = el('div', { className: ['xpost-card-replyto'] }, [
    el('span', {}, [...(before ? [text(before)] : []), link, ...(after ? [text(after)] : [])]),
    el('span', { className: ['xpost-card-replyto-text'] }, [text(replied.text.map((s) => s.text).join(''))]),
  ]);
  return xpostHast(reply, o, [snippet]);
}

// A post that could not be read: a quote linking to it.
export function missingHast(user: string, id: string) {
  const url = postUrl(user, id);
  return el('blockquote', { className: ['xpost-missing'] }, [el('a', { href: url }, [text(url)])]);
}
