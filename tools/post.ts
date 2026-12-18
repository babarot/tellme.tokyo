// Lists the posts in content/post by their front matter, and opens the ones
// picked with fzf in $EDITOR or the browser. Usage: mise run post --help
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { parseArgs } from 'node:util';

const USAGE = `Usage:
  mise run post ls    [query...] [--format tsv|json|path]
  mise run post edit  [query...] [--no-fzf]
  mise run post open  [query...] [--no-fzf]
  mise run post tags  [query...]
  mise run post check [query...] [--fix]

ls prints the posts that match the query, and tags their tags. edit lets you
pick them with fzf (Tab for several) and opens them in $EDITOR (nvim when
unset); the query is fzf's first input and can be changed there, qualifiers
included, and --no-fzf opens every post that matches it. open picks them the
same way and opens them in the browser on the running dev server (mise run dev).

check reports what is wrong with the posts' front matter (missing keys, keys
not in the schema, keys out of order) and exits 1 if anything is; it looks at
every state unless one is asked for. --fix adds the missing keys with their
defaults and puts the keys in order, keeping each value as written.

Query: words are matched fuzzily against the date and the title, as fzf does;
these qualifiers filter and sort (a value may be cut short where it is
unambiguous: is:d, sort:t):
  is:draft, is:published, is:hidden  by state (any of them); default: draft and published (check: all)
  is:all                             every state, hidden too
  tag:<name>                         has the tag (repeated: all of them)
  since:<date>, until:<date>         by date, as a prefix: 2020, 2023-06, 2023-06-01
  grep:<pattern>                     the source matches (rg)
  sort:date, sort:title              default: date, newest first; sort:-date, sort:-title reverse it

  -h, --help                         show this help`;

const ROOT = path.resolve(import.meta.dirname, '..');
const POSTS = path.join(ROOT, 'content/post');
const STATES = ['draft', 'published', 'hidden'] as const;

export type State = (typeof STATES)[number];

export type Post = {
  path: string; // relative to the working directory, as fzf and the editor get it
  date: string;
  title: string;
  state: State;
  tags: string[];
};

export type Filter = {
  states: Set<State>;
  tags: string[];
  since?: string;
  until?: string;
  matched?: Set<string>; // paths that --grep found
  sort: 'date' | 'title';
  reverse: boolean;
};

// Reads the subset of YAML that front matter uses here (see the schema in
// src/content.config.ts): scalars, quoted or not, and lists, inline
// (["a", "b"]) or one "- item" per line.
export function frontMatter(source: string): Record<string, string | string[]> {
  const block = source.match(/^---\n([\s\S]*?)\n---(\n|$)/)?.[1] ?? '';
  const data: Record<string, string | string[]> = {};
  let list: string[] | undefined;
  for (const line of block.split('\n')) {
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && list) {
      list.push(scalar(item[1]));
      continue;
    }
    const pair = line.match(/^([A-Za-z_]\w*):\s*(.*)$/);
    if (!pair) continue;
    const [, key, value] = pair;
    if (value === '') {
      list = data[key] = [];
    } else if (value.startsWith('[')) {
      list = undefined;
      data[key] = value
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map((s) => scalar(s.trim()))
        .filter(Boolean);
    } else {
      list = undefined;
      data[key] = scalar(value);
    }
  }
  return data;
}

// A quoted value as written inside its quotes; an unquoted one up to a comment
function scalar(s: string): string {
  return s.match(/^(["'])(.*)\1\s*(#.*)?$/)?.[2] ?? s.replace(/\s+#.*$/, '');
}

// The keys a post's front matter has, in this order: those of the schema in
// src/content.config.ts. slug is optional (the folder name otherwise); title
// and date have no default; the others get the schema's default when missing.
export const KEYS = ['title', 'date', 'slug', 'description', 'draft', 'hidden', 'toc', 'tags'] as const;
const DEFAULTS: Record<string, string> = {
  description: 'description: ""',
  draft: 'draft: false',
  hidden: 'hidden: false',
  toc: 'toc: false',
  tags: 'tags: []',
};

// What is wrong with a post's front matter, and the source with what can be
// fixed fixed: missing keys added with their defaults, and the keys put in
// order. Each key keeps its lines as written; unknown keys go last. What is
// left in lint(fixed).problems needs a person (a key twice is never fixed).
export function lint(source: string): { problems: string[]; fixed: string } {
  const m = source.match(/^---\n([\s\S]*?)\n---(\n|$)/);
  if (!m) return { problems: ['no front matter'], fixed: source };
  const problems: string[] = [];
  const blocks = new Map<string, string[]>();
  const lead: string[] = []; // lines before the first key
  let last = lead;
  for (const line of m[1].split('\n')) {
    const key = line.match(/^([A-Za-z_]\w*):/)?.[1];
    if (!key) last.push(line); // a list item, or a blank line
    else if (blocks.has(key)) problems.push(`${key}: twice`);
    else blocks.set(key, (last = [line]));
  }
  // an unknown key ranks after every known one
  const rank = (k: string) => {
    const i = (KEYS as readonly string[]).indexOf(k);
    return i < 0 ? KEYS.length : i;
  };
  const written = [...blocks.keys()];
  written.filter((k) => rank(k) === KEYS.length).forEach((k) => problems.push(`${k}: not in the schema`));
  if (written.some((k, i) => i > 0 && rank(k) < rank(written[i - 1])))
    problems.push(`keys out of order (${KEYS.join(', ')}, then the others)`);
  for (const k of KEYS) {
    if (blocks.has(k) || k === 'slug') continue;
    problems.push(DEFAULTS[k] ? `${k}: missing` : `${k}: missing (no default)`);
    if (DEFAULTS[k]) blocks.set(k, [DEFAULTS[k]]);
  }
  if (problems.some((p) => p.endsWith(': twice'))) return { problems, fixed: source };
  const order = [...KEYS.filter((k) => blocks.has(k)), ...written.filter((k) => rank(k) === KEYS.length)];
  const lines = [...lead, ...order.flatMap((k) => blocks.get(k)!)];
  return { problems, fixed: `---\n${lines.join('\n')}\n---${m[2]}${source.slice(m[0].length)}` };
}

// A post from its source; hidden wins over draft, as it is never built
export function toPost(file: string, source: string): Post {
  const fm = frontMatter(source);
  return {
    path: file,
    date: String(fm.date ?? '').slice(0, 10),
    title: String(fm.title ?? ''),
    state: fm.hidden === 'true' ? 'hidden' : fm.draft === 'true' ? 'draft' : 'published',
    tags: Array.isArray(fm.tags) ? fm.tags : [],
  };
}

export function select(posts: Post[], f: Filter): Post[] {
  const selected = posts
    .filter((p) => f.states.has(p.state))
    .filter((p) => f.tags.every((t) => p.tags.includes(t)))
    .filter((p) => !f.since || p.date.slice(0, f.since.length) >= f.since)
    .filter((p) => !f.until || p.date.slice(0, f.until.length) <= f.until)
    .filter((p) => !f.matched || f.matched.has(p.path));
  if (f.sort === 'date') selected.sort((a, b) => b.date.localeCompare(a.date));
  else selected.sort((a, b) => a.title.localeCompare(b.title));
  if (f.reverse) selected.reverse();
  return selected;
}

export const tsv = (p: Post) => [p.path, p.date, p.state, p.title, p.tags.join(',')].join('\t');

// The post's URL path, as src/lib/posts.ts makes it: the date's day, then the
// slug or else the folder's name
export function urlPath(file: string, source: string): string {
  const fm = frontMatter(source);
  const [y, m, d] = String(fm.date ?? '').slice(0, 10).split('-');
  const slug = fm.slug ? String(fm.slug) : path.basename(path.dirname(file));
  return `/post/${y}/${m}/${d}/${slug}/`;
}

// What fzf gets for a post: the path (hidden, handed back for the editor),
// then the date and, on a second line, the title
export const fzfItem = (p: Post) => `${p.path}\t${p.date}\n${p.title}`;

function readPosts(): Post[] {
  return fs
    .readdirSync(POSTS, { recursive: true, encoding: 'utf8' })
    .filter((f) => /(^|\/)index\.mdx?$/.test(f))
    .map((f) => {
      const file = path.join(POSTS, f);
      return toPost(path.relative(process.cwd(), file), fs.readFileSync(file, 'utf8'));
    });
}

// Files under content/post whose source matches the pattern
function grep(pattern: string): Set<string> {
  const rg = spawnSync('rg', ['--files-with-matches', '--glob', 'index.md', '--glob', 'index.mdx', '--regexp', pattern, POSTS], {
    encoding: 'utf8',
  });
  if (rg.error) fail(`rg: ${rg.error.message}`);
  if (rg.status === 2) fail(rg.stderr.trim());
  return new Set(rg.stdout.split('\n').filter(Boolean).map((f) => path.relative(process.cwd(), f)));
}

// fzf's own matching of the words, keeping the order of the posts
function fuzzy(list: Post[], words: string[]): Post[] {
  if (!words.length) return list;
  const fzf = spawnSync('fzf', ['--filter', words.join(' '), '--no-sort', '--read0', '--print0', '--delimiter=\t', '--with-nth=2..'], {
    input: list.map(fzfItem).join('\0'),
    encoding: 'utf8',
  });
  if (fzf.error) fail(`fzf: ${fzf.error.message}`);
  const found = new Set(fzf.stdout.split('\0').map((item) => item.split('\t')[0]));
  return list.filter((p) => found.has(p.path));
}

// The tags of the posts that the query, but for the word being typed, selects
const tagsOf = (list: Post[], q: string, command?: string) => () => {
  const rest = query([q.replace(/\S*$/, '')], command);
  if (rest.grep !== undefined) rest.filter.matched = grep(rest.grep);
  return [...new Set(select(list, rest.filter).flatMap((p) => p.tags))].sort();
};

// The posts picked with fzf (none when cancelled). The posts are read once,
// and a server on localhost answers fzf while you type, through curl: on a
// change of the query, fzf lists again the posts its qualifiers select (only
// when they changed) and searches the words left.
async function pick(command: string, terms: string[]): Promise<string[]> {
  const all = readPosts();
  let items = '';
  let shown: string | undefined; // the qualifiers of the posts fzf lists
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const q = url.searchParams.get('q') ?? '';
    const parsed = query([q], command);
    let body = '';
    if (url.pathname === '/change') {
      const { matched: _, ...filter } = parsed.filter;
      const key = JSON.stringify({ ...filter, states: [...filter.states], grep: parsed.grep });
      body = `search:${parsed.words.join(' ')}`;
      if (key !== shown) {
        shown = key;
        if (parsed.grep !== undefined) parsed.filter.matched = grep(parsed.grep);
        items = select(all, parsed.filter).map(fzfItem).join('\0');
        body = `reload-sync(${curl('/items')})+${body}`;
      }
    } else if (url.pathname === '/items') body = items;
    else if (url.pathname === '/hint') {
      // as wide as the list beside the preview
      const width = Math.max(20, Math.floor(Number(url.searchParams.get('w') || 80) * 0.4) - 4);
      body = hint(q, tagsOf(all, q, command), width);
    } else if (url.pathname === '/tab') {
      const completed = completeQuery(q, tagsOf(all, q, command));
      body = completed === undefined ? 'toggle+down' : `change-query:${completed}`;
    }
    res.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  const curl = (route: string, args = '') => `curl -sfG http://127.0.0.1:${port}${route}${args}`;
  const ask = (route: string) => curl(route, ' --data-urlencode q={q}');

  const fzf = spawn(
    'fzf',
    [
      '--multi',
      '--read0',
      '--delimiter=\t',
      '--with-nth=2..',
      '--accept-nth=1',
      '--gap',
      // a bar down both lines of the current post
      '--pointer=▌',
      `--query=${terms.join(' ')}`,
      '--ghost=is:draft tag:go since:2024 sort:title grep:…',
      `--bind=start,change:transform(${ask('/change')})+bg-transform-header(${ask('/hint')} --data-urlencode w=$FZF_COLUMNS)`,
      // Tab completes a qualifier being typed, and else marks the post as it does by default
      `--bind=tab:transform(${ask('/tab')})`,
      '--preview=bat --color=always --style=plain {1} 2>/dev/null || cat {1}',
      '--preview-window=right,60%,wrap',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  let out = '';
  fzf.stdout.setEncoding('utf8').on('data', (chunk) => (out += chunk));
  const status = await new Promise<number | null>((resolve, reject) => {
    fzf.on('error', (e) => reject(e));
    fzf.on('close', resolve);
  }).catch((e: Error) => fail(`fzf: ${e.message}`));
  server.close();
  // 1: nothing matched, 130: cancelled
  if (status !== 0) return [];
  return out.split('\n').filter(Boolean);
}

// The URL of the running dev server, from `astro dev status`
function devServer(): string {
  const status = spawnSync(path.join(ROOT, 'node_modules/.bin/astro'), ['dev', 'status'], { cwd: ROOT, encoding: 'utf8' });
  const url = `${status.stdout}${status.stderr}`.match(/running at (https?:\/\/\S+)/)?.[1];
  if (!url) fail('no dev server is running (mise run dev)');
  return url.replace(/\/$/, '');
}

function fail(message: string): never {
  console.error(`post: ${message}`);
  process.exit(2);
}

const OPTIONS = {
  format: { type: 'string', default: 'tsv' },
  'no-fzf': { type: 'boolean' },
  fix: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const;

export type Query = {
  filter: Filter;
  words: string[]; // what is left for fzf
  grep?: string;
  errors: string[]; // qualifiers that mean nothing; fzf's live query ignores them
};

// The value a word starts, when only one of them does
const complete = <T extends string>(values: readonly T[], prefix: string): T | undefined => {
  const found = values.filter((v) => v.startsWith(prefix));
  return prefix && found.length === 1 ? found[0] : values.find((v) => v === prefix);
};

const QUALIFIERS = ['is', 'tag', 'since', 'until', 'grep', 'sort'] as const;

// Splits a query into its qualifiers and the words left for fzf. A word whose
// key is not a qualifier (foo:bar) is a word; an empty qualifier (tag:) is
// skipped, so fzf's live query can be typed into.
export function query(terms: string[], command?: string): Query {
  const states = new Set<State>();
  const q: Query = {
    filter: { states, tags: [], sort: 'date', reverse: false },
    words: [],
    errors: [],
  };
  for (const term of terms.flatMap((t) => t.split(/\s+/)).filter(Boolean)) {
    const m = term.match(/^([a-z]+):(.*)$/);
    const key = m && (QUALIFIERS as readonly string[]).includes(m[1]) ? m[1] : undefined;
    if (!m || !key) {
      q.words.push(term);
      continue;
    }
    const value = m[2];
    if (!value) continue;
    if (key === 'is') {
      const s = complete([...STATES, 'all'] as const, value);
      if (s === 'all') STATES.forEach((x) => states.add(x));
      else if (s) states.add(s);
      else q.errors.push(`unknown state: ${value}`);
    } else if (key === 'tag') q.filter.tags.push(value);
    else if (key === 'since' || key === 'until') {
      if (/^[\d-]+$/.test(value)) q.filter[key] = value;
      else q.errors.push(`not a date: ${value}`);
    } else if (key === 'grep') q.grep = value;
    else {
      const by = complete(['date', 'title'] as const, value.replace(/^-/, ''));
      if (by) {
        q.filter.sort = by;
        q.filter.reverse = value.startsWith('-');
      } else q.errors.push(`unknown sort: ${value}`);
    }
  }
  if (!states.size) (command === 'check' ? STATES : (['draft', 'published'] as const)).forEach((s) => states.add(s));
  return q;
}

// The values a qualifier takes, for the hint and Tab in fzf; a hint where
// any value goes
function values(key: string, tags: () => string[]): string[] | string {
  if (key === 'is') return [...STATES, 'all'];
  if (key === 'sort') return ['date', 'title', '-date', '-title'];
  if (key === 'tag') return tags();
  if (key === 'grep') return 'a pattern for rg';
  return 'a date, as a prefix: 2020, 2023-06, 2023-06-01';
}

const commonPrefix = (words: string[]) =>
  words.reduce((a, b) => {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(0, i);
  });

// The qualifier being typed at the end of fzf's query, if any
function typing(q: string): { key: string; value: string } | undefined {
  const m = q.match(/(?:^|\s)([a-z]+):(\S*)$/);
  return m && (QUALIFIERS as readonly string[]).includes(m[1]) ? { key: m[1], value: m[2] } : undefined;
}

// What fzf's header shows for its query: the values of the qualifier being
// typed, or else the qualifiers, wrapped at the width
export function hint(q: string, tags: () => string[], width: number): string {
  const t = typing(q);
  let words: string[];
  if (!t) words = QUALIFIERS.map((k) => `${k}:`);
  else {
    const v = values(t.key, tags);
    const found = typeof v === 'string' ? [v] : v.filter((x) => x.startsWith(t.value));
    words = [`${t.key}:`, ...(found.length ? found : ['(none)'])];
  }
  const lines = [''];
  for (const w of words) {
    const line = lines[lines.length - 1];
    if (line && line.length + 1 + w.length > width) lines.push(w);
    else lines[lines.length - 1] = line ? `${line} ${w}` : w;
  }
  return lines.join('\n');
}

// fzf's query with the qualifier being typed completed as far as its values
// agree, and a space after one that is whole; undefined when Tab has nothing
// to complete
export function completeQuery(q: string, tags: () => string[]): string | undefined {
  const t = typing(q);
  if (!t) return undefined;
  const v = values(t.key, tags);
  if (typeof v === 'string') return undefined;
  const found = v.filter((x) => x.startsWith(t.value));
  if (!found.length) return undefined;
  if (found.length === 1) return `${q.slice(0, q.length - t.value.length)}${found[0]} `;
  const prefix = commonPrefix(found);
  return prefix.length > t.value.length ? q.slice(0, q.length - t.value.length) + prefix : undefined;
}

export type Args = {
  command?: string;
  terms: string[];
  help: boolean;
  format: string;
  noFzf: boolean;
  fix: boolean;
};

// Throws on an unknown option or value, with a message for the user
export function parse(argv: string[]): Args {
  const { values: o, positionals } = parseArgs({ args: argv, allowPositionals: true, options: OPTIONS });
  if (!['tsv', 'json', 'path'].includes(o.format)) throw new Error(`unknown format: ${o.format}`);
  const [command, ...terms] = positionals;
  return { command, terms, help: o.help ?? false, format: o.format, noFzf: o['no-fzf'] ?? false, fix: o.fix ?? false };
}

// The posts a query selects, read from content/post
function posts(q: Query): Post[] {
  if (q.grep !== undefined) q.filter.matched = grep(q.grep);
  return select(readPosts(), q.filter);
}

async function main() {
  let args: Args;
  try {
    args = parse(process.argv.slice(2));
  } catch (e) {
    fail(`${(e as Error).message}\n\n${USAGE}`);
  }
  const { command, terms } = args;
  if (args.help) {
    console.log(USAGE);
    process.exit(0);
  }
  const q = query(terms, command);

  // For completion of the query: every qualifier with its values
  if (command === '_complete') {
    [...STATES, 'all'].forEach((s) => console.log(`is:${s}`));
    [...new Set(readPosts().flatMap((p) => p.tags))].sort().forEach((t) => console.log(`tag:${t}`));
    ['date', 'title', '-date', '-title'].forEach((s) => console.log(`sort:${s}`));
    ['since:', 'until:', 'grep:'].forEach((s) => console.log(s));
    return;
  }

  const live = (command === 'edit' || command === 'open') && !args.noFzf;
  if (q.errors.length && !live) fail(q.errors.join(', '));
  // fzf searches the words itself while you type
  const picked = async (): Promise<string[]> => {
    if (live) return pick(command, terms);
    const found = fuzzy(posts(q), q.words);
    if (!found.length) fail('no posts match');
    return found.map((p) => p.path);
  };

  switch (command) {
    case 'ls': {
      const found = fuzzy(posts(q), q.words);
      if (args.format === 'tsv') found.forEach((p) => console.log(tsv(p)));
      else if (args.format === 'json') console.log(JSON.stringify(found, null, 2));
      else found.forEach((p) => console.log(p.path));
      break;
    }

    case 'tags':
      [...new Set(fuzzy(posts(q), q.words).flatMap((p) => p.tags))].sort().forEach((t) => console.log(t));
      break;

    case 'edit': {
      const files = await picked();
      if (!files.length) break;
      const editor = process.env.EDITOR || 'nvim';
      spawnSync(editor, files, { stdio: 'inherit' });
      break;
    }

    case 'open': {
      const files = await picked();
      if (!files.length) break;
      const server = devServer();
      const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
      for (const file of files) spawnSync(opener, [server + urlPath(file, fs.readFileSync(file, 'utf8'))], { stdio: 'inherit' });
      break;
    }

    case 'check': {
      const found = fuzzy(posts(q), q.words);
      let bad = 0;
      for (const p of found) {
        const source = fs.readFileSync(p.path, 'utf8');
        let { problems, fixed } = lint(source);
        if (args.fix && fixed !== source) {
          fs.writeFileSync(p.path, fixed);
          console.log(`${p.path}: fixed`);
          problems = lint(fixed).problems;
        }
        problems.forEach((problem) => console.log(`${p.path}: ${problem}`));
        if (problems.length) bad++;
      }
      if (bad) {
        console.error(`post: ${bad} of ${found.length} posts need a fix${args.fix ? ' by hand' : ' (--fix for what it can)'}`);
        process.exit(1);
      }
      break;
    }

    default:
      console.error(USAGE);
      process.exit(2);
  }
}

if (import.meta.main) await main();
