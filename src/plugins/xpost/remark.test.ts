import { describe, expect, it, vi } from 'vitest';
import { render } from '../shared/test-utils';
import { memoryStore } from '../shared/store';
import type { Entries, ImageStore } from './cache';
import type { Tweet } from './parse';
import remarkXpost, { type XpostOptions } from './remark';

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

const card = (source: string, options: XpostOptions = {}) =>
  render(source, { remark: [[remarkXpost, { fetchTweet: async () => tweet, images: images(), ...options }]], path: 'post.md' });

describe('remarkXpost', () => {
  it('draws the post beside its picture by default, with saved copies and the date linking to it', async () => {
    const html = await card('::xpost{id=42 user=b4b4r07}');
    expect(html).toContain('<figure class="xpost-card xpost-card-side not-prose">');
    expect(html).toContain('<img class="xpost-card-avatar" src="/xposts/a.webp"');
    expect(html).toContain('<span class="xpost-card-name">Babarot</span> <span class="xpost-card-handle">@b4b4r07</span>');
    expect(html).toContain('<p class="xpost-card-text">Hello <a href="https://example.com" target="_blank" rel="noopener noreferrer">example.com</a></p>');
    expect(html).toContain('<a href="https://x.com/b4b4r07/status/42" target="_blank" rel="noopener noreferrer"><time datetime="2026-09-30T20:15:30.000Z">September 30, 2026</time></a>');
    // side: the pictures come after the body, beside it
    expect(html).toMatch(/<\/div><div class="xpost-card-media" data-count="1"><img class="xpost-card-photo" src="\/xposts\/m.webp"/);
    expect(html).not.toContain('likes');
  });

  it('puts the pictures in the body for stack and quote', async () => {
    for (const layout of ['stack', 'quote']) {
      const html = await card(`::xpost{id=42 user=b4b4r07 layout=${layout}}`);
      expect(html).toContain(`xpost-card-${layout}`);
      expect(html).toMatch(/<\/p><div class="xpost-card-media"[^>]*>.*<\/div><div class="xpost-card-meta">/);
    }
  });

  it('adds the counts with stats=true, written as the file\'s language says, dates in the given time zone', async () => {
    const html = await card('::xpost{id=42 user=b4b4r07 stats=true}', {
      timeZone: 'Asia/Tokyo',
      localize: () => ({ locale: 'ja', labels: { likes: 'いいね {n}', replies: '返信 {n}', replyingTo: '{user} への返信' } }),
    });
    expect(html).toContain('<time datetime="2026-09-30T20:15:30.000Z">2026年10月1日</time>');
    expect(html).toContain('<span>いいね 1,234</span><span>返信 5</span>');
  });

  it('reads each post once and keeps it in the cache, so the next build needs no fetch', async () => {
    const store = memoryStore<Entries>({});
    const fetchTweet = vi.fn(async () => tweet);
    const store1 = images();
    await card('::xpost{id=42 user=b4b4r07}\n\n::xpost{id=42 user=b4b4r07 layout=quote}', { cache: store, fetchTweet, images: store1 });
    expect(fetchTweet).toHaveBeenCalledTimes(1);
    expect(store.read()['42']).toMatchObject({ id: '42', saved: { avatar: { file: 'a.webp' }, media: [{ file: 'm.webp' }] } });
    const again = vi.fn(async () => null);
    const html = await card('::xpost{id=42 user=b4b4r07}', { cache: store, fetchTweet: again, images: store1 });
    expect(again).not.toHaveBeenCalled();
    expect(html).toContain('Babarot');
  });

  it('leaves a post that cannot be read as a quote linking to it, and does not ask again within the retry period', async () => {
    const store = memoryStore<Entries>({});
    const fetchTweet = vi.fn(async () => null);
    const html = await card('::xpost{id=7 user=someone}', { cache: store, fetchTweet });
    expect(html).toBe('<blockquote class="xpost-missing"><a href="https://x.com/someone/status/7">https://x.com/someone/status/7</a></blockquote>');
    await card('::xpost{id=7 user=someone}', { cache: store, fetchTweet });
    expect(fetchTweet).toHaveBeenCalledTimes(1);
  });

  it('draws a card without pictures when none can be saved', async () => {
    const html = await card('::xpost{id=42 user=b4b4r07}', { images: { has: () => false, save: async () => null } });
    expect(html).toContain('xpost-card-text');
    expect(html).not.toContain('<img');
  });

  it('draws a post read without an avatar or counts, and does not try to save the missing picture', async () => {
    const { likes, replies, ...rest } = tweet;
    const store = memoryStore<Entries>({});
    const saver = images();
    const html = await card('::xpost{id=42 user=b4b4r07 stats=true}', { cache: store, images: saver, fetchTweet: async () => ({ ...rest, avatar: '', media: [] }) });
    expect(html).toContain('Babarot');
    expect(html).not.toMatch(/<img|likes|replies/);
    expect(saver.saved).toEqual([]);
    expect(store.read()['42']).not.toHaveProperty('imageFailedAt');
  });

  const reply: Tweet = { ...tweet, id: '43', user: 'someone', name: 'Someone', text: [{ text: 'Reply' }], media: [], replyTo: { id: '42', user: 'b4b4r07' } };
  const thread = async (id: string) => (id === '43' ? reply : tweet);

  it('draws a reply under the post it replies to as two side cards by default (parent=cards)', async () => {
    const html = await card('::xpost{id=43 user=someone}', { fetchTweet: thread });
    expect(html).toMatch(/^<div class="xpost-pair not-prose"><figure class="xpost-card xpost-card-side not-prose">.*Hello .*<\/figure><div class="xpost-pair-reply"><figure class="xpost-card xpost-card-side not-prose">.*Reply.*<\/figure><\/div><\/div>$/);
  });

  it('draws both in one card with parent=thread, stack unless quote is asked for', async () => {
    const html = await card('::xpost{id=43 user=someone parent=thread}', { fetchTweet: thread });
    expect(html).toMatch(/^<figure class="xpost-card xpost-card-stack xpost-card-thread not-prose"><div class="xpost-card-body"><div class="xpost-entry">/);
    // the line only under the post replied to; the avatar in the rail, not in the head
    expect(html.match(/xpost-entry-line/g)).toHaveLength(1);
    expect(html).toMatch(/<div class="xpost-entry-rail"><img class="xpost-card-avatar"[^>]*><span class="xpost-entry-line"><\/span><\/div><div class="xpost-entry-main"><div class="xpost-card-head"><span class="xpost-card-who">/);
    expect(html.indexOf('Hello ')).toBeLessThan(html.indexOf('Reply'));
    expect(await card('::xpost{id=43 user=someone parent=thread layout=quote}', { fetchTweet: thread })).toContain('xpost-card xpost-card-quote xpost-card-thread');
  });

  it('puts the post replied to, cut short, above the reply\'s head with parent=snippet', async () => {
    const html = await card('::xpost{id=43 user=someone parent=snippet layout=stack}', {
      fetchTweet: thread,
      localize: () => ({ locale: 'ja', labels: { likes: '', replies: '', replyingTo: '{user} への返信' } }),
    });
    expect(html).toMatch(/^<figure class="xpost-card xpost-card-stack not-prose"><div class="xpost-card-body"><div class="xpost-card-replyto"><span><a href="https:\/\/x.com\/b4b4r07\/status\/42"[^>]*>@b4b4r07<\/a> への返信<\/span><span class="xpost-card-replyto-text">Hello example.com<\/span><\/div><div class="xpost-card-head">/);
    expect(html).not.toContain('Babarot');
  });

  it('draws the reply alone with parent=false, or when the post it replies to cannot be read', async () => {
    const alone = await card('::xpost{id=43 user=someone parent=false layout=quote}', { fetchTweet: thread });
    expect(alone).toMatch(/^<figure class="xpost-card xpost-card-quote not-prose">/);
    expect(alone).not.toContain('Hello ');
    const missing = await card('::xpost{id=43 user=someone parent=thread}', { fetchTweet: async (id: string) => (id === '43' ? reply : null) });
    expect(missing).toMatch(/^<figure class="xpost-card xpost-card-side not-prose">/);
  });

  it('leaves parent= alone on a post that is not a reply', async () => {
    expect(await card('::xpost{id=42 user=b4b4r07 layout=quote}')).toMatch(/^<figure class="xpost-card xpost-card-quote not-prose">/);
    expect(await card('::xpost{id=42 user=b4b4r07 parent=thread}')).toMatch(/^<figure class="xpost-card xpost-card-side not-prose">/);
  });

  it('fails the build on a layout parent= does not take', async () => {
    await expect(card('::xpost{id=43 user=someone layout=quote}', { fetchTweet: thread })).rejects.toThrow(
      'post.md:1: ::xpost someone/43 is a reply, drawn as parent=cards, which takes no layout: quote (use parent=thread, parent=snippet or parent=false)',
    );
    await expect(card('::xpost{id=43 user=someone parent=cards layout=side}', { fetchTweet: thread })).rejects.toThrow('parent=cards, which takes no layout: side');
    // thread and side: known from the attributes, before the post is read
    const fetchTweet = vi.fn(async (id: string) => (id === '43' ? reply : tweet));
    await expect(card('::xpost{id=43 user=someone parent=thread layout=side}', { fetchTweet })).rejects.toThrow('post.md:1: ::xpost parent=thread takes layout=stack or quote: side');
    expect(fetchTweet).not.toHaveBeenCalled();
    await expect(card('::xpost{id=43 user=someone parent=nested}', { fetchTweet: thread })).rejects.toThrow('post.md:1: ::xpost parent= is one of cards, thread, snippet, false: nested');
  });

  it('fails the build on a missing attribute or an unknown layout, naming the line', async () => {
    await expect(card('text\n\n::xpost{user=x}')).rejects.toThrow('post.md:3: ::xpost needs id=...');
    await expect(card('::xpost{id=1}')).rejects.toThrow('post.md:1: ::xpost needs user=...');
    await expect(card('::xpost{id=1 user=x layout=big}')).rejects.toThrow('post.md:1: ::xpost layout= is one of side, stack, quote: big');
  });
});
