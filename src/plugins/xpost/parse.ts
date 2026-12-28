// What a card shows of a post on X, read from the JSON X's embed widget is
// served (cdn.syndication.twimg.com/tweet-result, fetch.ts). Pure.

/** A run of the post's text: plain, or a link (a URL, #hashtag or @mention) */
export type Segment = { text: string; href?: string };

export type Media = { url: string; width: number; height: number };

export type Tweet = {
  id: string;
  /** the account's handle, without "@" */
  user: string;
  /** the account's display name */
  name: string;
  /** the account's picture, as large as X serves it for a card; empty when
   *  the post was read without one (oembed.ts) */
  avatar: string;
  /** when it was posted, ISO 8601 */
  date: string;
  text: Segment[];
  /** photos, or the still of a video */
  media: Media[];
  /** the counts; none when the post was read without them */
  likes?: number;
  replies?: number;
  /** the post this one replies to */
  replyTo?: { id: string; user: string };
};

type Entity = { indices: [number, number]; href?: string; display?: string };

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// The links in the text, by where they are. X counts positions in code
// points, so the text is cut as an array of code points.
function entities(json: any): Entity[] {
  const e = json.entities ?? {};
  return [
    ...(e.urls ?? []).map((u: any) => ({ indices: u.indices, href: u.expanded_url, display: u.display_url })),
    ...(e.hashtags ?? []).map((h: any) => ({ indices: h.indices, href: `https://x.com/hashtag/${encodeURIComponent(h.text)}` })),
    ...(e.user_mentions ?? []).map((m: any) => ({ indices: m.indices, href: `https://x.com/${m.screen_name}` })),
    // the t.co link to the post's own photos: they are shown as images
    ...(e.media ?? []).map((m: any) => ({ indices: m.indices })),
  ].sort((a, b) => a.indices[0] - b.indices[0]);
}

export function segments(json: any): Segment[] {
  const chars = Array.from(json.text as string);
  const [from, to] = json.display_text_range ?? [0, chars.length];
  const out: Segment[] = [];
  const push = (text: string, href?: string) => {
    if (!text) return;
    const last = out.at(-1);
    if (!href && last && !last.href) last.text += text;
    else out.push(href ? { text, href } : { text });
  };
  let at = from;
  for (const { indices, href, display } of entities(json)) {
    const [start, end] = indices;
    if (start < at || end > to) continue;
    push(decode(chars.slice(at, start).join('')));
    if (href) push(display ?? decode(chars.slice(start, end).join('')), href);
    at = end;
  }
  push(decode(chars.slice(at, to).join('')));
  // the space left where a trailing photo link was cut off
  const last = out.at(-1);
  if (last && !last.href) last.text = last.text.trimEnd();
  return out;
}

function media(json: any): Media[] {
  return (json.mediaDetails ?? []).map((m: any) => ({
    url: m.media_url_https,
    width: m.original_info?.width ?? 0,
    height: m.original_info?.height ?? 0,
  }));
}

/** null: not a post that can be shown (deleted, private, or an age gate) */
export function parseTweet(json: any): Tweet | null {
  if (!json || json.__typename !== 'Tweet' || typeof json.text !== 'string' || !json.user) return null;
  return {
    id: json.id_str,
    user: json.user.screen_name,
    name: json.user.name,
    avatar: String(json.user.profile_image_url_https ?? '').replace(/_normal(\.\w+)$/, '_200x200$1'),
    date: new Date(json.created_at).toISOString(),
    text: segments(json),
    media: media(json),
    likes: json.favorite_count ?? 0,
    replies: json.conversation_count ?? 0,
    ...(json.in_reply_to_status_id_str && json.in_reply_to_screen_name
      ? { replyTo: { id: json.in_reply_to_status_id_str, user: json.in_reply_to_screen_name } }
      : {}),
  };
}
