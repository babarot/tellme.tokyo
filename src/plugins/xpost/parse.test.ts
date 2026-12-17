import { describe, expect, it } from 'vitest';
import { parseTweet, segments } from './parse';

// The shape cdn.syndication.twimg.com/tweet-result answers with (trimmed)
const json = {
  __typename: 'Tweet',
  id_str: '42',
  text: 'Try #HashiConf 🇯🇵 with @someone: https://t.co/abc &amp; more https://t.co/pic',
  display_text_range: [0, 60],
  created_at: '2026-09-30T09:15:30.000Z',
  favorite_count: 86,
  conversation_count: 3,
  entities: {
    hashtags: [{ indices: [4, 14], text: 'HashiConf' }],
    user_mentions: [{ indices: [23, 31], screen_name: 'someone' }],
    urls: [{ indices: [33, 49], url: 'https://t.co/abc', expanded_url: 'https://example.com/page', display_url: 'example.com/page' }],
    media: [{ indices: [61, 77], url: 'https://t.co/pic' }],
  },
  user: { name: 'Babarot', screen_name: 'b4b4r07', profile_image_url_https: 'https://pbs.twimg.com/profile_images/1/me_normal.jpg' },
  mediaDetails: [{ type: 'photo', media_url_https: 'https://pbs.twimg.com/media/A.jpg', original_info: { width: 2892, height: 1806 } }],
};

describe('segments', () => {
  it('links URLs by their display form, hashtags and mentions, counting positions in code points', () => {
    expect(segments(json)).toEqual([
      { text: 'Try ' },
      { text: '#HashiConf', href: 'https://x.com/hashtag/HashiConf' },
      { text: ' 🇯🇵 with ' },
      { text: '@someone', href: 'https://x.com/someone' },
      { text: ': ' },
      { text: 'example.com/page', href: 'https://example.com/page' },
      { text: ' & more' },
    ]);
  });

  it('drops the link to the post\'s own photos', () => {
    const text = 'Look https://t.co/pic';
    expect(segments({ text, display_text_range: [0, 4], entities: { media: [{ indices: [5, 21] }] } })).toEqual([{ text: 'Look' }]);
  });
});

describe('parseTweet', () => {
  it('reads what a card shows', () => {
    const t = parseTweet(json)!;
    expect(t).toMatchObject({ id: '42', user: 'b4b4r07', name: 'Babarot', date: '2026-09-30T09:15:30.000Z', likes: 86, replies: 3 });
    expect(t.avatar).toBe('https://pbs.twimg.com/profile_images/1/me_200x200.jpg');
    expect(t.media).toEqual([{ url: 'https://pbs.twimg.com/media/A.jpg', width: 2892, height: 1806 }]);
  });

  it('reads which post it replies to', () => {
    expect(parseTweet(json)!.replyTo).toBeUndefined();
    expect(parseTweet({ ...json, in_reply_to_status_id_str: '41', in_reply_to_screen_name: 'someone' })!.replyTo).toEqual({ id: '41', user: 'someone' });
  });

  it('is null for what is not a post (deleted, private)', () => {
    expect(parseTweet({ __typename: 'TweetTombstone' })).toBeNull();
    expect(parseTweet({})).toBeNull();
    expect(parseTweet(null)).toBeNull();
  });
});
