import { describe, expect, it } from 'vitest';
import { assetTags, framePage, isBlogFile, previewPage } from './frame';

const blogPage = `<html><head><link rel="canonical" href="https://tellme.tokyo/post/x/"><link rel="stylesheet" href="/_astro/global.css"></head>
<body><article>post</article><script type="module" src="/_astro/Post.astro_astro_type_script_index_0_lang.abc.js"></script></body></html>`;

describe('previewPage', () => {
  it('takes the blog\'s post script and canonical link out and puts the preview\'s assets in', () => {
    const page = previewPage(blogPage, '<script type="module" src="/assets/preview-1.js"></script>');
    expect(page).not.toContain('/_astro/Post');
    expect(page).not.toContain('canonical');
    expect(page).toContain('<link rel="stylesheet" href="/_astro/global.css">');
    expect(page).toContain('<meta name="robots" content="noindex, nofollow"><script type="module" src="/assets/preview-1.js"></script></head>');
  });

  it('refuses a page whose post script it cannot take out', () => {
    expect(() => previewPage(blogPage.replace('<script type="module" src', '<script defer type="module" src'), '')).toThrow();
  });
});

describe('assetTags', () => {
  it('picks the scripts and stylesheets Vite put in preview.html', () => {
    const built = `<head><meta charset="utf-8"><script type="module" crossorigin src="/assets/preview-1.js"></script><link rel="modulepreload" crossorigin href="/assets/x.js"><link rel="stylesheet" crossorigin href="/assets/preview-2.css"></head>`;
    expect(assetTags(built)).toBe(
      '<script type="module" crossorigin src="/assets/preview-1.js"></script><link rel="modulepreload" crossorigin href="/assets/x.js"><link rel="stylesheet" crossorigin href="/assets/preview-2.css">',
    );
  });
});

describe('framePage', () => {
  it('takes the newest post linked from the blog\'s home page', async () => {
    const asked: string[] = [];
    const get = (async (url: string) => {
      asked.push(url);
      return new Response(url.endsWith('/') && asked.length === 1 ? '<a href="/post/2026/12/05/gist-plan/">a</a><a href="/post/2026/10/24/x/">b</a>' : 'page');
    }) as typeof fetch;
    expect(await framePage(get)).toBe('page');
    expect(asked).toEqual(['https://tellme.tokyo/', 'https://tellme.tokyo/post/2026/12/05/gist-plan/']);
  });
});

describe('isBlogFile', () => {
  it('passes the blog\'s built files, fonts and the images of link cards and posts on X', () => {
    expect(isBlogFile('/_astro/global.css')).toBe(true);
    expect(isBlogFile('/fonts/hack/hack-regular.woff2')).toBe(true);
    expect(isBlogFile('/link-previews/abc.webp')).toBe(true);
    expect(isBlogFile('/xposts/abc.webp')).toBe(true);
    expect(isBlogFile('/assets/index.js')).toBe(false);
    expect(isBlogFile('/api/posts')).toBe(false);
  });
});
