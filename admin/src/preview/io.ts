// What the blog's plugins read in a build (images with sharp, the committed
// caches, linked pages), here from GitHub and the editor's Worker instead, as
// src/lib/markdown.ts's MarkdownIO.
import type { MarkdownIO } from '../../../src/lib/markdown';
import type { Entries as CodeEntries } from '../../../src/plugins/github-code/cache';
import type { Entries as PreviewEntries } from '../../../src/plugins/link-preview/cache';
import type { Entries as XpostEntries } from '../../../src/plugins/xpost/cache';
import { memoryStore } from '../../../src/plugins/shared/store';
import type { SizeEntries } from '../../../src/plugins/shared/image-file';

// "https://raw.githubusercontent.com/<owner>/<repo>/<branch>/": where the
// posts, their images and figures, and the caches are read from
export type Source = { raw: string };

// The plugins get the post's path in the repository as its file
// ("/content/post/2026/foo/index.md"); its images are on GitHub next to it
let rawBase = '';
const imageUrl = (url: string, postFile: string | undefined) => (postFile ? new URL(url, rawBase + postFile.replace(/^\//, '')).href : url);
const local = (url: string) => !/^[a-z]+:/i.test(url) && !url.startsWith('/');

// cors: to read the pixels (edgeColor); a size is read without it, so a
// remote image whose host sends no CORS headers still loads
function load(src: string, cors = true): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// The same answers as src/plugins/shared/image-file.ts: a remote image's size
// from the committed cache, else read here (not kept; the blog keeps it in its
// next build); undefined for ones that cannot be read. The browser applies
// EXIF orientation.
let remoteSizes: SizeEntries = {};
const sizes = new Map<string, Promise<{ width: number; height: number } | undefined>>();
const imageSize: MarkdownIO['imageSize'] = (url, postFile) => {
  const remote = /^https?:\/\//i.test(url);
  if (!remote && !local(url)) return Promise.resolve(undefined);
  if (remote && remoteSizes[url]) return Promise.resolve(remoteSizes[url]);
  const src = remote ? url : imageUrl(url, postFile);
  if (!sizes.has(src)) sizes.set(src, load(src, false).then((img) => ({ width: img.naturalWidth, height: img.naturalHeight }), () => undefined));
  return sizes.get(src)!;
};

const colors = new Map<string, Promise<string | undefined>>();
const edgeColor: MarkdownIO['edgeColor'] = (url, postFile) => {
  if (!local(url)) return Promise.resolve(undefined);
  const src = imageUrl(url, postFile);
  if (!colors.has(src)) colors.set(src, load(src).then(edgeOf, () => undefined));
  return colors.get(src)!;
};

// The color most of the outermost pixels share, as image-file.ts reads it
function edgeOf(img: HTMLImageElement): string | undefined {
  const { naturalWidth: width, naturalHeight: height } = img;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, width, height).data;
  const counts = new Map<number, number>();
  const add = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
  };
  for (let x = 0; x < width; x++) (add(x, 0), add(x, height - 1));
  for (let y = 1; y < height - 1; y++) (add(0, y), add(width - 1, y));
  const [rgb] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

async function json<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url);
    return res.ok ? await res.json() : fallback;
  } catch {
    return fallback;
  }
}

// Read once per page: the committed caches, so a card or a quote shows what
// the blog shows. Nothing is written back; a new link's card is fetched by the
// Worker on every render it needs, its image left out (the blog saves it in
// the next build).
export async function browserIO({ raw }: Source): Promise<MarkdownIO> {
  rawBase = raw;
  const [code, previews, xposts, imageSizes] = await Promise.all([
    json<CodeEntries>(`${raw}.cache/github-code.json`, {}),
    json<PreviewEntries>(`${raw}.cache/link-previews.json`, {}),
    json<XpostEntries>(`${raw}.cache/xposts.json`, {}),
    json<SizeEntries>(`${raw}.cache/image-sizes.json`, {}),
  ]);
  remoteSizes = imageSizes;
  return {
    imageSize,
    edgeColor,
    githubCode: { cache: memoryStore(code) },
    linkPreview: {
      cache: memoryStore(previews),
      // the saved images are served from the blog (passed through by the Worker)
      images: { has: () => true, save: async () => null },
      fetchPreview: async (url) => json(`/api/link-preview?url=${encodeURIComponent(url)}`, null),
    },
    // a post not in the committed cache stays a link until the blog's next build
    xpost: {
      cache: memoryStore(xposts),
      images: { has: () => true, save: async () => null },
      fetchTweet: async () => null,
    },
  };
}
