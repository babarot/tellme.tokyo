import { accessConfig, verifyAccess } from './access';
import { assetTags, blogFile, framePage, isBlogFile, previewPage } from './api/frame';
import { GitHubError, createPost, getPost, isPostPath, listPosts, postIn, savePost, type Repo } from './api/github';
import { newPostText, postPath, SLUG, today } from './api/new-post';
import { fromOwnPage } from './api/same-origin';
import { fetchPreview } from '../../src/plugins/link-preview/fetch';

type Bindings = {
  ASSETS: Fetcher;
  // the repository the posts are in (wrangler.jsonc)
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  // a fine-grained token for that repository, Contents read and write (secret)
  GITHUB_TOKEN?: string;
  // .dev.vars only: the address `wrangler dev` acts as, since no Access
  // stands in front of it. Honored on localhost alone.
  DEV_EMAIL?: string;
};

export default {
  async fetch(request: Request, env: Bindings): Promise<Response> {
    if (!(await allowed(request, env))) return notFound();
    const url = new URL(request.url);
    const res = await route(request, url, env);
    const out = new Response(res.body, res);
    out.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return out;
  },
} satisfies ExportedHandler<Bindings>;

async function route(request: Request, url: URL, env: Bindings): Promise<Response> {
  if (url.pathname.startsWith('/api/')) {
    try {
      return await api(request, url, env);
    } catch (e) {
      if (e instanceof GitHubError) return json({ error: e.message }, e.status === 409 ? 409 : 502);
      throw e;
    }
  }
  if (url.pathname === '/preview/') {
    const [page, built] = await Promise.all([framePage(), env.ASSETS.fetch(new URL('/preview.html', url)).then((r) => r.text())]);
    return new Response(previewPage(page, assetTags(built)), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  if (isBlogFile(url.pathname)) return blogFile(url.pathname);
  return env.ASSETS.fetch(request);
}

async function api(request: Request, url: URL, env: Bindings): Promise<Response> {
  // a write is a commit to main, which deploys: only from the editor's page
  if (request.method !== 'GET' && request.method !== 'HEAD' && !fromOwnPage(request)) return json({ error: 'not from this page' }, 403);
  const repo = repoOf(env);
  switch (`${request.method} ${url.pathname}`) {
    case 'GET /api/posts':
      return json({ branch: repo.branch, posts: await listPosts(repo) });
    case 'GET /api/post': {
      const path = url.searchParams.get('path') ?? '';
      if (!isPostPath(path)) return json({ error: 'not a post' }, 400);
      // raw: where the preview reads the post's images and figures
      return json({ ...(await getPost(repo, path)), raw: `https://raw.githubusercontent.com/${repo.owner}/${repo.name}/${repo.branch}/` });
    }
    case 'PUT /api/post': {
      const { path, text, sha, message } = (await request.json()) as Record<string, unknown>;
      if (typeof path !== 'string' || !isPostPath(path) || typeof text !== 'string' || typeof sha !== 'string' || typeof message !== 'string' || !message.trim())
        return json({ error: 'path, text, sha and message are needed' }, 400);
      return json(await savePost(repo, { path, text, sha }, message.trim()));
    }
    case 'GET /api/new-post': {
      // whether a new post can go to <year>/<slug>, for the form as it is typed
      const year = url.searchParams.get('year') ?? '';
      const slug = url.searchParams.get('slug') ?? '';
      if (!/^\d{4}$/.test(year) || !SLUG.test(slug)) return json({ error: 'year and slug are needed' }, 400);
      return json({ existing: await postIn(repo, `content/post/${year}/${slug}`) });
    }
    case 'POST /api/post': {
      const { year, slug, title, message } = (await request.json()) as Record<string, unknown>;
      if (typeof year !== 'string' || !/^\d{4}$/.test(year) || typeof slug !== 'string' || !SLUG.test(slug) || typeof title !== 'string' || !title.trim() || typeof message !== 'string' || !message.trim())
        return json({ error: 'year, slug, title and message are needed' }, 400);
      const path = postPath(year, slug);
      const text = newPostText({ title: title.trim(), slug, date: today() });
      return json({ path, ...(await createPost(repo, path, text, message.trim())) });
    }
    case 'GET /api/link-preview': {
      // a card for a link the committed cache does not have yet: the blog's own
      // fetcher, here since a page cannot read other sites
      const target = url.searchParams.get('url') ?? '';
      if (!/^https?:\/\//.test(target)) return json({ error: 'not a URL' }, 400);
      return json(await fetchPreview(target).catch(() => null));
    }
  }
  return json({ error: 'not found' }, 404);
}

function repoOf(env: Bindings): Repo {
  if (!env.GITHUB_TOKEN) throw new GitHubError(500, 'GITHUB_TOKEN is not set');
  const [owner, name] = env.GITHUB_REPO.split('/');
  return { owner, name, branch: env.GITHUB_BRANCH, token: env.GITHUB_TOKEN };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function allowed(request: Request, env: Bindings): Promise<boolean> {
  const host = new URL(request.url).hostname;
  if (env.DEV_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return true;
  const config = accessConfig(env);
  return !!config && !!(await verifyAccess(request, config));
}

// The same answer for every way of not getting in (no token, a bad one, the
// Worker not set up yet), so nothing tells what is behind it
function notFound(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
