import { describe, expect, it } from 'vitest';
import { parseDocument } from 'yaml';
import { newPostText, postPath, SLUG, today, yamlString } from './new-post';

describe('newPostText', () => {
  it('starts a draft with the keys in the schema order', () => {
    expect(newPostText({ title: 'ブラウザから記事を書けるようにした', slug: 'browser-editor', date: '2026-12-10' })).toBe(
      '---\ntitle: ブラウザから記事を書けるようにした\ndate: 2026-12-10\nslug: browser-editor\ndescription: ""\ndraft: true\nhidden: false\ntoc: false\ntags: []\n---\n\n',
    );
  });
});

// as the blog reads front matter (@astrojs/internal-helpers parseYaml)
const read = (yaml: string) => parseDocument(yaml, { customTags: ['timestamp'], merge: true, schema: 'core' }).toJS();

const TRICKY = ['A: B', '#1 のこと', 'true', 'True', 'NULL', '~', '2026', '123', '0xFF', '0o17', '1e3', '+1', '-1', '.5', '.inf', '.NaN', '1_000',
  '2026-01-01', '2026-01-01 00:00:00', '- list', '"quoted"', "'single'", 'a # b', 'ends with colon:', '[x] done', '{a}', '*ref', '&anchor', '!tag',
  '|', '>', '%x', '@x', '`x`', '?', ' lead', 'trail ', 'tab\there', 'line\nbreak', 'back\\slash', 'emoji 🍣', '2026年に作ったもの', ''];

describe('yamlString', () => {
  it('writes every string so the blog reads it back as that string', () => {
    for (const s of ['ブラウザから記事を書けるようにした', 'Gist で plan を管理する', 'CLAUDE.mdとrulesの使い分け (2026.3)', 'browser-editor', 'v1.2', ...TRICKY])
      expect(read(`k: ${yamlString(s)}`), s).toEqual({ k: s });
  });

  it('holds for random strings of the characters YAML cares about', () => {
    const chars = [...'aZ09 -_.:#~!&*?|>%@`\'"[]{},+\t\\あ'];
    let seed = 1;
    const rand = (n: number) => ((seed = (seed * 48271) % 2147483647), seed % n);
    for (let i = 0; i < 5000; i++) {
      const s = Array.from({ length: 1 + rand(8) }, () => chars[rand(chars.length)]).join('');
      expect(read(`k: ${yamlString(s)}`), JSON.stringify(s)).toEqual({ k: s });
    }
  });

  it('leaves the usual titles and slugs plain, as the posts write them', () => {
    expect(yamlString('Gist で plan を管理する')).toBe('Gist で plan を管理する');
    expect(yamlString('2026年に作ったもの')).toBe('2026年に作ったもの');
    expect(yamlString('browser-editor')).toBe('browser-editor');
    expect(yamlString('A: B')).toBe('"A: B"');
    expect(yamlString('2179')).toBe('"2179"');
  });
});

describe('a new post', () => {
  it('has a title and a slug the blog reads as strings', () => {
    for (const [title, slug] of [['0xFF', '123'], ['true', 'null'], ['ブラウザ', 'true'], ['1e3', '1.0']]) {
      const fm = read(newPostText({ title, slug, date: '2026-12-10' }).split('---')[1]);
      expect(fm.title).toBe(title);
      expect(fm.slug).toBe(slug);
    }
  });
});

describe('today', () => {
  it('is the day in Japan', () => {
    expect(today(new Date('2026-12-09T15:30:00Z'))).toBe('2026-12-10');
    expect(today(new Date('2026-12-09T14:30:00Z'))).toBe('2026-12-09');
  });
});

describe('postPath', () => {
  it('puts a new post in its own folder as index.mdx', () => {
    expect(postPath('2026', 'browser-editor')).toBe('content/post/2026/browser-editor/index.mdx');
    expect(SLUG.test('browser-editor')).toBe(true);
    expect(SLUG.test('Browser')).toBe(false);
    expect(SLUG.test('../x')).toBe(false);
  });
});
