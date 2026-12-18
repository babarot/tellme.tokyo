import { describe, expect, it } from 'vitest';
import { completeQuery, frontMatter, fzfItem, hint, lint, parse, query, select, toPost, tsv, urlPath, type Filter, type Post } from './post.ts';

describe('frontMatter', () => {
  it('reads scalars, quoted or not', () => {
    const fm = frontMatter('---\ntitle: "Hello"\ndate: 2026-09-27\ndraft: true\nslug: \'s\'\n---\nbody\n');
    expect(fm).toEqual({ title: 'Hello', date: '2026-09-27', draft: 'true', slug: 's' });
  });

  it('reads inline lists', () => {
    expect(frontMatter('---\ntags: ["go", \'zsh\', cli]\n---\n').tags).toEqual(['go', 'zsh', 'cli']);
    expect(frontMatter('---\ntags: []\n---\n').tags).toEqual([]);
  });

  it('reads block lists, indented or not', () => {
    const fm = frontMatter('---\ntags:\n- go\n  - "hcl"\ndraft: true\n---\n');
    expect(fm).toEqual({ tags: ['go', 'hcl'], draft: 'true' });
  });

  it('drops comments after unquoted values only', () => {
    const fm = frontMatter('---\ndraft: true # for now\ntitle: "Issue #1"\nslug: "s" # old\n---\n');
    expect(fm).toEqual({ draft: 'true', title: 'Issue #1', slug: 's' });
  });

  it('keeps colons inside values', () => {
    expect(frontMatter('---\ntitle: "Go: a tour"\ndate: "2018-07-23T14:35:00+09:00"\n---\n')).toEqual({
      title: 'Go: a tour',
      date: '2018-07-23T14:35:00+09:00',
    });
  });

  it('reads nothing without a front matter block', () => {
    expect(frontMatter('# title\n\ntitle: no\n')).toEqual({});
  });

  it('stops at the closing ---, at the end of the file too', () => {
    expect(frontMatter('---\ntitle: a\n---')).toEqual({ title: 'a' });
    expect(frontMatter('---\ntitle: a\n---\n\n---\ntitle: b\n')).toEqual({ title: 'a' });
  });
});

describe('toPost', () => {
  const post = (fm: string) => toPost('p/index.md', `---\ntitle: t\ndate: "2019-02-19T21:40:24+09:00"\n${fm}---\n`);

  it('takes the day from the date', () => {
    expect(post('').date).toBe('2019-02-19');
  });

  it('is published unless draft or hidden, and hidden wins over draft', () => {
    expect(post('').state).toBe('published');
    expect(post('draft: false\n').state).toBe('published');
    expect(post('draft: true\n').state).toBe('draft');
    expect(post('hidden: true\n').state).toBe('hidden');
    expect(post('draft: true\nhidden: true\n').state).toBe('hidden');
  });

  it('has no tags when tags is missing or not a list', () => {
    expect(post('').tags).toEqual([]);
    expect(post('tags: go\n').tags).toEqual([]);
  });
});

describe('urlPath', () => {
  it("is the date's day and the folder's name, as the site makes it", () => {
    expect(urlPath('content/post/2016/2179/index.md', '---\ndate: "2016-09-20T00:00:00+09:00"\n---\n')).toBe('/post/2016/09/20/2179/');
  });

  it("takes the slug over the folder's name", () => {
    expect(urlPath('content/post/2026/x/index.mdx', '---\ndate: 2026-10-01\nslug: ai-agent-first-dotfiles\n---\n')).toBe(
      '/post/2026/10/01/ai-agent-first-dotfiles/',
    );
  });
});

describe('select', () => {
  const posts: Post[] = [
    { path: 'a', date: '2019-02-15', title: 'B', state: 'draft', tags: ['go'] },
    { path: 'b', date: '2023-06-30', title: 'A', state: 'published', tags: ['go', 'hcl'] },
    { path: 'c', date: '2023-07-01', title: 'C', state: 'hidden', tags: ['hcl'] },
    { path: 'd', date: '2026-01-01', title: 'D', state: 'draft', tags: [] },
  ];
  const all: Filter = { states: new Set(['draft', 'published', 'hidden']), tags: [], sort: 'date', reverse: false };
  const paths = (f: Partial<Filter>) => select(posts, { ...all, ...f }).map((p) => p.path);

  it('sorts newest first by default, by title, and reversed', () => {
    expect(paths({})).toEqual(['d', 'c', 'b', 'a']);
    expect(paths({ sort: 'title' })).toEqual(['b', 'a', 'c', 'd']);
    expect(paths({ reverse: true })).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps the posts in any of the states', () => {
    expect(paths({ states: new Set(['draft']) })).toEqual(['d', 'a']);
    expect(paths({ states: new Set(['published', 'hidden']) })).toEqual(['c', 'b']);
  });

  it('keeps the posts with every tag', () => {
    expect(paths({ tags: ['go'] })).toEqual(['b', 'a']);
    expect(paths({ tags: ['go', 'hcl'] })).toEqual(['b']);
  });

  it('compares dates as prefixes, so a year or a month covers all of it', () => {
    expect(paths({ since: '2023' })).toEqual(['d', 'c', 'b']);
    expect(paths({ until: '2023-06' })).toEqual(['b', 'a']);
    expect(paths({ since: '2023-06', until: '2023-07-01' })).toEqual(['c', 'b']);
  });

  it('keeps the posts grep: found', () => {
    expect(paths({ matched: new Set(['a', 'c']) })).toEqual(['c', 'a']);
    expect(paths({ matched: new Set() })).toEqual([]);
  });

  it('leaves the input as it was', () => {
    select(posts, all);
    expect(posts.map((p) => p.path)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('query', () => {
  it('defaults to drafts and published posts, newest first, with no words', () => {
    expect(query([])).toEqual({
      filter: { states: new Set(['draft', 'published']), tags: [], sort: 'date', reverse: false },
      words: [],
      errors: [],
    });
  });

  it('takes the states asked for, or all of them, cut short or not', () => {
    expect(query(['is:hidden']).filter.states).toEqual(new Set(['hidden']));
    expect(query(['is:d', 'is:pub']).filter.states).toEqual(new Set(['draft', 'published']));
    expect(query(['is:all', 'is:draft']).filter.states).toEqual(new Set(['draft', 'published', 'hidden']));
  });

  it('checks every state unless one is asked for', () => {
    expect(query([], 'check').filter.states).toEqual(new Set(['draft', 'published', 'hidden']));
    expect(query(['is:draft'], 'check').filter.states).toEqual(new Set(['draft']));
  });

  it('collects tags, dates, grep and sort, and leaves the other words to fzf', () => {
    const q = query(['tag:go nix', 'tag:hcl', 'since:2023-06', 'until:2024', 'grep:foo', 'sort:-t', 'zsh', 'foo:bar']);
    expect(q.filter).toMatchObject({ tags: ['go', 'hcl'], since: '2023-06', until: '2024', sort: 'title', reverse: true });
    expect(q.grep).toBe('foo');
    expect(q.words).toEqual(['nix', 'zsh', 'foo:bar']);
  });

  it('skips qualifiers still being typed, and reports the ones that mean nothing', () => {
    expect(query(['tag:', 'is:']).errors).toEqual([]);
    expect(query(['is:x', 'sort:size', 'since:last']).errors).toEqual(['unknown state: x', 'unknown sort: size', 'not a date: last']);
  });
});

describe('hint', () => {
  const tags = () => ['go', 'nix', 'node'];

  it('lists the qualifiers unless one is being typed', () => {
    expect(hint('', tags, 80)).toBe('is: tag: since: until: grep: sort:');
    expect(hint('gomi is:draft ', tags, 80)).toBe('is: tag: since: until: grep: sort:');
  });

  it('lists the values that fit what is typed, or what the value is', () => {
    expect(hint('gomi is:', tags, 80)).toBe('is: draft published hidden all');
    expect(hint('tag:n', tags, 80)).toBe('tag: nix node');
    expect(hint('tag:x', tags, 80)).toBe('tag: (none)');
    expect(hint('grep:', tags, 80)).toBe('grep: a pattern for rg');
  });

  it('wraps at the width', () => {
    expect(hint('', tags, 14)).toBe('is: tag:\nsince: until:\ngrep: sort:');
  });
});

describe('completeQuery', () => {
  const tags = () => ['go', 'nix', 'node'];

  it('completes a value that only one fits, and starts the next word', () => {
    expect(completeQuery('gomi is:d', tags)).toBe('gomi is:draft ');
    expect(completeQuery('tag:ni', tags)).toBe('tag:nix ');
  });

  it('completes as far as the values agree', () => {
    expect(completeQuery('tag:k', () => ['kubernetes-configmaps', 'kubernetes-secrets'])).toBe('tag:kubernetes-');
    expect(completeQuery('tag:n', tags)).toBeUndefined();
    expect(completeQuery('sort:-', tags)).toBeUndefined();
    expect(completeQuery('sort:t', tags)).toBe('sort:title ');
  });

  it('leaves Tab to fzf when no qualifier is being typed or no value fits', () => {
    expect(completeQuery('gomi', tags)).toBeUndefined();
    expect(completeQuery('is:draft ', tags)).toBeUndefined();
    expect(completeQuery('since:20', tags)).toBeUndefined();
    expect(completeQuery('tag:x', tags)).toBeUndefined();
  });
});

describe('parse', () => {
  it('takes the command, the query after it, and TSV by default', () => {
    const args = parse(['edit', 'is:draft', 'nix', '--no-fzf']);
    expect(args).toMatchObject({ command: 'edit', terms: ['is:draft', 'nix'], format: 'tsv', noFzf: true, fix: false });
  });

  it('reads -h, --help and --fix', () => {
    expect(parse(['-h']).help).toBe(true);
    expect(parse(['--help']).help).toBe(true);
    expect(parse(['check', '--fix']).fix).toBe(true);
  });

  it('rejects unknown options and values', () => {
    expect(() => parse(['ls', '--draft'])).toThrow(/--draft/);
    expect(() => parse(['ls', '--format', 'csv'])).toThrow('unknown format: csv');
  });
});

describe('tsv', () => {
  it('lists every field, the path first', () => {
    const p: Post = { path: 'a/index.md', date: '2026-01-01', title: 'T', state: 'draft', tags: ['go', 'nix'] };
    expect(tsv(p)).toBe('a/index.md\t2026-01-01\tdraft\tT\tgo,nix');
  });
});

describe('fzfItem', () => {
  it('gives fzf the path to hide and hand back, then the date, and the title on a second line', () => {
    const p: Post = { path: 'a/index.md', date: '2026-01-01', title: 'T', state: 'draft', tags: ['go', 'nix'] };
    expect(fzfItem(p)).toBe('a/index.md\t2026-01-01\nT');
  });
});

describe('lint', () => {
  const full = '---\ntitle: t\ndate: 2026-10-02\ndescription: ""\ndraft: false\nhidden: false\ntoc: false\ntags: []\n---\nbody\n';

  it('finds nothing in a full front matter in order', () => {
    expect(lint(full)).toEqual({ problems: [], fixed: full });
    const slug = full.replace('date: 2026-10-02\n', 'date: 2026-10-02\nslug: s\n');
    expect(lint(slug).problems).toEqual([]);
  });

  it('adds the missing keys with their defaults, slug aside', () => {
    const { problems, fixed } = lint('---\ntitle: t\ndate: 2026-10-02\ndraft: true\n---\nbody\n');
    expect(problems).toEqual(['description: missing', 'hidden: missing', 'toc: missing', 'tags: missing']);
    expect(fixed).toBe(full.replace('draft: false', 'draft: true'));
  });

  it('puts the keys in order, each with its lines as written', () => {
    const { problems, fixed } = lint(
      '---\ntags:\n  - go\n  - "nix"\ntoc: true\ntitle: "a: b"\ndate: "2018-01-01T00:00:00+09:00"\ndescription: \'d\'\ndraft: false\nhidden: false\n---\nbody\n',
    );
    expect(problems).toEqual(['keys out of order (title, date, slug, description, draft, hidden, toc, tags, then the others)']);
    expect(fixed).toBe(
      '---\ntitle: "a: b"\ndate: "2018-01-01T00:00:00+09:00"\ndescription: \'d\'\ndraft: false\nhidden: false\ntoc: true\ntags:\n  - go\n  - "nix"\n---\nbody\n',
    );
    expect(lint(fixed).problems).toEqual([]);
  });

  it('keeps unknown keys, last, and goes on reporting them', () => {
    const { problems, fixed } = lint(full.replace('title: t\n', 'medium:\n  - tellme.tokyo\ntitle: t\n'));
    expect(problems).toEqual(['medium: not in the schema', 'keys out of order (title, date, slug, description, draft, hidden, toc, tags, then the others)']);
    expect(fixed).toBe(full.replace('tags: []\n', 'tags: []\nmedium:\n  - tellme.tokyo\n'));
    expect(lint(fixed).problems).toEqual(['medium: not in the schema']);
  });

  it('leaves what it cannot fix to a person', () => {
    expect(lint('body\n')).toEqual({ problems: ['no front matter'], fixed: 'body\n' });
    expect(lint(full.replace('title: t\n', '')).problems).toEqual(['title: missing (no default)']);
    const twice = full.replace('toc: false\n', 'toc: false\ntoc: true\n');
    expect(lint(twice)).toEqual({ problems: ['toc: twice'], fixed: twice });
  });
});
