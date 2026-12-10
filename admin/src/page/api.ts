// The editor's Worker (src/worker.ts)
export type PostEntry = { path: string; title: string; date: string; draft: boolean; hidden: boolean };
export type PostFile = { path: string; text: string; sha: string; raw: string };
export type Saved = { sha: string; commit: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? res.statusText);
  return res.json() as Promise<T>;
}

export const listPosts = () => call<{ branch: string; posts: PostEntry[] }>('/api/posts');
export const getPost = (path: string) => call<PostFile>(`/api/post?path=${encodeURIComponent(path)}`);
export const savePost = (body: { path: string; text: string; sha: string; message: string }) =>
  call<Saved>('/api/post', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const postIn = (year: string, slug: string) => call<{ existing: string | null }>(`/api/new-post?year=${encodeURIComponent(year)}&slug=${encodeURIComponent(slug)}`);
export const createPost = (body: { year: string; slug: string; title: string; message: string }) =>
  call<Saved & { path: string }>('/api/post', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
