// A paragraph that holds nothing but a URL becomes a preview card (which ones:
// urls.ts). A URL whose page cannot be read stays a link. The page's image is
// saved by `images` (imageFiles() in image.ts saves it into a folder to commit
// with the cache) and served from `imageBase`.
import { memoryStore, type JsonStore } from '../shared/store';
import { createCache, type Entries, type ImageStore } from './cache';
import { fetchPreview as fetchFromWeb } from './fetch';
import { previewHast } from './html';
import type { Preview } from './parse';
import { bareUrl } from './urls';

export type LinkPreviewOptions = {
  /** where previews are cached: jsonFile(".embeds/link-previews.json")
   *  (shared/json-file.ts) in a build. Default: in memory only */
  cache?: JsonStore<Entries>;
  /** where the pages' images are saved: imageFiles("public/link-previews")
   *  (image.ts) in a build. Default: none, so cards have no image */
  images?: ImageStore;
  /** the URL the saved images are served under. Default "/link-previews/" */
  imageBase?: string;
  /** days before a failed fetch is tried again. Default 30 */
  retryAfterDays?: number;
  /** how to get a page's preview. Default: fetch the page */
  fetchPreview?: (url: string) => Promise<Preview | null>;
};

const NO_IMAGES: ImageStore = { has: () => false, save: async () => null };

export default function remarkLinkPreview(options: LinkPreviewOptions = {}) {
  const imageBase = options.imageBase ?? '/link-previews/';
  const images = options.images ?? NO_IMAGES;
  const cache = createCache({
    store: options.cache ?? memoryStore({}),
    saved: (file) => images.has(file),
    retryAfterDays: options.retryAfterDays,
  });
  const get = options.fetchPreview ?? ((url: string) => fetchFromWeb(url));
  const save = (url: string) => images.save(url);

  return async (tree: any) => {
    await Promise.all(
      tree.children.map(async (node: any) => {
        const url = bareUrl(node);
        if (!url) return;
        const preview = await cache.get(url, get);
        if (!preview) return;
        const card = previewHast(preview, await cache.image(url, save), imageBase);
        node.data = { hName: card.tagName, hProperties: card.properties, hChildren: card.children };
      }),
    );
  };
}
