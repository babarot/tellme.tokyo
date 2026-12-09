import { describe, expect, it } from 'vitest';
import { GitHubError, getPost, isPostPath, listPosts, savePost, type Repo } from './github';

type Call = { url: string; init?: RequestInit };

function repo(answer: (call: Call) => Response): Repo & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    owner: 'o',
    name: 'r',
    branch: 'main',
    token: 't',
    calls,
    fetch: (async (url: string, init?: RequestInit) => {
      const call = { url, init };
      calls.push(call);
      return answer(call);
    }) as typeof fetch,
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

describe('isPostPath', () => {
  it('takes only a post source file', () => {
    expect(isPostPath('content/post/2026/foo-bar/index.mdx')).toBe(true);
    expect(isPostPath('content/post/2016/2179/index.md')).toBe(true);
    expect(isPostPath('content/post/2026/foo/index.en.mdx')).toBe(false);
    expect(isPostPath('content/post/2026/../../astro.config.ts')).toBe(false);
    expect(isPostPath('src/index.md')).toBe(false);
  });
});

describe('listPosts', () => {
  it('lists every post newest first from one GraphQL query', async () => {
    const post = (name: string, file: string, text: string) => ({ name, type: 'tree', object: { entries: [{ name: file, object: { text } }, { name: 'a.png', object: {} }] } });
    const r = repo(() =>
      json({
        data: {
          repository: {
            object: {
              entries: [
                { name: '2025', type: 'tree', object: { entries: [post('old', 'index.md', '---\ntitle: Old\ndate: 2025-01-01\n---\n')] } },
                { name: '2026', type: 'tree', object: { entries: [post('new', 'index.mdx', '---\ntitle: New\ndate: 2026-02-01\ndraft: true\n---\n')] } },
                { name: 'README.md', type: 'blob', object: {} },
              ],
            },
          },
        },
      }),
    );
    expect(await listPosts(r)).toEqual([
      { path: 'content/post/2026/new/index.mdx', title: 'New', date: '2026-02-01', draft: true, hidden: false },
      { path: 'content/post/2025/old/index.md', title: 'Old', date: '2025-01-01', draft: false, hidden: false },
    ]);
    expect(r.calls).toHaveLength(1);
    expect(JSON.parse(String(r.calls[0].init!.body)).variables.expr).toBe('main:content/post');
  });
});

describe('getPost', () => {
  it('decodes the file as UTF-8 and keeps its sha', async () => {
    const r = repo(() => json({ content: b64('---\ntitle: 日本語\n---\n'), sha: 'abc' }));
    expect(await getPost(r, 'content/post/2026/a/index.md')).toEqual({ path: 'content/post/2026/a/index.md', text: '---\ntitle: 日本語\n---\n', sha: 'abc' });
    expect(r.calls[0].url).toBe('https://api.github.com/repos/o/r/contents/content/post/2026/a/index.md?ref=main');
  });
});

describe('savePost', () => {
  it('commits the text on the branch from the sha it was opened at', async () => {
    const r = repo(() => json({ content: { sha: 'new' }, commit: { sha: 'c0ffee' } }));
    expect(await savePost(r, { path: 'content/post/2026/a/index.md', text: 'é', sha: 'old' }, 'Update the post a')).toEqual({ sha: 'new', commit: 'c0ffee' });
    expect(r.calls[0].init!.method).toBe('PUT');
    expect(JSON.parse(String(r.calls[0].init!.body))).toEqual({ message: 'Update the post a', content: b64('é'), sha: 'old', branch: 'main' });
  });

  it('fails with 409 when the file changed since it was opened', async () => {
    const r = repo(() => json({ message: 'is at x but expected y' }, 409));
    const saving = savePost(r, { path: 'content/post/2026/a/index.md', text: 'x', sha: 'old' }, 'm');
    await expect(saving).rejects.toBeInstanceOf(GitHubError);
    await expect(saving).rejects.toMatchObject({ status: 409 });
  });
});
