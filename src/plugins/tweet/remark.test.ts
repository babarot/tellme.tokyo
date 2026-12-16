import { describe, expect, it, vi } from 'vitest';
import { render } from '../shared/test-utils';
import { memoryStore } from '../shared/store';
import type { Entries, ImageStore } from './cache';
import type { Tweet } from './parse';
import remarkTweet, { type TweetOptions } from './remark';

const tweet: Tweet = {
  id: '42',
  user: 'b4b4r07',
  name: 'Babarot',
  avatar: 'https://pbs.twimg.com/a.jpg',
  date: '2026-09-30T20:15:30.000Z',
  text: [{ text: 'Hello ' }, { text: 'example.com', href: 'https://example.com' }],
  media: [{ url: 'https://pbs.twimg.com/m.jpg', width: 2000, height: 1000 }],
  likes: 1234,
  replies: 5,
};

// Saves stand-ins: every picture "saved" under a name from its URL
const images = (): ImageStore & { saved: string[] } => {
  const saved: string[] = [];
  return {
    saved,
    has: (file) => saved.includes(file),
    save: async (url) => {
      const file = url.split('/').pop()!.replace('.jpg', '.webp');
      saved.push(file);
      return { file, width: 960, height: 480 };
    },
  };
};

const card = (source: string, options: TweetOptions = {}) =>
  render(source, { remark: [[remarkTweet, { fetchTweet: async () => tweet, images: images(), ...options }]], path: 'post.md' });

describe('remarkTweet', () => {
  it('draws the post beside its picture by default, with saved copies and the date linking to it', async () => {
    const html = await card('::tweet{id=42 user=b4b4r07}');
    expect(html).toContain('<figure class="tweet-card tweet-card-side not-prose">');
    expect(html).toContain('<img class="tweet-card-avatar" src="/tweets/a.webp"');
    expect(html).toContain('<span class="tweet-card-name">Babarot</span> <span class="tweet-card-handle">@b4b4r07</span>');
    expect(html).toContain('<p class="tweet-card-text">Hello <a href="https://example.com" target="_blank" rel="noopener noreferrer">example.com</a></p>');
    expect(html).toContain('<a href="https://x.com/b4b4r07/status/42" target="_blank" rel="noopener noreferrer"><time datetime="2026-09-30T20:15:30.000Z">September 30, 2026</time></a>');
    // side: the pictures come after the body, beside it
    expect(html).toMatch(/<\/div><div class="tweet-card-media" data-count="1"><img class="tweet-card-photo" src="\/tweets\/m.webp"/);
    expect(html).not.toContain('likes');
  });

  it('puts the pictures in the body for stack and quote', async () => {
    for (const layout of ['stack', 'quote']) {
      const html = await card(`::tweet{id=42 user=b4b4r07 layout=${layout}}`);
      expect(html).toContain(`tweet-card-${layout}`);
      expect(html).toMatch(/<\/p><div class="tweet-card-media"[^>]*>.*<\/div><div class="tweet-card-meta">/);
    }
  });

  it('adds the counts with stats=true, written as the file\'s language says, dates in the given time zone', async () => {
    const html = await card('::tweet{id=42 user=b4b4r07 stats=true}', {
      timeZone: 'Asia/Tokyo',
      localize: () => ({ locale: 'ja', labels: { likes: 'いいね {n}', replies: '返信 {n}' } }),
    });
    expect(html).toContain('<time datetime="2026-09-30T20:15:30.000Z">2026年10月1日</time>');
    expect(html).toContain('<span>いいね 1,234</span><span>返信 5</span>');
  });

  it('reads each post once and keeps it in the cache, so the next build needs no fetch', async () => {
    const store = memoryStore<Entries>({});
    const fetchTweet = vi.fn(async () => tweet);
    const store1 = images();
    await card('::tweet{id=42 user=b4b4r07}\n\n::tweet{id=42 user=b4b4r07 layout=quote}', { cache: store, fetchTweet, images: store1 });
    expect(fetchTweet).toHaveBeenCalledTimes(1);
    expect(store.read()['42']).toMatchObject({ id: '42', saved: { avatar: { file: 'a.webp' }, media: [{ file: 'm.webp' }] } });
    const again = vi.fn(async () => null);
    const html = await card('::tweet{id=42 user=b4b4r07}', { cache: store, fetchTweet: again, images: store1 });
    expect(again).not.toHaveBeenCalled();
    expect(html).toContain('Babarot');
  });

  it('leaves a post that cannot be read as a quote linking to it, and does not ask again within the retry period', async () => {
    const store = memoryStore<Entries>({});
    const fetchTweet = vi.fn(async () => null);
    const html = await card('::tweet{id=7 user=someone}', { cache: store, fetchTweet });
    expect(html).toBe('<blockquote class="tweet-missing"><a href="https://x.com/someone/status/7">https://x.com/someone/status/7</a></blockquote>');
    await card('::tweet{id=7 user=someone}', { cache: store, fetchTweet });
    expect(fetchTweet).toHaveBeenCalledTimes(1);
  });

  it('draws a card without pictures when none can be saved', async () => {
    const html = await card('::tweet{id=42 user=b4b4r07}', { images: { has: () => false, save: async () => null } });
    expect(html).toContain('tweet-card-text');
    expect(html).not.toContain('<img');
  });

  it('fails the build on a missing attribute or an unknown layout, naming the line', async () => {
    await expect(card('text\n\n::tweet{user=x}')).rejects.toThrow('post.md:3: ::tweet needs id=...');
    await expect(card('::tweet{id=1}')).rejects.toThrow('post.md:1: ::tweet needs user=...');
    await expect(card('::tweet{id=1 user=x layout=big}')).rejects.toThrow('post.md:1: ::tweet layout= is one of side, stack, quote: big');
  });
});
