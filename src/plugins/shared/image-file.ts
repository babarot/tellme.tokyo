// Reads images with sharp, for the gallery plugin's imageSize option and the
// carousel plugin's edgeColor option (shared/directive.ts). Node only.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { EdgeColor, ImageSize } from './directive';
import type { JsonStore } from './store';

export type SizeEntry = { width: number; height: number };
export type SizeEntries = Record<string, SizeEntry>;

export type ImageSizeOptions = {
  /** where the sizes of remote images are kept (jsonFile() in a build, to
   *  commit). Without it, remote images have no size, as before */
  cache?: JsonStore<SizeEntries>;
  /** how a remote image is downloaded; null when it cannot be */
  fetchImage?: (url: string) => Promise<Buffer | null>;
};

// Width and height of an image referenced from a post: read from the file
// next to the post, or for a remote image (http/https) from the cache, else
// downloaded once and kept there, so a build does not depend on the image's
// host and a post keeps its layout after the image goes away. Undefined for
// images that cannot be read; a failed download is tried again next build.
export function imageSizes({ cache, fetchImage = download }: ImageSizeOptions = {}): ImageSize {
  let entries: SizeEntries | undefined;
  const load = () => (entries ??= cache!.read());
  // One download per URL even when several posts show it at once
  const pending = new Map<string, Promise<SizeEntry | undefined>>();

  return async (url, postFile) => {
    if (!/^https?:\/\//i.test(url)) {
      const file = localImage(url, postFile);
      return file ? sizeOf(file) : undefined;
    }
    if (!cache) return undefined;
    const cached = load()[url];
    if (cached) return { width: cached.width, height: cached.height };
    if (!pending.has(url)) {
      pending.set(
        url,
        fetchImage(url)
          .catch(() => null)
          .then(async (data) => {
            const size = data ? await sizeOf(data) : undefined;
            if (size) {
              load()[url] = size;
              cache.write(load());
            }
            return size;
          }),
      );
    }
    return pending.get(url)!;
  };
}

// Local images only: what gallery got before remote images were read
export const imageSize: ImageSize = imageSizes();

async function sizeOf(input: string | Buffer): Promise<SizeEntry | undefined> {
  try {
    const { width, height, orientation } = await sharp(input).metadata();
    if (!width || !height) return undefined;
    // EXIF orientations 5-8 are rotated by 90 degrees
    return orientation && orientation >= 5 ? { width: height, height: width } : { width, height };
  } catch {
    return undefined;
  }
}

async function download(url: string): Promise<Buffer | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}

// The color most of an image's outermost pixels share, as "#rrggbb": for a
// screenshot, the background its content sits on. Undefined for remote images
// or files that cannot be read. An animated image is read from its first frame.
export const edgeColor: EdgeColor = async (url, postFile) => {
  const file = localImage(url, postFile);
  if (!file) return undefined;
  try {
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    const counts = new Map<number, number>();
    const add = (x: number, y: number) => {
      const i = (y * width + x) * channels;
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
    };
    for (let x = 0; x < width; x++) (add(x, 0), add(x, height - 1));
    for (let y = 1; y < height - 1; y++) (add(0, y), add(width - 1, y));
    const [rgb] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
    return `#${rgb.toString(16).padStart(6, '0')}`;
  } catch {
    return undefined;
  }
};

// The file of an image referenced from a post, if it is local and exists.
function localImage(url: string, postFile: string | undefined) {
  if (!postFile || /^[a-z]+:/i.test(url) || url.startsWith('/')) return undefined;
  const file = path.resolve(path.dirname(postFile), decodeURI(url));
  return fs.existsSync(file) ? file : undefined;
}
