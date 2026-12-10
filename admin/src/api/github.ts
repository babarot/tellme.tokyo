// Reads and writes the posts on GitHub, as the author (a fine-grained token
// limited to this repository's contents). Every save is one commit to the
// branch, and on main that commit is the deploy.
import { readMeta, type Meta } from './front-matter';

export type Repo = { owner: string; name: string; branch: string; token: string; fetch?: typeof fetch };
export type PostEntry = Meta & { path: string };
export type PostFile = { path: string; text: string; sha: string };

const API = 'https://api.github.com';
const POSTS = 'content/post';

// A post's source file: content/post/<year>/<slug>/index.md or index.mdx
export function isPostPath(path: string): boolean {
  return /^content\/post\/\d{4}\/[a-z0-9][a-z0-9._-]*\/index\.mdx?$/.test(path);
}

function headers(repo: Repo): HeadersInit {
  return {
    authorization: `Bearer ${repo.token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'tellme-tokyo-admin',
  };
}

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call(repo: Repo, url: string, init: RequestInit = {}): Promise<any> {
  const res = await (repo.fetch ?? fetch)(url, { ...init, headers: { ...headers(repo), ...init.headers } });
  if (!res.ok) throw new GitHubError(res.status, `${init.method ?? 'GET'} ${url.replace(API, '')}: ${res.status} ${await res.text()}`);
  return res.json();
}

// Every post with what the list shows, newest first, in one GraphQL query:
// the year folders, their post folders and each post's source (fetching
// them one by one would pass the Worker's subrequest limit).
export async function listPosts(repo: Repo): Promise<PostEntry[]> {
  const query = `query($owner: String!, $name: String!, $expr: String!) {
    repository(owner: $owner, name: $name) {
      object(expression: $expr) { ... on Tree { entries { name type object { ... on Tree { entries { name type object { ... on Tree {
        entries { name object { ... on Blob { text } } }
      } } } } } } } }
    }
  }`;
  const body = JSON.stringify({ query, variables: { owner: repo.owner, name: repo.name, expr: `${repo.branch}:${POSTS}` } });
  const data = await call(repo, `${API}/graphql`, { method: 'POST', body });
  if (data.errors) throw new GitHubError(502, `graphql: ${JSON.stringify(data.errors)}`);
  const posts: PostEntry[] = [];
  for (const year of data.data.repository.object?.entries ?? []) {
    if (year.type !== 'tree') continue;
    for (const post of year.object?.entries ?? []) {
      if (post.type !== 'tree') continue;
      const file = (post.object?.entries ?? []).find((e: any) => e.name === 'index.md' || e.name === 'index.mdx');
      if (!file?.object?.text && file?.object?.text !== '') continue;
      posts.push({ path: `${POSTS}/${year.name}/${post.name}/${file.name}`, ...readMeta(file.object.text) });
    }
  }
  // as the blog's index: newest first, the path breaking ties
  return posts.sort((a, b) => b.date.localeCompare(a.date) || b.path.localeCompare(a.path));
}

const contents = (repo: Repo, path: string) => `${API}/repos/${repo.owner}/${repo.name}/contents/${path}`;

export async function getPost(repo: Repo, path: string): Promise<PostFile> {
  const data = await call(repo, `${contents(repo, path)}?ref=${encodeURIComponent(repo.branch)}`);
  return { path, text: decodeBase64(data.content), sha: data.sha };
}

// Saves the post as one commit on the branch. `sha` is the blob the edit
// started from: when the file has changed since, GitHub answers 409 and
// nothing is written, with no window between a check and the write.
export async function savePost(repo: Repo, file: PostFile, message: string): Promise<{ sha: string; commit: string }> {
  const body = JSON.stringify({ message, content: encodeBase64(file.text), sha: file.sha, branch: repo.branch });
  const data = await call(repo, contents(repo, file.path), { method: 'PUT', body });
  return { sha: data.content.sha, commit: data.commit.sha };
}

// The post already in a folder, if any: Astro takes index.md and index.mdx
// as the same post (src/content.config.ts), so either one takes the folder
export async function postIn(repo: Repo, dir: string): Promise<string | null> {
  try {
    const entries = (await call(repo, `${contents(repo, dir)}?ref=${encodeURIComponent(repo.branch)}`)) as { name: string }[];
    return (Array.isArray(entries) ? entries : []).find((e) => e.name === 'index.md' || e.name === 'index.mdx')?.name ?? null;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return null;
    throw e;
  }
}

// Creates a post as one commit on the branch. Sent without a sha, so GitHub
// refuses (422) when the file is there by then, and nothing is overwritten.
export async function createPost(repo: Repo, path: string, text: string, message: string): Promise<{ sha: string; commit: string }> {
  const dir = path.replace(/\/[^/]+$/, '');
  const existing = await postIn(repo, dir);
  if (existing) throw new GitHubError(409, `${dir}/${existing} is there already`);
  const body = JSON.stringify({ message, content: encodeBase64(text), branch: repo.branch });
  try {
    const data = await call(repo, contents(repo, path), { method: 'PUT', body });
    return { sha: data.content.sha, commit: data.commit.sha };
  } catch (e) {
    if (e instanceof GitHubError && e.status === 422) throw new GitHubError(409, `${path} is there already`);
    throw e;
  }
}

function decodeBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function encodeBase64(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}
