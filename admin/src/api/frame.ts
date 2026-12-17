// The preview's page: a post page of the live blog, so the preview has the
// blog's own CSS, fonts, themes and header without a copy of them here. The
// blog's script for its posts is taken out (the preview runs the same init
// calls itself, after each render) and the preview's script and styles put in.
// The blog's files the page asks for (/_astro/, /fonts/, /link-previews/, /xposts/) are
// passed through from the blog, so they come from this origin: the blog's
// fonts are not served to other origins.

export const BLOG = 'https://tellme.tokyo';
const PASSED = /^\/(_astro|fonts|link-previews|xposts)\//;

export function isBlogFile(pathname: string): boolean {
  return PASSED.test(pathname);
}

export async function blogFile(pathname: string, get: typeof fetch = fetch): Promise<Response> {
  const res = await get(`${BLOG}${pathname}`, { cf: { cacheTtl: 3600 } } as RequestInit);
  return new Response(res.body, res);
}

// The newest post's page: any post page has every part a post can show (the
// article's classes are the same on all of them)
export async function framePage(get: typeof fetch = fetch): Promise<string> {
  const home = await (await get(`${BLOG}/`, { cf: { cacheTtl: 600 } } as RequestInit)).text();
  const href = home.match(/href="(\/post\/\d{4}\/\d\d\/\d\d\/[^"/]+\/)"/)?.[1];
  if (!href) throw new Error('no post on the blog\'s home page');
  return (await get(`${BLOG}${href}`, { cf: { cacheTtl: 600 } } as RequestInit)).text();
}

// The blog's post page with the preview's assets (the tags Vite put in
// preview.html's head) in place of the blog's post script
export function previewPage(blogPage: string, previewAssets: string): string {
  const page = blogPage
    .replace(/<script type="module" src="\/_astro\/Post[^"]*"><\/script>/, '')
    .replace(/<link rel="canonical"[^>]*>/, '')
    .replace('</head>', `<meta name="robots" content="noindex, nofollow">${previewAssets}</head>`);
  if (page.includes('/_astro/Post')) throw new Error('the blog\'s post script was not taken out');
  return page;
}

// The script and stylesheet tags of the built preview.html
export function assetTags(previewHtml: string): string {
  return (previewHtml.match(/<script type="module"[^>]*><\/script>|<link rel="(stylesheet|modulepreload)"[^>]*>/g) ?? []).join('');
}
