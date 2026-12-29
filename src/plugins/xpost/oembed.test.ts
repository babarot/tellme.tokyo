import { describe, expect, it, vi } from 'vitest';
import { fetchTweet } from './fetch';
import { dateOf, expandLinks, htmlSegments, parseOembed } from './oembed';

const id = '2105225009363128796';
// The shape publish.x.com/oembed answers with (trimmed)
const json = {
  author_name: 'Babarot',
  author_url: 'https://x.com/b4b4r07',
  html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">A &amp; B<br>see <a href="https://t.co/abc">https://t.co/abc</a> now <a href="https://t.co/pic">pic.twitter.com/pic</a></p>&mdash; Babarot (@b4b4r07) <a href="https://x.com/b4b4r07/status/1">September 30, 2026</a></blockquote>',
};

describe('parseOembed', () => {
  it('reads the text with its links, the name and the date', () => {
    expect(parseOembed(id, json)).toEqual({
      id,
      user: 'b4b4r07',
      name: 'Babarot',
      avatar: '',
      date: '2026-09-30T09:15:30.078Z',
      text: [
        { text: 'A & B\nsee ' },
        { text: 't.co/abc', href: 'https://t.co/abc' },
        { text: ' now ' },
        { text: 'pic.twitter.com/pic', href: 'https://t.co/pic' },
      ],
      media: [],
    });
  });

  it('is null for what is not a post', () => {
    expect(parseOembed(id, {})).toBeNull();
    expect(parseOembed(id, null)).toBeNull();
    expect(parseOembed('20', json)).toBeNull();
  });
});

it('dateOf reads the time from an id, and not from one made before ids held it', () => {
  expect(dateOf('2129117633098424626')).toBe('2026-12-05T07:36:15.480Z');
  expect(dateOf('20')).toBeNull();
});

it('htmlSegments links only to web pages, and unescapes once', () => {
  expect(htmlSegments('<a href="javascript:x">go</a> &amp;lt; &#39;')).toEqual([{ text: 'go' }, { text: " &lt; '" }]);
});

it('expandLinks writes links as what they lead to, and drops the one to a quoted post at the end', () => {
  const targets = new Map([
    ['https://t.co/a', 'https://crit.md/'],
    ['https://t.co/pic', 'https://twitter.com/me/status/1/photo/1'],
    ['https://t.co/q', 'https://twitter.com/other/status/2'],
    ['https://t.co/lost', ''],
  ]);
  const link = (name: string, text = `t.co/${name}`) => ({ text, href: `https://t.co/${name}` });
  expect(expandLinks([link('a'), { text: ' and ' }, link('lost'), { text: ' ' }, link('q')], targets)).toEqual([
    { text: 'crit.md', href: 'https://crit.md/' },
    { text: ' and ' },
    link('lost'),
    { text: '' },
  ]);
  expect(expandLinks([link('pic', 'pic.twitter.com/pic')], targets)).toEqual([link('pic', 'pic.twitter.com/pic')]);
});

describe('fetchTweet', () => {
  const answers = (widget: Response) => vi.fn(async (url: any) => (String(url).includes('syndication') ? widget : Response.json(json)));

  it('asks oEmbed when the widget endpoint refuses', async () => {
    const get = answers(Response.json({ error: 'Forbidden.' }, { status: 403 }));
    expect(await fetchTweet(id, { fetch: get as any })).toMatchObject({ user: 'b4b4r07', name: 'Babarot' });
  });

  it('is null when neither can read it', async () => {
    expect(await fetchTweet(id, { fetch: (async () => new Response('', { status: 404 })) as any })).toBeNull();
  });
});
